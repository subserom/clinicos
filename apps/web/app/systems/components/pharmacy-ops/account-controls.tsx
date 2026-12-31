'use client';

import { useTabMotion } from '../../../components/ui/use-tab-motion';
import { useEffect, useId, type ReactNode } from 'react';
import { Check, type LucideIcon } from 'lucide-react';
import { number, PrintDocument } from '../shared';

export function AccountSwitch({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: { id: string; label: string; icon?: LucideIcon; count?: number }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const prefix = useId();
  const ref = useTabMotion(value);
  return (
    <div ref={ref} className="account-switch" role="group" aria-label={label}>
      {choices.map(({ id, label, icon: Icon, count }) => (
        <button
          key={id}
          id={prefix + id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          {Icon && <Icon size={16} />} {label}
          {count !== undefined && <b>{number(count)}</b>}
        </button>
      ))}
    </div>
  );
}

export function Balance({ amount, paidLabel = 'مسدّدة' }: { amount: number; paidLabel?: string }) {
  return (
    <span className={'special-badge' + (amount > 0 ? ' warn' : '')}>
      {amount > 0 ? (
        number(amount)
      ) : (
        <>
          <Check size={14} />
          {paidLabel}
        </>
      )}
    </span>
  );
}

export function AccountHeading({
  icon: Icon,
  title,
  sub,
  children,
}: {
  icon: LucideIcon;
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="account-heading">
      <span className="account-symbol">
        <Icon size={22} />
      </span>
      <div>
        <h2>{title}</h2>
        {sub && <small>{sub}</small>}
      </div>
      {children}
    </div>
  );
}

export function AccountPrint({ children, onDone }: { children: ReactNode; onDone: () => void }) {
  useEffect(() => {
    let cancelled = false;
    const image = document.querySelector<HTMLImageElement>('.special-print-document img');
    Promise.all([document.fonts.ready, image?.decode().catch(() => {})]).then(() => {
      if (cancelled) return;
      window.print();
      onDone();
    });
    return () => {
      cancelled = true;
    };
  }, [onDone]);
  return <PrintDocument>{children}</PrintDocument>;
}

export function pageOf(page: number, total: number, size = 10) {
  return Math.max(0, Math.min(page, Math.ceil(total / size) - 1));
}

export function normalizeTerm(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
}

export function phoneDigits(value: string) {
  return normalizeTerm(value)
    .replace(/\D/g, '')
    .replace(/^(00964|964)7/, '07');
}
