import { findCatalogImage, scheduleProductImages } from './pharmacy-product-image';
import { LabReporting, redactLabReport } from './lab-reporting';
import { lockBranchScopes } from './branch-locks';
import { PharmacyTrading } from './pharmacy-trading';
import { activePharmacyAlerts } from './pharmacy-alerts';
import { prescriptionTemplateUpload, validatePrescriptionTemplate } from './prescription-template';
import { checkUnits, invoiceReturns, activeShift, unitFor } from './pharmacy-core';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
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
import { type SessionRequest, authenticate, digest } from './security';
import { tenantAccess } from './system-access';
import { labSpecialties } from '../../../packages/contracts/src/platform';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
import {
  contactSchema,
  productSchema,
  purchaseSchema,
  pharmacyBranchSettingsPatch,
  pharmacySettingsDefaults,
  saleSchema,
  heldSaleSchema,
  receiptSchema,
  labRequestSchema,
  labDetailsSchema,
  labFields,
} from '../../../packages/contracts/src/specialist';
const systemSchema = z.enum(['PharmaOS', 'LabOS']);
const pharmacySettingsSelect = {
  logo: true,
  shareDocuments: true,
  lowStockAlerts: true,
  expiryAlertDays: true,
} as const;
@Controller('api/specialist')
export class SpecialistController {
  constructor(@Inject(ClinicService) readonly foundation: ClinicService) {}
  get db() {
    return this.foundation.db;
  }
  async scope(
    req: SessionRequest,
    systemValue: unknown,
    branchValue: unknown,
    specialtyValue: unknown,
  ) {
    const system = parse(systemSchema, systemValue),
      branchId = parse(z.uuid(), branchValue);
    const specialty =
      system === 'LabOS' ? parse(z.enum(labSpecialties), specialtyValue) : undefined;
    const user = await authenticate(this.db, req);
    if (user.platformAdmin) throw new ForbiddenException();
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
    return this.db.$transaction(
      async (tx) => {
        await lockBranchScopes(tx, [branchId]);
        return fn(tx);
      },
      { maxWait: 10000, timeout: 15000 },
    );
  }
  @Get(':system/:branch') async data(
    @Req() req: SessionRequest,
    @Param('system') system: string,
    @Param('branch') branch: string,
    @Query('specialty') specialty?: string,
  ) {
    const s = await this.scope(req, system, branch, specialty);
    return this.db.$transaction(
      async (tx) => {
        const where = { organizationId: s.organizationId, branchId: s.branchId };
        const finance = s.can('finance.manage'),
          pharma = s.system === 'PharmaOS',
          stock = s.can('pharmacy.manage'),
          sell = s.can('pharmacy.sell'),
          lab = s.can('lab.requests');
        const contacts =
          pharma && (stock || sell || finance)
            ? await tx.systemContact.findMany({
                where: { ...where, ...(!stock && !finance ? { kind: 'customer' } : {}) },
                orderBy: { name: 'asc' },
              })
            : [];
        const products =
          pharma && (stock || sell)
            ? await tx.pharmacyProduct.findMany({
                where,
                include: { batches: { orderBy: { expiresOn: 'asc' } } },
                orderBy: { name: 'asc' },
              })
            : [];
        const invoices = (pharma ? stock || sell || finance : lab || finance)
          ? await tx.systemInvoice.findMany({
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
        const heldSales =
          pharma && sell
            ? await tx.pharmacyHeldSale.findMany({
                where,
                orderBy: { updatedAt: 'desc' },
              })
            : [];
        const requests =
          !pharma && (lab || s.can('lab.results') || s.can('lab.approve'))
            ? await tx.labRequest.findMany({
                where: { ...where, specialty: s.specialty },
                orderBy: { createdAt: 'desc' },
              })
            : [];
        const returns = pharma
          ? await tx.pharmacyReturn.groupBy({
              by: ['invoiceId'],
              where: { organizationId: s.organizationId, branchId: s.branchId },
              _sum: { total: true, refunded: true },
            })
          : [];
        const returnTotals = new Map(
          returns.map((r) => [
            r.invoiceId,
            { returnedTotal: r._sum.total || 0, refundedTotal: r._sum.refunded || 0 },
          ]),
        );
        return {
          actorId: s.user.id,
          organization: {
            id: s.organizationId,
            name: s.member.organization.name,
            phone: s.member.organization.phone,
            governorate: s.member.organization.governorate,
          },
          branch: { id: s.branchId, name: s.branch.name, address: s.branch.address },
          ...(pharma
            ? {
                pharmacyBranding: (await tx.pharmacyBranchSettings.findUnique({
                  where: { organizationId_branchId: where },
                  select: { logo: true, prescriptionTemplateName: true },
                })) ?? { logo: '', prescriptionTemplateName: null },
              }
            : {}),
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
              ? await tx.complexQueue.findMany({
                  where: {
                    organizationId: s.organizationId,
                    destinationId: {
                      in: (
                        await tx.complexDestination.findMany({ where: { branchId: s.branchId } })
                      ).map((d) => d.id),
                    },
                    day: baghdadDay(),
                  },
                  select: { id: true, personId: true, number: true, status: true },
                })
              : [],
          incoming:
            s.member.organization.system === 'ClinicOS+'
              ? await tx.complexReferral.findMany({
                  where: {
                    organizationId: s.organizationId,
                    toId: {
                      in: (
                        await tx.complexDestination.findMany({ where: { branchId: s.branchId } })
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
          invoices: invoices.map(({ requestHash, requestKey, ...row }) => ({
            ...row,
            ...(returnTotals.get(row.id) || {}),
          })),
          heldSales: heldSales.map((h) => ({
            id: h.id,
            contactId: h.contactId,
            actorId: h.actorId,
            version: h.version,
            createdAt: h.createdAt,
            updatedAt: h.updatedAt,
            lines: h.lines,
          })),
          requests: requests.map((r) => redactLabReport(s, r)),
        };
      },
      { isolationLevel: 'RepeatableRead', timeout: 30000 },
    );
  }
  @Get('PharmaOS/:branch/settings') async pharmacySettings(
    @Req() req: Request,
    @Param('branch') branch: string,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'settings.manage');
    return (
      (await this.db.pharmacyBranchSettings.findUnique({
        where: {
          organizationId_branchId: { organizationId: s.organizationId, branchId: s.branchId },
        },
        select: pharmacySettingsSelect,
      })) ?? pharmacySettingsDefaults
    );
  }
  @Patch('PharmaOS/:branch/settings') async updatePharmacySettings(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'settings.manage');
    const input = parse(pharmacyBranchSettingsPatch, body);
    if (input.logo) {
      const [prefix, encoded] = input.logo.split(',');
      const bytes = Buffer.from(encoded, 'base64');
      const png = prefix === 'data:image/png;base64';
      const signature = png ? '89504e470d0a1a0a' : 'ffd8ff';
      if (
        bytes.length > 13000 ||
        !bytes.toString('hex', 0, signature.length / 2).startsWith(signature)
      )
        throw new BadRequestException('اختر صورة شعار بصيغة PNG أو JPEG لا تتجاوز ١٣ كيلوبايت.');
    }
    const key = { organizationId: s.organizationId, branchId: s.branchId };
    return this.locked(s.branchId, async (tx) => {
      const settings = await tx.pharmacyBranchSettings.upsert({
        where: { organizationId_branchId: key },
        create: { ...key, ...input },
        update: input,
        select: pharmacySettingsSelect,
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.settings.updated', s.branchId, {
        branchId: s.branchId,
      });
      return settings;
    });
  }
  @Get('PharmaOS/:branch/prescription-template') async pharmacyPrescriptionTemplate(
    @Req() req: Request,
    @Param('branch') branch: string,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'settings.manage');
    const template = await this.db.pharmacyBranchSettings.findUnique({
      where: {
        organizationId_branchId: { organizationId: s.organizationId, branchId: s.branchId },
      },
      select: { prescriptionTemplateName: true },
    });
    return { name: template?.prescriptionTemplateName ?? null };
  }
  @Post('PharmaOS/:branch/prescription-template') async uploadPharmacyPrescriptionTemplate(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'settings.manage');
    const input = parse(prescriptionTemplateUpload, body);
    const file = await validatePrescriptionTemplate(input.file);
    return this.savePharmacyPrescriptionTemplate(s, input.name, file);
  }
  @Delete('PharmaOS/:branch/prescription-template') async removePharmacyPrescriptionTemplate(
    @Req() req: Request,
    @Param('branch') branch: string,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'settings.manage');
    return this.savePharmacyPrescriptionTemplate(s, null, null);
  }
  private async savePharmacyPrescriptionTemplate(
    s: Awaited<ReturnType<SpecialistController['scope']>>,
    name: string | null,
    file: Uint8Array<ArrayBuffer> | null,
  ) {
    const key = { organizationId: s.organizationId, branchId: s.branchId };
    const update = { prescriptionTemplateName: name, prescriptionTemplateFile: file };
    return this.locked(s.branchId, async (tx) => {
      await tx.pharmacyBranchSettings.upsert({
        where: { organizationId_branchId: key },
        create: { ...key, ...update },
        update,
      });
      await audit(
        tx,
        s.organizationId,
        s.user.id,
        'pharmacy.prescription_template.updated',
        s.branchId,
        {
          branchId: s.branchId,
        },
      );
      return { name };
    });
  }
  @Get('PharmaOS/:branch/alerts') async pharmacyAlerts(
    @Req() req: Request,
    @Param('branch') branch: string,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    if (!s.can('pharmacy.manage') && !s.can('pharmacy.sell')) throw new ForbiddenException();
    const where = { organizationId: s.organizationId, branchId: s.branchId };
    const alerts = await activePharmacyAlerts(this.db, where);
    const states = alerts.length
      ? await this.db.pharmacyAlertState.findMany({
          where: { ...where, userId: s.user.id },
          select: { key: true, readAt: true, archivedAt: true },
        })
      : [];
    const byKey = new Map(states.map((state) => [state.key, state]));
    return alerts.map((alert) => ({
      ...alert,
      read: !!byKey.get(alert.key)?.readAt,
      archived: !!byKey.get(alert.key)?.archivedAt,
    }));
  }
  @Patch('PharmaOS/:branch/alerts') async updatePharmacyAlert(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    if (!s.can('pharmacy.manage') && !s.can('pharmacy.sell')) throw new ForbiddenException();
    const { key, action } = parse(
      z.strictObject({
        key: z.string().min(1).max(120),
        action: z.enum(['read', 'archive', 'restore']),
      }),
      body,
    );
    const where = { organizationId: s.organizationId, branchId: s.branchId };
    if (!(await activePharmacyAlerts(this.db, where)).some((alert) => alert.key === key))
      throw new NotFoundException();
    const id = { ...where, userId: s.user.id, key };
    const update =
      action === 'read'
        ? { readAt: new Date() }
        : { archivedAt: action === 'archive' ? new Date() : null };
    await this.db.pharmacyAlertState.upsert({
      where: { organizationId_branchId_userId_key: id },
      create: { ...id, ...update },
      update,
    });
    return { ok: true };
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
  @Get('PharmaOS/:branch/suppliers/:id/statement') async supplierStatement(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Param('id') id: string,
  ) {
    parse(z.uuid(), id);
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.manage');
    const scope = { organizationId: s.organizationId, branchId: branch };
    return this.db.$transaction(
      async (tx) => {
        const supplier = await tx.systemContact.findFirst({
          where: { ...scope, id, kind: 'supplier' },
        });
        if (!supplier) throw new NotFoundException();
        const invoices = await tx.systemInvoice.findMany({
          where: { ...scope, contactId: id, kind: 'purchase' },
          select: {
            id: true,
            reference: true,
            total: true,
            day: true,
            createdAt: true,
            receipts: { select: { id: true, day: true, amount: true, createdAt: true } },
          },
        });
        const returns = await tx.pharmacyReturn.findMany({
          where: {
            ...scope,
            kind: 'purchase',
            invoiceId: { in: invoices.map((invoice) => invoice.id) },
          },
          select: {
            id: true,
            invoiceId: true,
            day: true,
            createdAt: true,
            total: true,
            refunded: true,
          },
        });
        const references = new Map(invoices.map((invoice) => [invoice.id, invoice.reference]));
        const rows = invoices.flatMap((invoice) => [
          {
            id: invoice.id,
            type: 'purchase',
            reference: invoice.reference,
            day: invoice.day,
            time: invoice.createdAt,
            delta: invoice.total,
          },
          ...invoice.receipts.map((receipt) => ({
            id: receipt.id,
            type: 'payment',
            reference: invoice.reference,
            day: receipt.day,
            time: receipt.createdAt,
            delta: -receipt.amount,
          })),
        ]);
        for (const row of returns) {
          const reference = references.get(row.invoiceId)!;
          rows.push({
            id: row.id,
            type: 'return',
            reference,
            day: row.day,
            time: row.createdAt,
            delta: -row.total,
          });
          if (row.refunded)
            rows.push({
              id: row.id + '-refund',
              type: 'refund',
              reference,
              day: row.day,
              time: row.createdAt,
              delta: row.refunded,
            });
        }
        rows.sort(
          (a, b) => a.day.localeCompare(b.day) || +a.time - +b.time || a.id.localeCompare(b.id),
        );
        let balance = 0;
        return rows.map(({ time, ...row }) => ({ ...row, balance: (balance += row.delta) }));
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  @Patch('PharmaOS/:branch/suppliers/:id') async editSupplier(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    parse(z.uuid(), id);
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.manage');
    const input = parse(contactSchema.omit({ kind: true }), body);
    return this.locked(branch, async (tx) => {
      const updated = await tx.systemContact.updateMany({
        where: { organizationId: s.organizationId, branchId: branch, id, kind: 'supplier' },
        data: input,
      });
      if (updated.count !== 1) throw new NotFoundException();
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.supplier.updated', id, {
        branchId: branch,
      });
      return { id };
    });
  }
  @Post('PharmaOS/:branch/products/:id/find-image') async findProductImage(
    @Req() req: Request, @Param('branch') branch: string, @Param('id') id: string,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.manage');
    const item = await this.db.pharmacyProduct.findFirst({
      where: { id: parse(z.uuid(), id), organizationId: s.organizationId, branchId: branch },
    });
    if (!item) throw new NotFoundException();
    try {
      const url = await findCatalogImage(item, AbortSignal.timeout(9000));
      return { status: url ? 'found' : 'unmatched', url };
    } catch {
      return { status: 'unavailable' };
    }
  }
  @Post('PharmaOS/:branch/products') async product(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.manage');
    const input = parse(productSchema, body);
    checkUnits(input);
    const created = await this.locked(branch, async (tx) => {
      const row = await tx.pharmacyProduct.create({
        data: { ...input, organizationId: s.organizationId, branchId: branch },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.product.created', row.id);
      return row;
    });
    scheduleProductImages(this.db, [created]);
    return created;
  }
  @Post('PharmaOS/:branch/stock-intake') async stockIntake(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.manage');
    return new PharmacyTrading(this).intake(s, body);
  }
  @Post('PharmaOS/:branch/purchases') async purchase(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.manage');
    return new PharmacyTrading(this).purchase(s, body);
  }
  @Post('PharmaOS/:branch/sales') async sale(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.sell');
    return new PharmacyTrading(this).sale(s, body);
  }
  private async saveHeldSale(
    s: Awaited<ReturnType<SpecialistController['scope']>>,
    body: unknown,
    id?: string,
  ) {
    this.require(s, 'pharmacy.sell');
    const input = parse(heldSaleSchema, body);
    if (id && input.version === undefined)
      throw new ConflictException('حدّث قائمة الفواتير المعلّقة وحاول مجددًا.');
    return this.locked(s.branchId, async (tx) => {
      const where = { organizationId: s.organizationId, branchId: s.branchId };
      if (
        input.contactId &&
        !(await tx.systemContact.findFirst({
          where: { ...where, id: input.contactId, kind: 'customer' },
        }))
      )
        throw new ForbiddenException();
      const lines: {
        productId: string;
        unit: string;
        quantity: number;
        version: number;
        price: number;
      }[] = [];
      for (const line of input.lines) {
        const product = await tx.pharmacyProduct.findFirst({
          where: { ...where, id: line.productId },
        });
        if (!product || !product.active)
          throw new ConflictException('الصنف غير متاح؛ حدّث الأدوية.');
        const unit = unitFor(product, line.unit);
        lines.push({
          productId: product.id,
          quantity: line.quantity,
          unit: unit.label,
          version: product.version,
          price: unit.price,
        });
      }
      if (id) {
        const updated = await tx.pharmacyHeldSale.updateMany({
          where: { ...where, id, version: input.version },
          data: {
            contactId: input.contactId,
            lines: lines as Prisma.InputJsonValue,
            version: { increment: 1 },
          },
        });
        if (!updated.count)
          throw new ConflictException(
            'تغيّرت الفاتورة المعلّقة. افتح النسخة الحالية من قائمة الفواتير.',
          );
        await audit(tx, s.organizationId, s.user.id, 'pharmacy.held.updated', id, {
          branchId: s.branchId,
        });
        return tx.pharmacyHeldSale.findFirstOrThrow({ where: { ...where, id } });
      }
      const saved = await tx.pharmacyHeldSale.create({
        data: {
          ...where,
          contactId: input.contactId,
          actorId: s.user.id,
          lines: lines as Prisma.InputJsonValue,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.held.created', saved.id, {
        branchId: s.branchId,
      });
      return saved;
    });
  }
  @Post('PharmaOS/:branch/held-sales') async holdSale(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    return this.saveHeldSale(s, body);
  }
  @Patch('PharmaOS/:branch/held-sales/:id') async updateHeldSale(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    parse(z.uuid(), id);
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    return this.saveHeldSale(s, body, id);
  }
  @Delete('PharmaOS/:branch/held-sales/:id') async deleteHeldSale(
    @Req() req: Request,
    @Param('branch') branch: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    parse(z.uuid(), id);
    const s = await this.scope(req, 'PharmaOS', branch, undefined);
    this.require(s, 'pharmacy.sell');
    const { version } = parse(z.strictObject({ version: z.number().int().nonnegative() }), body);
    return this.locked(branch, async (tx) => {
      const result = await tx.pharmacyHeldSale.deleteMany({
        where: { organizationId: s.organizationId, branchId: branch, id, version },
      });
      if (!result.count)
        throw new ConflictException(
          'تغيّرت الفاتورة المعلّقة أو أُغلقت. افتح النسخة الحالية من قائمة الفواتير.',
        );
      await audit(tx, s.organizationId, s.user.id, 'pharmacy.held.cancelled', id, {
        branchId: branch,
      });
      return { cancelled: true };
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
    return new LabReporting(this).create(s, body);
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
    return new LabReporting(this).update(s, id, body);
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
        where: {
          id,
          organizationId: s.organizationId,
          branchId: branch,
          ...(s.system === 'LabOS' ? { specialty } : {}),
        },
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
        if (
          old.invoiceId !== id ||
          old.amount !== input.amount ||
          old.day !== input.day ||
          (old.method ? old.method !== input.method : input.method !== 'cash')
        )
          throw new ConflictException();
        return old;
      }
      const adjustment = s.system === 'PharmaOS' ? await invoiceReturns(tx, branch, id) : undefined;
      const balance =
        invoice.total -
        invoice.receipts.reduce((sum, receipt) => sum + receipt.amount, 0) -
        (adjustment?.returnedTotal || 0) +
        (adjustment?.refundedTotal || 0);
      if (input.day > baghdadDay() || input.day < invoice.day || input.amount > balance)
        throw new BadRequestException(
          s.system === 'PharmaOS'
            ? 'تاريخ الدفعة غير صالح أو مبلغها يتجاوز الرصيد المتبقي.'
            : 'Invalid receipt',
        );
      const row = await tx.systemReceipt.create({
        data: {
          organizationId: s.organizationId,
          branchId: branch,
          invoiceId: id,
          ...input,
          actorId: s.user.id,
          shiftId:
            s.system === 'PharmaOS' ? await activeShift(tx, s, input.method, input.day) : null,
        },
      });
      await audit(tx, s.organizationId, s.user.id, 'system.receipt.created', row.id);
      return row;
    });
  }
}
