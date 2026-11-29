import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Req,
  BadRequestException,
  ConflictException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { ClinicService, parse, audit } from './service';
import { digest } from './security';
import { SpecialistController } from './specialist-controller';
import {
  connectionActor,
  lockConnections,
  connectionAudit,
  activeConnection,
} from './system-connections-core';
import * as c from '../../../packages/contracts/src/system-connections';
@Controller('api/organizations/:org/connections/:branch')
export class SystemConnectionsController {
  private access: SpecialistController;
  constructor(@Inject(ClinicService) private foundation: ClinicService) {
    this.access = new SpecialistController(foundation);
  }
  private get db() {
    return this.foundation.db;
  }
  @Get() async list(@Req() r: Request, @Param('org') o: string, @Param('branch') b: string) {
    const a = await connectionActor(this.db, r, o, b);
    const p = a.member.role.permissions;
    if (
      a.member.role.systemKey !== 'owner' &&
      !['clinical.manage', 'lab.requests', 'lab.results', 'lab.approve', 'pharmacy.sell'].some(
        (v) => p.includes(v),
      )
    )
      throw new ForbiddenException();
    const rows = await this.db.systemConnection.findMany({
      where: {
        OR: [
          { sourceOrgId: o, sourceBranchId: b },
          { targetOrgId: o, targetBranchId: b },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
    const ids = [...new Set(rows.flatMap((v) => [v.sourceBranchId, v.targetBranchId]))];
    const branches = await this.db.branch.findMany({
      where: { id: { in: ids } },
      include: { organization: { select: { name: true } } },
    });
    const name = (id: string) => {
      const v = branches.find((v) => v.id === id);
      return v ? v.organization.name + ' — ' + v.name : 'جهة محفوظة';
    };
    return rows.map((v) => ({
      id: v.id,
      sourceBranchId: v.sourceBranchId,
      targetBranchId: v.targetBranchId,
      kind: v.kind,
      specialty: v.specialty,
      active: v.active,
      sourceName: name(v.sourceBranchId),
      targetName: name(v.targetBranchId),
    }));
  }
  @Post('invitations') async invite(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() body: unknown,
  ) {
    const a = await connectionActor(this.db, r, o, b, true),
      v = parse(c.connectionInvite, body);
    const target = await this.access.scope(
      r,
      v.kind === 'lab' ? 'LabOS' : 'PharmaOS',
      b,
      v.specialty,
    );
    if (target.organizationId !== o || (v.kind === 'lab') !== !!v.specialty)
      throw new BadRequestException();
    return lockConnections(this.db, [b], async (tx) => {
      const old = await tx.systemConnectionInvite.findUnique({
        where: { branchId_requestKey: { branchId: b, requestKey: v.requestKey } },
      });
      if (old) {
        if (
          old.codeHash !== digest(v.code) ||
          old.kind !== v.kind ||
          old.specialty !== (v.specialty || '')
        )
          throw new ConflictException();
        return { code: v.code, expiresAt: old.expiresAt };
      }
      const row = await tx.systemConnectionInvite.create({
        data: {
          organizationId: o,
          branchId: b,
          kind: v.kind,
          specialty: v.specialty || '',
          codeHash: digest(v.code),
          requestKey: v.requestKey,
          createdBy: a.user.id,
          expiresAt: new Date(Date.now() + 3600000),
        },
      });
      await audit(tx, o, a.user.id, 'connection.invitation.created', row.id, { branchId: b });
      return { code: v.code, expiresAt: row.expiresAt };
    });
  }
  private async invitation(code: string) {
    const v = await this.db.systemConnectionInvite.findUnique({
      where: { codeHash: digest(code) },
    });
    if (!v || v.usedAt || v.expiresAt <= new Date())
      throw new BadRequestException(
        'رمز الربط غير صالح أو منتهي. اطلب رمزاً جديداً من الجهة المستقبلة.',
      );
    return v;
  }
  @Post('preview') async preview(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() body: unknown,
  ) {
    await connectionActor(this.db, r, o, b, true);
    const v = await this.invitation(parse(c.connectionPreview, body).code);
    const target = await this.db.branch.findUniqueOrThrow({
      where: { id: v.branchId },
      include: { organization: { select: { name: true } } },
    });
    return {
      targetName: target.organization.name + ' — ' + target.name,
      kind: v.kind,
      specialty: v.specialty,
    };
  }
  @Post('accept') async accept(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() body: unknown,
  ) {
    const a = await connectionActor(this.db, r, o, b, true),
      v = parse(c.connectionAccept, body),
      hash = digest(JSON.stringify({ ...v, code: digest(v.code) }));
    if (!['ClinicOS', 'ClinicOS+'].includes(a.tenant.system)) throw new ForbiddenException();
    const prior = await this.db.systemConnection.findUnique({
      where: { sourceBranchId_requestKey: { sourceBranchId: b, requestKey: v.requestKey } },
    });
    if (prior) {
      if (prior.requestHash !== hash) throw new ConflictException();
      return { id: prior.id };
    }
    const initial = await this.invitation(v.code);
    if (initial.branchId === b) throw new BadRequestException();
    return lockConnections(this.db, [b, initial.branchId], async (tx) => {
      const old = await tx.systemConnection.findUnique({
        where: { sourceBranchId_requestKey: { sourceBranchId: b, requestKey: v.requestKey } },
      });
      if (old) {
        if (old.requestHash !== hash) throw new ConflictException();
        return { id: old.id };
      }
      const invitation = await tx.systemConnectionInvite.findUniqueOrThrow({
        where: { id: initial.id },
      });
      if (invitation.usedAt || invitation.expiresAt <= new Date())
        throw new ConflictException('رمز الربط استُخدم أو انتهى.');
      const active = await tx.systemConnection.findFirst({
        where: {
          sourceBranchId: b,
          targetBranchId: initial.branchId,
          kind: initial.kind,
          specialty: initial.specialty,
          active: true,
        },
      });
      if (active) throw new ConflictException('هذا الربط مفعّل سابقاً.');
      const row = await tx.systemConnection.create({
        data: {
          sourceOrgId: o,
          sourceBranchId: b,
          targetOrgId: initial.organizationId,
          targetBranchId: initial.branchId,
          kind: initial.kind,
          specialty: initial.specialty,
          invitationId: initial.id,
          requestKey: v.requestKey,
          requestHash: hash,
          createdBy: a.user.id,
        },
      });
      await activeConnection(tx, row.id);
      await tx.systemConnectionInvite.update({
        where: { id: initial.id },
        data: { usedAt: new Date() },
      });
      await connectionAudit(tx, row, a.user.id, 'connection.created', row.id);
      return { id: row.id };
    });
  }
  @Post(':id/revoke') async revoke(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const a = await connectionActor(this.db, r, o, b, true);
    parse(z.strictObject({ confirmed: z.literal(true) }), body);
    parse(z.uuid(), id);
    const row = await this.db.systemConnection.findFirst({
      where: {
        id,
        OR: [
          { sourceOrgId: o, sourceBranchId: b },
          { targetOrgId: o, targetBranchId: b },
        ],
      },
    });
    if (!row) throw new NotFoundException();
    return lockConnections(this.db, [row.sourceBranchId, row.targetBranchId], async (tx) => {
      const current = await tx.systemConnection.findUniqueOrThrow({ where: { id } });
      if (current.active) {
        await tx.systemConnection.update({
          where: { id },
          data: { active: false, revokedAt: new Date(), revokedBy: a.user.id },
        });
        await connectionAudit(tx, row, a.user.id, 'connection.revoked', id);
      }
      return { ok: true };
    });
  }
}
