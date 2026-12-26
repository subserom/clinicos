import { NotFoundException } from '@nestjs/common';
import type { Tx } from './pharmacy-core';
import { invoiceBalance, invoicePaid } from '../../../packages/contracts/src/pharmacy-operations';
import type {
  PharmacyAccountMove,
  PharmacyCustomerAccounts,
  PharmacyCustomerStatement,
  PharmacyCustomerSummary,
  PharmacyDebt,
} from '../../../packages/contracts/src/pharmacy-accounts';

export type PharmacyBranchScope = { organizationId: string; branchId: string | { in: string[] } };

export async function loadCustomerAccounts(
  tx: Tx,
  scope: PharmacyBranchScope,
  customerId?: string,
) {
  const [contacts, invoices] = await Promise.all([
    tx.systemContact.findMany({
      where: { ...scope, kind: 'customer', ...(customerId ? { id: customerId } : {}) },
      select: { id: true, name: true, phone: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    tx.systemInvoice.findMany({
      where: {
        ...scope,
        kind: 'sale',
        contact: { kind: 'customer', ...(customerId ? { id: customerId } : {}) },
      },
      select: {
        id: true,
        branchId: true,
        contactId: true,
        reference: true,
        total: true,
        day: true,
        createdAt: true,
        requestKey: true,
        receipts: {
          select: {
            id: true,
            amount: true,
            day: true,
            createdAt: true,
            method: true,
            requestKey: true,
          },
        },
      },
      orderBy: [{ day: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    }),
  ]);
  const returns = await tx.pharmacyReturn.findMany({
    where: { ...scope, kind: 'sale', invoiceId: { in: invoices.map((invoice) => invoice.id) } },
    select: {
      id: true,
      invoiceId: true,
      total: true,
      refunded: true,
      day: true,
      createdAt: true,
      method: true,
    },
  });
  const returnsByInvoice = new Map<string, typeof returns>();
  for (const row of returns) {
    const existing = returnsByInvoice.get(row.invoiceId);
    if (existing) existing.push(row);
    else returnsByInvoice.set(row.invoiceId, [row]);
  }
  const customerMap = new Map<string, PharmacyCustomerSummary>(
    contacts.map((contact) => [contact.id, { ...contact, creditTotal: 0, paid: 0, balance: 0 }]),
  );
  const debts: PharmacyDebt[] = [];
  const collections: { customerId: string; day: string; amount: number }[] = [];
  for (const invoice of invoices) {
    const customer = customerMap.get(invoice.contactId || '');
    if (!customer) continue;
    // The checkout receipt shares the invoice's request key. Later receipts always have
    // their own key, even if the customer settles the balance on the day of sale.
    const opening = invoice.receipts.find((receipt) => receipt.requestKey === invoice.requestKey);
    if ((opening?.amount || 0) >= invoice.total) continue;
    const adjustments = returnsByInvoice.get(invoice.id) || [];
    const adjusted = {
      ...invoice,
      returnedTotal: adjustments.reduce((sum, row) => sum + row.total, 0),
      refundedTotal: adjustments.reduce((sum, row) => sum + row.refunded, 0),
    };
    const paid = invoicePaid(adjusted);
    const balance = invoiceBalance(adjusted);
    customer.creditTotal += invoice.total;
    customer.paid += paid;
    customer.balance += balance;
    debts.push({
      id: invoice.id,
      branchId: invoice.branchId,
      customerId: customer.id,
      customerName: customer.name,
      reference: invoice.reference,
      day: invoice.day,
      total: invoice.total,
      returnedTotal: adjusted.returnedTotal,
      paid,
      balance,
      status: balance === 0 ? 'settled' : paid > 0 ? 'partial' : 'open',
    });
    for (const receipt of invoice.receipts) {
      if (receipt.id !== opening?.id) {
        collections.push({ customerId: customer.id, day: receipt.day, amount: receipt.amount });
      }
    }
  }
  return { customerMap, debts, collections, invoices, returnsByInvoice };
}

export async function pharmacyCustomerAccounts(
  tx: Tx,
  scope: PharmacyBranchScope,
  canReceivePayment: boolean,
): Promise<PharmacyCustomerAccounts> {
  const { customerMap, debts } = await loadCustomerAccounts(tx, scope);
  return {
    customers: [...customerMap.values()],
    debts,
    balance: debts.reduce((sum, row) => sum + row.balance, 0),
    canReceivePayment,
  };
}

export async function pharmacyCustomerStatement(
  tx: Tx,
  scope: PharmacyBranchScope,
  customerId: string,
): Promise<PharmacyCustomerStatement> {
  const { customerMap, invoices, returnsByInvoice } = await loadCustomerAccounts(
    tx,
    scope,
    customerId,
  );
  const customer = customerMap.get(customerId);
  if (!customer) throw new NotFoundException();
  const moves: (Omit<PharmacyAccountMove, 'balance'> & { time: Date; order: number })[] = [];
  for (const invoice of invoices) {
    const common = { invoiceId: invoice.id, reference: invoice.reference };
    moves.push({
      ...common,
      id: invoice.id,
      type: 'sale',
      day: invoice.day,
      time: invoice.createdAt,
      amount: invoice.total,
      delta: invoice.total,
      method: null,
      order: 0,
    });
    for (const receipt of invoice.receipts) {
      moves.push({
        ...common,
        id: receipt.id,
        type: 'payment',
        day: receipt.day,
        time: receipt.createdAt,
        amount: receipt.amount,
        delta: -receipt.amount,
        method: receipt.method,
        order: 1,
      });
    }
    for (const returned of returnsByInvoice.get(invoice.id) || []) {
      moves.push({
        ...common,
        id: returned.id,
        type: 'return',
        day: returned.day,
        time: returned.createdAt,
        amount: returned.total,
        delta: -returned.total,
        method: null,
        order: 2,
      });
      if (returned.refunded) {
        moves.push({
          ...common,
          id: returned.id + '-refund',
          type: 'refund',
          day: returned.day,
          time: returned.createdAt,
          amount: returned.refunded,
          delta: returned.refunded,
          method: returned.method,
          order: 3,
        });
      }
    }
  }
  moves.sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      +a.time - +b.time ||
      a.order - b.order ||
      a.id.localeCompare(b.id),
  );
  let balance = 0;
  return {
    customer,
    rows: moves.map(({ time, order, ...move }) => ({ ...move, balance: (balance += move.delta) })),
  };
}
