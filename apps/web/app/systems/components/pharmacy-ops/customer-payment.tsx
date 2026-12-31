'use client';

import { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  BookOpenText,
  Check,
  CreditCard,
  ReceiptText,
  X,
} from 'lucide-react';
import type {
  PharmacyCustomerSummary,
  PharmacyDebt,
} from '../../../../../../packages/contracts/src/pharmacy-accounts';
import { baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import { api, money } from '../shared';
import { AccountHeading } from './account-controls';

export const methods = { cash: 'نقداً', card: 'بطاقة', transfer: 'تحويل' };
const icons = { cash: Banknote, card: CreditCard, transfer: ArrowLeftRight };
export type Receipt = {
  id: string;
  reference: string;
  customerName: string;
  amount: number;
  day: string;
  method: string | null;
};

export function CustomerPayment({
  base,
  debt,
  customer,
  onBack,
  onClose,
  onSaved,
  busy,
  onBusy,
}: {
  base: string;
  debt: PharmacyDebt;
  customer: PharmacyCustomerSummary;
  onBack: () => void;
  onClose: () => void;
  onSaved: (receipt: Receipt, print: boolean) => void;
  busy: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(() => baghdadDay());
  const [method, setMethod] = useState<keyof typeof methods>('cash');
  const [print, setPrint] = useState(false);
  const [failure, setFailure] = useState('');
  const request = useRef('');
  const loading = useRef(false);
  const value = Number(amount);
  const valid = Number.isSafeInteger(value) && value > 0 && value <= debt.balance;
  return (
    <form
      className="payment-form"
      aria-label="استلام دفعة"
      aria-busy={busy}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid || loading.current || busy) return;
        loading.current = true;
        onBusy(true);
        setFailure('');
        request.current ||= crypto.randomUUID();
        try {
          const receipt = await api(base + '/invoices/' + debt.id + '/receipts', {
            amount: value,
            day,
            method,
            requestKey: request.current,
          });
          onSaved(
            { ...receipt, reference: debt.reference, customerName: debt.customerName },
            print,
          );
        } catch (err) {
          setFailure((err as Error).message);
        } finally {
          loading.current = false;
          onBusy(false);
        }
      }}
    >
      <div className="account-subtitle">
        <h2>استلام دفعة</h2>
        <button type="button" className="text-button" disabled={busy} onClick={onBack}>
          <BookOpenText size={16} />
          كشف العميل
        </button>
      </div>
      <AccountHeading
        icon={ReceiptText}
        title={
          <>
            {debt.customerName} · <bdi>{debt.reference}</bdi>
          </>
        }
        sub={<bdi>{customer.phone}</bdi>}
      >
        <span className="special-badge warn">
          {debt.status === 'partial' ? 'دفع جزئي' : 'مفتوحة'}
        </span>
      </AccountHeading>
      <div className="account-balance">
        المتبقي على الفاتورة<strong>{money(debt.balance)}</strong>
      </div>
      <div className="account-payment-fields">
        <div className="field">
          <div className="account-inline-label">
            مبلغ الدفعة
            <button
              className="text-button"
              type="button"
              disabled={busy}
              onClick={() => setAmount(String(debt.balance))}
            >
              كامل المتبقي
            </button>
          </div>
          <input
            type="number"
            name="amount"
            inputMode="numeric"
            min={1}
            max={debt.balance}
            step={1}
            aria-label="مبلغ الدفعة (د.ع)"
            placeholder="د.ع"
            required
            disabled={busy}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <label className="field">
          تاريخ الاستلام
          <input
            type="date"
            name="day"
            min={debt.day}
            max={baghdadDay()}
            required
            disabled={busy}
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
      </div>
      <fieldset className="account-methods" disabled={busy}>
        <legend>طريقة الدفع</legend>
        <div className="pharmacy-payment-methods">
          {(Object.keys(methods) as (keyof typeof methods)[]).map((key) => {
            const Icon = icons[key];
            return (
              <button
                type="button"
                aria-pressed={method === key}
                key={key}
                onClick={() => setMethod(key)}
              >
                <Icon size={16} />
                {methods[key]}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="account-fields account-projection" aria-live="polite">
        {amount && !valid ? (
          <p className="ui-error">أدخل مبلغاً صحيحاً من دينار واحد إلى {money(debt.balance)}.</p>
        ) : (
          <>
            <div>
              المتبقي على الفاتورة بعد الدفعة<strong>{money(debt.balance - value)}</strong>
            </div>
            <div>
              إجمالي دَين العميل بعد الدفعة<strong>{money(customer.balance - value)}</strong>
            </div>
          </>
        )}
      </div>
      <label className="account-print-option">
        <input
          type="checkbox"
          checked={print}
          disabled={busy}
          onChange={(e) => setPrint(e.target.checked)}
        />
        طباعة وصل الاستلام بعد الحفظ
      </label>
      {failure && (
        <p className="ui-error" role="alert">
          {failure}
        </p>
      )}
      <div className="account-actions">
        <button className="ui-button" type="submit" disabled={!valid || busy}>
          <Check size={16} />
          {busy ? 'جارٍ الحفظ…' : 'تأكيد استلام ' + (valid ? money(value) : 'الدفعة')}
        </button>
        <button className="ui-button secondary" type="button" disabled={busy} onClick={onClose}>
          <X size={16} />
          إلغاء
        </button>
      </div>
    </form>
  );
}
