import {
  Controller,
  Get,
  Post,
  Req,
  Param,
  Query,
  Body,
  Inject,
  ForbiddenException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { SpecialistController } from './specialist-controller';
import { ClinicService, parse, audit } from './service';
import { attachmentSchema } from '../../../packages/contracts/src/clinic';
import { attachmentBytes } from './clinic-attachments';
import { attachmentStorage } from './storage';
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const publicFile = {
  id: true,
  filename: true,
  mime: true,
  byteSize: true,
  createdAt: true,
} as const;
@Controller('api/specialist/LabOS/:branch/requests/:requestId/files')
export class LabAttachmentsController {
  private access: SpecialistController;
  constructor(@Inject(ClinicService) foundation: ClinicService) {
    this.access = new SpecialistController(foundation);
  }
  private async scope(r: Request, b: string, specialty: string, requestId: string, write = false) {
    const s = await this.access.scope(r, 'LabOS', b, specialty);
    parse(z.uuid(), requestId);
    if (write) this.access.require(s, 'lab.results');
    else if (!s.can('lab.results') && !s.can('lab.approve')) throw new ForbiddenException();
    const row = await this.access.db.labRequest.findFirst({
      where: { id: requestId, organizationId: s.organizationId, branchId: b, specialty },
    });
    if (!row) throw new NotFoundException();
    return { s, row };
  }
  @Get() async list(
    @Req() r: Request,
    @Param('branch') b: string,
    @Param('requestId') requestId: string,
    @Query('specialty') specialty: string,
  ) {
    const { s } = await this.scope(r, b, specialty, requestId);
    return this.access.db.labAttachment.findMany({
      where: { organizationId: s.organizationId, branchId: b, specialty, requestId },
      select: publicFile,
      orderBy: { createdAt: 'asc' },
    });
  }
  @Post() async upload(
    @Req() r: Request,
    @Param('branch') b: string,
    @Param('requestId') requestId: string,
    @Query('specialty') specialty: string,
    @Body() body: unknown,
  ) {
    const { s, row } = await this.scope(r, b, specialty, requestId, true),
      v = parse(attachmentSchema.required({ requestKey: true }), body),
      bytes = attachmentBytes(v),
      checksum = sha(bytes),
      scope = { organizationId: s.organizationId, branchId: b, specialty, requestId },
      where = { branchId_requestKey: { branchId: b, requestKey: v.requestKey } };
    const old = await this.access.db.labAttachment.findUnique({ where });
    if (old) {
      if (
        old.requestId !== requestId ||
        old.specialty !== specialty ||
        old.sha256 !== checksum ||
        old.filename !== v.filename ||
        old.mime !== v.mime
      )
        throw new ConflictException('Retry key reused');
      return {
        id: old.id,
        filename: old.filename,
        mime: old.mime,
        byteSize: old.byteSize,
        createdAt: old.createdAt,
      };
    }
    if (!['registered', 'in_progress'].includes(row.status))
      throw new ConflictException('التقرير مقفل؛ أعده للتعديل قبل إضافة ملف.');
    const id = randomUUID(),
      key = `${s.organizationId.toLowerCase()}/${b.toLowerCase()}/${requestId.toLowerCase()}/${id}`,
      storage = attachmentStorage();
    try {
      await storage.put(key, bytes, v.mime);
      const check = await storage.get(key);
      if (check.length !== bytes.length || sha(check) !== checksum)
        throw Error('Storage verification failed');
      return await this.access.locked(b, async (tx) => {
        const current = await tx.labRequest.findFirst({
          where: { id: requestId, organizationId: s.organizationId, branchId: b, specialty },
        });
        if (!current || !['registered', 'in_progress'].includes(current.status))
          throw new ConflictException('Report is locked');
        const saved = await tx.labAttachment.create({
          data: {
            id,
            ...scope,
            filename: v.filename,
            mime: v.mime,
            storageKind: storage.kind,
            storageKey: key,
            byteSize: bytes.length,
            sha256: checksum,
            uploadedBy: s.user.id,
            requestKey: v.requestKey,
          },
          select: publicFile,
        });
        await audit(tx, s.organizationId, s.user.id, 'lab.attachment.created', id, { branchId: b });
        return saved;
      });
    } catch (e) {
      try {
        if (!(await this.access.db.labAttachment.findUnique({ where: { id } })))
          await storage.remove(key);
      } catch {}
      await audit(this.access.db, s.organizationId, s.user.id, 'lab.attachment.upload.failed', id, {
        branchId: b,
        outcome: 'failure',
      });
      if (e instanceof ConflictException) throw e;
      throw new ServiceUnavailableException('Attachment storage unavailable');
    }
  }
  @Get(':id') async download(
    @Req() r: Request,
    @Param('branch') b: string,
    @Param('requestId') requestId: string,
    @Param('id') id: string,
    @Query('specialty') specialty: string,
  ) {
    const { s } = await this.scope(r, b, specialty, requestId);
    parse(z.uuid(), id);
    const row = await this.access.db.labAttachment.findFirst({
      where: { id, organizationId: s.organizationId, branchId: b, specialty, requestId },
    });
    if (!row) throw new NotFoundException();
    try {
      const bytes = await attachmentStorage(row.storageKind).get(row.storageKey);
      if (bytes.length !== row.byteSize || sha(bytes) !== row.sha256)
        throw Error('Storage integrity failure');
      await audit(this.access.db, s.organizationId, s.user.id, 'lab.attachment.downloaded', id, {
        branchId: b,
      });
      return {
        id,
        filename: row.filename,
        mime: row.mime,
        contentBase64: bytes.toString('base64'),
      };
    } catch {
      await audit(
        this.access.db,
        s.organizationId,
        s.user.id,
        'lab.attachment.download.failed',
        id,
        { branchId: b, outcome: 'failure' },
      );
      throw new ServiceUnavailableException('Attachment storage unavailable');
    }
  }
}
