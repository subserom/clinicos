import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Param,
  Query,
  Body,
  Inject,
  ForbiddenException,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { ClinicService, parse, audit } from './service';
import { authenticate, digest } from './security';
import { tenantAccess } from './system-access';
import { labSpecialties } from '../../../packages/contracts/src/platform';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import {
  contactSchema,
  productSchema,
  purchaseSchema,
  saleSchema,
  receiptSchema,
  labRequestSchema,
  labDetailsSchema,
  labFields,
} from '../../../packages/contracts/src/specialist';
const systemSchema = z.enum(['PharmaOS', 'LabOS']);
@Controller('api/specialist')
export class SpecialistController {
  constructor(@Inject(ClinicService) readonly foundation: ClinicService) {}
  get db() {
    return this.foundation.db;
  }
  async scope(req: Request, systemValue: unknown, branchValue: unknown, specialtyValue: unknown) {
    const system = parse(systemSchema, systemValue),
      branchId = parse(z.uuid(), branchValue);
    const specialty =
      system === 'LabOS' ? parse(z.enum(labSpecialties), specialtyValue) : undefined;
    const user = await authenticate(this.db, req);
    const member = await this.db.membership.findFirst({
      where: {
        userId: user.id,
        active: true,
        organization: {
          system: { in: [system, 'ClinicOS+'] },
          branches: { some: { id: branchId } },
        },
        OR: [{ organizationWide: true }, { branches: { some: { branchId } } }],
      },
      include: { role: true, organization: true },
    });
    if (!member) throw new ForbiddenException();
    await tenantAccess(this.db, member.organizationId);
    const branch = await this.db.branch.findFirst({
      where: { id: branchId, organizationId: member.organizationId, clinicActive: true },
    });
    const department =
      member.organization.system === 'ClinicOS+'
        ? await this.db.complexDestination.findFirst({
            where: {
              organizationId: member.organizationId,
              branchId,
              active: true,
              kind: system === 'PharmaOS' ? 'pharmacy' : specialty,
            },
          })
        : null;
    if (
      !branch ||
      (member.organization.system === 'ClinicOS+' && !department) ||
      (specialty &&
        (!(
          member.labScopes.includes(specialty) ||
          (member.organization.system === 'ClinicOS+' && member.role.systemKey === 'owner')
        ) ||
          (member.organization.system !== 'ClinicOS+' &&
            !member.organization.labSpecialties.includes(specialty))))
    )
      throw new ForbiddenException();
    if (
      member.organization.system === 'ClinicOS+' &&
      member.role.systemKey !== 'owner' &&
      !member.role.permissions.some((p) =>
        (system === 'PharmaOS'
          ? ['pharmacy.sell', 'pharmacy.manage', 'finance.manage']
          : ['lab.requests', 'lab.results', 'lab.approve', 'finance.manage']
        ).includes(p),
      )
    )
      throw new ForbiddenException();
    if (!member.role.permissions.includes('workspace.view') && member.role.systemKey !== 'owner')
      throw new ForbiddenException();
    return {
      user,
      member,
      branch,
      system,
      specialty,
      organizationId: member.organizationId,
      branchId,
      can: (permission: string) =>
        member.role.systemKey === 'owner' || member.role.permissions.includes(permission),
    };
  }
  require(s: Awaited<ReturnType<SpecialistController['scope']>>, permission: string) {
    if (!s.can(permission)) throw new ForbiddenException();
  }
  async locked<T>(branchId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Branch" WHERE id=${branchId}::uuid FOR UPDATE`;
      return fn(tx);
    });
  }
  @Get(':system/:branch') async data(
    @Req() req: Request,
    @Param('system') system: string,
    @Param('branch') branch: string,
    @Query('specialty') specialty?: string,
  ) {
    const s = await this.scope(req, system, branch, specialty),
      where = { organizationId: s.organizationId, branchId: s.branchId };
    const finance = s.can('finance.manage'),
      pharma = s.system === 'PharmaOS',
      stock = s.can('pharmacy.manage'),
      sell = s.can('pharmacy.sell'),
      lab = s.can('lab.requests');
    const contacts =
      pharma && (stock || sell || finance)
        ? await this.db.systemContact.findMany({
            where: { ...where, ...(!stock && !finance ? { kind: 'customer' } : {}) },
            orderBy: { name: 'asc' },
          })
        : [];
    const products =
      pharma && (stock || sell)
        ? await this.db.pharmacyProduct.findMany({
            where,
            include: { batches: { orderBy: { expiresOn: 'asc' } } },
            orderBy: { name: 'asc' },
          })
        : [];
    const invoices = (pharma ? stock || sell || finance : lab || finance)
      ? await this.db.systemInvoice.findMany({
          where: {
            ...where,
            ...(pharma
              ? {
                  kind: {
                    in: finance
                      ? ['sale', 'purchase']
                      : [...(stock ? ['purchase'] : []), ...(sell ? ['sale'] : [])],
                  },
                }
              : { specialty: s.specialty }),
          },
          include: { receipts: true },
          orderBy: { createdAt: 'desc' },
        })
      : [];
    const requests =
      !pharma && (lab || s.can('lab.results') || s.can('lab.approve'))
        ? await this.db.labRequest.findMany({
            where: { ...where, specialty: s.specialty },
            orderBy: { createdAt: 'desc' },
          })
        : [];
    return {
      organization: {
        id: s.organizationId,
        name: s.member.organization.name,
        phone: s.member.organization.phone,
        governorate: s.member.organization.governorate,
      },
      branch: { id: s.branchId, name: s.branch.name, address: s.branch.address },
      permissions: s.member.role.permissions,
      owner: s.member.role.systemKey === 'owner',
      specialties:
        s.member.organization.system === 'ClinicOS+'
          ? s.member.role.systemKey === 'owner'
            ? [s.specialty!]
            : s.member.labScopes.filter((v) => v === s.specialty)
          : s.member.labScopes.filter((v) => s.member.organization.labSpecialties.includes(v)),
      departmentQueue:
        s.member.organization.system === 'ClinicOS+' &&
        (pharma ? sell || stock : lab || s.can('lab.results') || s.can('lab.approve'))
          ? await this.db.complexQueue.findMany({
              where: {
                organizationId: s.organizationId,
                destinationId: {
                  in: (
                    await this.db.complexDestination.findMany({ where: { branchId: s.branchId } })
                  ).map((d) => d.id),
                },
                day: baghdadDay(),
              },
              select: { id: true, personId: true, number: true, status: true },
            })
          : [],
      incoming:
        s.member.organization.system === 'ClinicOS+'
          ? await this.db.complexReferral.findMany({
              where: {
                organizationId: s.organizationId,
                toId: {
                  in: (
                    await this.db.complexDestination.findMany({ where: { branchId: s.branchId } })
                  ).map((d) => d.id),
                },
              },
              select: {
                id: true,
                service: true,
                status: true,
                labRequestId: true,
                createdAt: true,
              },
            })
          : [],
      contacts,
      products: products.map((p) => ({
        ...p,
        batches: p.batches.map((b) =>
          stock || finance ? b : (({ unitCost, ...rest }) => rest)(b),
        ),
      })),
      invoices: invoices.map(({ requestHash, requestKey, ...row }) => row),
      requests: requests.map((r) =>
        s.can('lab.results') || s.can('lab.approve') ? r : { ...r, details: {} },
      ),
    };
  }
  @Post(':system/:branch/contacts') async contact(
    @Req() req: Request,
    @Param('system') system: string,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, system, branch, undefined);
    if (s.system !== 'PharmaOS') throw new ForbiddenException();
    const input = parse(contactSchema, body);
    this.require(s, input.kind === 'supplier' ? 'pharmacy.manage' : 'pharmacy.sell');
    return this.locked(branch, async (tx) => {
      const row = await tx.systemContact.create({
        data: { organizationId: s.organizationId, branchId: branch, ...input },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.contact.created', row.id);
      return row;
    });
  }
  @Post('PharmaOS/:branch/products') async product(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.manage');
    const input = parse(productSchema, body);
    return this.locked(branch, async (tx) => {
      const row = await tx.pharmacyProduct.create({
        data: { ...input, organizationId: s.organizationId, branchId: branch },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.product.created', row.id);
      return row;
    });
  }
  @Post('PharmaOS/:branch/purchases') async purchase(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.manage');
    const input = parse(purchaseSchema, body),
      requestHash = digest(JSON.stringify(input));
    return this.locked(branch, async (tx) => {
      const old = await tx.systemInvoice.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: input.requestKey } },
      });
      if (old) {
        if (old.kind !== 'purchase' || old.requestHash !== requestHash)
          throw new ConflictException();
        return old;
      }
      if (input.day > baghdadDay()) throw new BadRequestException('Future purchase date');
      const contact = await tx.systemContact.findFirst({
        where: { id: input.contactId, branchId: branch, kind: 'supplier' },
      });
      if (!contact) throw new ForbiddenException();
      let total = 0;
      const lines = [];
      for (const line of input.lines) {
        const product = await tx.pharmacyProduct.findFirst({
          where: { id: line.productId, branchId: branch },
        });
        if (!product) throw new ForbiddenException();
        if (line.expiresOn < baghdadDay()) throw new BadRequestException('Expired batch');
        total += line.quantity * line.unitCost;
        if (total > 1000000000) throw new BadRequestException();
        lines.push({
          name: product.name,
          quantity: line.quantity,
          price: line.unitCost,
          batch: line.batch,
        });
        await tx.pharmacyBatch.create({
          data: {
            organizationId: s.organizationId,
            branchId: branch,
            ...line,
            productId: product.id,
          },
        });
      }
      if (input.paid > total) throw new BadRequestException('Payment exceeds total');
      const row = await tx.systemInvoice.create({
        data: {
          organizationId: s.organizationId,
          branchId: branch,
          contactId: contact.id,
          kind: 'purchase',
          reference: 'PUR-' + randomUUID().slice(0, 8),
          total,
          day: input.day,
          lines,
          requestKey: input.requestKey,
          requestHash,
        },
      });
      if (input.paid)
        await tx.systemReceipt.create({
          data: {
            organizationId: s.organizationId,
            branchId: branch,
            invoiceId: row.id,
            amount: input.paid,
            day: input.day,
            requestKey: input.requestKey,
          },
        });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.purchase.created', row.id);
      return row;
    });
  }
  @Post('PharmaOS/:branch/sales') async sale(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.sell');
    const input = parse(saleSchema, body),
      requestHash = digest(JSON.stringify(input));
    return this.locked(branch, async (tx) => {
      const old = await tx.systemInvoice.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: input.requestKey } },
      });
      if (old) {
        if (old.kind !== 'sale' || old.requestHash !== requestHash) throw new ConflictException();
        return old;
      }
      if (
        input.contactId &&
        !(await tx.systemContact.findFirst({
          where: { id: input.contactId, branchId: branch, kind: 'customer' },
        }))
      )
        throw new ForbiddenException();
      let total = 0;
      const lines = [];
      const today = baghdadDay();
      for (const line of input.lines) {
        const product = await tx.pharmacyProduct.findFirst({
          where: { id: line.productId, branchId: branch },
          include: {
            batches: {
              where: { expiresOn: { gte: today }, quantity: { gt: 0 } },
              orderBy: [{ expiresOn: 'asc' }, { id: 'asc' }],
            },
          },
        });
        if (!product) throw new ForbiddenException();
        if (product.batches.reduce((v, b) => v + b.quantity, 0) < line.quantity)
          throw new ConflictException('INSUFFICIENT_STOCK');
        total += product.price * line.quantity;
        if (total > 1000000000) throw new BadRequestException();
        let remaining = line.quantity;
        for (const batch of product.batches) {
          const quantity = Math.min(remaining, batch.quantity);
          if (!quantity) break;
          await tx.pharmacyBatch.update({
            where: { id: batch.id },
            data: { quantity: { decrement: quantity } },
          });
          remaining -= quantity;
        }
        lines.push({ name: product.name, quantity: line.quantity, price: product.price });
      }
      if (input.paid > total || (input.paid < total && !input.contactId))
        throw new BadRequestException('Credit sale requires customer');
      const row = await tx.systemInvoice.create({
        data: {
          organizationId: s.organizationId,
          branchId: branch,
          contactId: input.contactId,
          kind: 'sale',
          reference: 'INV-' + randomUUID().slice(0, 8),
          total,
          day: today,
          lines,
          requestKey: input.requestKey,
          requestHash,
        },
      });
      if (input.paid)
        await tx.systemReceipt.create({
          data: {
            organizationId: s.organizationId,
            branchId: branch,
            invoiceId: row.id,
            amount: input.paid,
            day: today,
            requestKey: input.requestKey,
          },
        });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.sale.created', row.id);
      return row;
    });
  }
  @Post('LabOS/:branch/requests') async lab(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Query('specialty') specialty: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'LabOS', branch, specialty);
    this.require(s, 'lab.requests');
    const input = parse(labRequestSchema, body),
      requestHash = digest(JSON.stringify(input));
    if (input.paid > input.price) throw new BadRequestException();
    return this.locked(branch, async (tx) => {
      const old = await tx.systemInvoice.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: input.requestKey } },
      });
      if (old) {
        if (old.specialty !== specialty || old.requestHash !== requestHash)
          throw new ConflictException();
        const row = await tx.labRequest.findUniqueOrThrow({ where: { invoiceId: old.id } });
        return s.can('lab.results') || s.can('lab.approve') ? row : { ...row, details: {} };
      }
      const invoice = await tx.systemInvoice.create({
        data: {
          organizationId: s.organizationId,
          branchId: branch,
          specialty,
          kind: 'lab',
          reference: 'LAB-' + randomUUID().slice(0, 8),
          total: input.price,
          day: baghdadDay(),
          lines: [{ name: input.service, quantity: 1, price: input.price }],
          requestKey: input.requestKey,
          requestHash,
        },
      });
      const row = await tx.labRequest.create({
        data: {
          organizationId: s.organizationId,
          branchId: branch,
          invoiceId: invoice.id,
          specialty,
          reference: input.reference,
          service: input.service,
        },
      });
      if (input.paid)
        await tx.systemReceipt.create({
          data: {
            organizationId: s.organizationId,
            branchId: branch,
            invoiceId: invoice.id,
            amount: input.paid,
            day: baghdadDay(),
            requestKey: input.requestKey,
          },
        });
      await audit(tx, s.organizationId, s.user.id, 'lab.request.created', row.id);
      return row;
    });
  }
  @Patch('LabOS/:branch/requests/:id') async results(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Param('id') id: string,
    @Query('specialty') specialty: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'LabOS', branch, specialty);
    parse(z.uuid(), id);
    const input = parse(labDetailsSchema, body);
    return this.locked(branch, async (tx) => {
      const row = await tx.labRequest.findFirst({ where: { id, branchId: branch, specialty } });
      if (!row) throw new NotFoundException();
      if (row.version !== input.version) throw new ConflictException('STALE_VERSION');
      const transitions: Record<string, string[]> = {
        registered: ['registered', 'in_progress'],
        in_progress: ['in_progress', 'review'],
        review: ['review', 'in_progress', 'approved'],
        approved: ['delivered'],
        delivered: [],
      };
      if (!transitions[row.status].includes(input.status))
        throw new ConflictException('INVALID_TRANSITION');
      if (input.status === 'approved') this.require(s, 'lab.approve');
      else if (input.status === 'delivered') this.require(s, 'lab.requests');
      else this.require(s, 'lab.results');
      const allowed = labFields[specialty as keyof typeof labFields].map((f) => f.key);
      if (Object.keys(input.details).some((k) => !allowed.includes(k)))
        throw new BadRequestException('Unknown specialty field');
      if (
        row.status === 'review' &&
        input.status !== 'in_progress' &&
        JSON.stringify(Object.entries(row.details as Record<string, string>).sort()) !==
          JSON.stringify(Object.entries(input.details).sort())
      )
        throw new ConflictException('Report is locked');
      if (input.status === 'review' && !Object.values(input.details).some((v) => v.length))
        throw new BadRequestException('Empty report');
      const updated = await tx.labRequest.update({
        where: { id },
        data: {
          status: input.status,
          ...(row.status === 'approved' ? {} : { details: input.details }),
          version: { increment: 1 },
          ...(input.status === 'approved' ? { approvedBy: s.user.id, approvedAt: new Date() } : {}),
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'lab.request.' + input.status, row.id);
      return s.can('lab.results') || s.can('lab.approve') ? updated : { ...updated, details: {} };
    });
  }
  @Post(':system/:branch/invoices/:id/receipts') async receipt(
    @Req() req: Request,
    @Param('system') system: string,
    @Param('branch') branch: string,
    @Param('id') id: string,
    @Query('specialty') specialty: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, system, branch, specialty);
    parse(z.uuid(), id);
    const input = parse(receiptSchema, body);
    return this.locked(branch, async (tx) => {
      const invoice = await tx.systemInvoice.findFirst({
        where: { id, branchId: branch, ...(s.system === 'LabOS' ? { specialty } : {}) },
        include: { receipts: true },
      });
      if (!invoice) throw new NotFoundException();
      this.require(
        s,
        s.system === 'LabOS'
          ? 'lab.requests'
          : invoice.kind === 'purchase'
            ? 'pharmacy.manage'
            : 'pharmacy.sell',
      );
      const old = await tx.systemReceipt.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: input.requestKey } },
      });
      if (old) {
        if (old.invoiceId !== id || old.amount !== input.amount || old.day !== input.day)
          throw new ConflictException();
        return old;
      }
      if (
        input.day > baghdadDay() ||
        input.day < invoice.day ||
        input.amount > invoice.total - invoice.receipts.reduce((v, p) => v + p.amount, 0)
      )
        throw new BadRequestException('Invalid receipt');
      const row = await tx.systemReceipt.create({
        data: { organizationId: s.organizationId, branchId: branch, invoiceId: id, ...input },
      });
      await audit(tx, s.organizationId, s.user.id, 'system.receipt.created', row.id);
      return row;
    });
  }
}
