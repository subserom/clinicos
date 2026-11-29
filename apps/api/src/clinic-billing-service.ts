import type { Request } from 'express';
import type { ClinicalService } from './clinic-service';
import { z } from 'zod';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { parse, audit } from './service';
import * as c from '../../../packages/contracts/src/clinic';
import { baghdadDay } from '../../../packages/config/src/clinic-time';
export class ClinicBillingService {
  constructor(private clinical: ClinicalService) {}
  async discount(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.clinical.scope(req, org, branch, 'finance.manage');
    const { amount } = parse(c.discountSchema, body);
    return this.clinical.locked(branch, async (tx) => {
      const visit = await this.clinical.visitIn(tx, branch, id);
      if (
        amount > visit.fee ||
        visit.fee - amount < visit.payments.reduce((a, p) => a + p.amount, 0)
      )
        throw new ConflictException('Discount exceeds unpaid balance');
      await tx.visit.update({ where: { id }, data: { discount: amount } });
      await audit(tx, org, actor.user.id, 'visit.discounted', id, { branchId: branch });
      return { ok: true };
    });
  }
  async pay(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.clinical.scope(req, org, branch, 'finance.manage');
    const data = parse(c.paymentSchema, body);
    if (data.receivedOn > baghdadDay()) throw new BadRequestException('Future payment date');
    return this.clinical.locked(branch, async (tx) => {
      const prior = await tx.clinicPayment.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (prior) {
        if (
          prior.visitId !== id ||
          prior.amount !== data.amount ||
          prior.method !== data.method ||
          prior.receivedOn !== data.receivedOn
        )
          throw new ConflictException('Retry key reused');
        return prior;
      }
      const visit = await this.clinical.visitIn(tx, branch, id);
      if (
        !visit.completedAt ||
        visit.fee - visit.discount - visit.payments.reduce((a, p) => a + p.amount, 0) < data.amount
      )
        throw new ConflictException('Payment exceeds balance or visit is incomplete');
      const row = await tx.clinicPayment.create({
        data: { ...data, visitId: id, organizationId: org, branchId: branch },
      });
      await audit(tx, org, actor.user.id, 'payment.received', row.id, { branchId: branch });
      return row;
    });
  }
  async expense(req: Request, org: string, branch: string, body: unknown) {
    const actor = await this.clinical.scope(req, org, branch, 'finance.manage');
    const data = parse(c.expenseSchema, body);
    return this.clinical.locked(branch, async (tx) => {
      const prior = await tx.clinicExpense.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (prior) {
        if (
          prior.description !== data.description ||
          prior.category !== data.category ||
          prior.amount !== data.amount ||
          prior.dueOn !== data.dueOn ||
          prior.employeeId !== (data.employeeId || null) ||
          prior.month !== (data.month || null)
        )
          throw new ConflictException('Retry key reused');
        return prior;
      }
      if (data.category === 'salary') {
        const member = await tx.membership.findFirst({
          where: {
            organizationId: org,
            userId: data.employeeId,
            active: true,
            OR: [{ organizationWide: true }, { branches: { some: { branchId: branch } } }],
          },
        });
        if (!member) throw new BadRequestException('Employee is outside this clinic');
      }
      const row = await tx.clinicExpense.create({
        data: {
          ...data,
          organizationId: org,
          branchId: branch,
          salaryKey: data.category === 'salary' ? `${data.employeeId}:${data.month}` : null,
        },
      });
      await audit(tx, org, actor.user.id, 'expense.created', row.id, { branchId: branch });
      return row;
    });
  }
  async payExpense(req: Request, org: string, branch: string, id: string, body: unknown) {
    const actor = await this.clinical.scope(req, org, branch, 'finance.manage');
    parse(z.uuid(), id);
    const data = parse(c.expensePaymentSchema, body);
    if (data.paidOn > baghdadDay()) throw new BadRequestException('Future payment date');
    return this.clinical.locked(branch, async (tx) => {
      const prior = await tx.expensePayment.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (prior) {
        if (
          prior.expenseId !== id ||
          prior.amount !== data.amount ||
          prior.paidOn !== data.paidOn ||
          (prior.method ?? null) !== (data.method ?? null)
        )
          throw new ConflictException('Retry key reused');
        return prior;
      }
      const expense = await tx.clinicExpense.findFirst({
        where: { branchId: branch, id },
        include: { payments: true },
      });
      if (!expense) throw new NotFoundException();
      if (data.amount > expense.amount - expense.payments.reduce((a, p) => a + p.amount, 0))
        throw new ConflictException('Payment exceeds expense balance');
      const row = await tx.expensePayment.create({
        data: { ...data, organizationId: org, branchId: branch, expenseId: id },
      });
      await audit(tx, org, actor.user.id, 'expense.paid', row.id, { branchId: branch });
      return row;
    });
  }
  async purchase(req: Request, org: string, branch: string, body: unknown) {
    const actor = await this.clinical.scope(req, org, branch, 'finance.manage');
    const data = parse(c.stockSchema, body);
    if (data.expiresOn && data.expiresOn < baghdadDay())
      throw new BadRequestException('Stock is already expired');
    return this.clinical.locked(branch, async (tx) => {
      const prior = await tx.clinicExpense.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (prior) throw new ConflictException('Purchase already recorded');
      const item = await tx.inventoryItem.create({
        data: {
          organizationId: org,
          branchId: branch,
          name: data.name,
          quantity: data.quantity,
          unitCost: data.unitCost,
          lowThreshold: data.lowThreshold,
          expiresOn: data.expiresOn,
        },
      });
      const expense = await tx.clinicExpense.create({
        data: {
          organizationId: org,
          branchId: branch,
          description: `شراء: ${data.name}`,
          category: 'supplies',
          amount: data.quantity * data.unitCost,
          dueOn: baghdadDay(),
          requestKey: data.requestKey,
        },
      });
      if (data.paid)
        await tx.expensePayment.create({
          data: {
            organizationId: org,
            branchId: branch,
            expenseId: expense.id,
            amount: data.paid,
            paidOn: baghdadDay(),
            requestKey: data.requestKey,
          },
        });
      await audit(tx, org, actor.user.id, 'inventory.purchased', item.id, { branchId: branch });
      return item;
    });
  }
}
