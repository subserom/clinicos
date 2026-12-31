'use client';

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpLeft, CircleCheck, SlidersHorizontal, type LucideIcon } from 'lucide-react';

export type MetricItem = {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  tone: 'teal' | 'green' | 'blue' | 'red' | 'orange' | 'gold';
  active?: boolean;
  onClick?: () => void;
};

export function MetricCards({
  items,
  className = '',
}: {
  items: readonly MetricItem[];
  className?: string;
}) {
  return (
    <div className={'pharmacy-metrics ' + className} data-count={items.length}>
      {items.map(({ label, value, icon: Icon, tone, onClick, active }) => {
        const body = (
          <>
            <Icon aria-hidden size={23} />
            <div>
              <strong>{value}</strong>
              <small>{label}</small>
            </div>
            {active ? (
              <CircleCheck aria-hidden size={17} />
            ) : onClick && active === undefined ? (
              <ArrowUpLeft aria-hidden size={16} />
            ) : null}
          </>
        );
        return onClick ? (
          <button
            key={label}
            type="button"
            className="pharmacy-metric"
            data-tone={tone}
            aria-pressed={active}
            onClick={onClick}
          >
            {body}
          </button>
        ) : (
          <section key={label} className="pharmacy-metric" data-tone={tone}>
            {body}
          </section>
        );
      })}
    </div>
  );
}

export function FilterMenu({
  active,
  children,
  onReset,
  onOpen,
  onApply,
}: {
  active: boolean;
  children: ReactNode;
  onReset: () => void;
  onOpen?: () => void;
  onApply?: () => void;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const popup = menu.current;
    const anchor = trigger.current;
    if (!open || !popup || !anchor) return;
    const place = () => {
      const bounds = anchor.getBoundingClientRect();
      const { offsetHeight: height, offsetWidth: width } = popup;
      const left =
        getComputedStyle(anchor).direction === 'rtl' ? bounds.left : bounds.right - width;
      popup.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px';
      popup.style.top =
        Math.max(
          8,
          bounds.bottom + height + 14 > window.innerHeight && bounds.top >= height + 14
            ? bounds.top - height - 6
            : Math.min(bounds.bottom + 6, window.innerHeight - height - 8),
        ) + 'px';
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(popup);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      resize.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);
  const apply = () => {
    const fields = menu.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      'input,select',
    );
    if (fields && Array.from(fields).some((field) => !field.reportValidity())) return;
    onApply?.();
    menu.current?.hidePopover();
  };
  return (
    <>
      <button
        type="button"
        ref={trigger}
        popoverTarget={id}
        aria-expanded={open}
        data-active={active}
        className="ui-button secondary pharmacy-filter-button"
        onClick={() => {
          if (!open) onOpen?.();
        }}
      >
        <SlidersHorizontal size={17} /> الفلاتر
      </button>
      <div
        ref={menu}
        popover="auto"
        role="group"
        aria-label="خيارات التصفية"
        id={id}
        className="pharmacy-filter-menu"
        onToggle={(e) => setOpen(e.newState === 'open')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
            e.preventDefault();
            apply();
          }
        }}
      >
        {children}
        <div className="actions">
          <button className="ui-button" type="button" onClick={apply}>
            تطبيق
          </button>
          <button
            className="ui-button secondary"
            type="button"
            onClick={() => {
              onReset();
              menu.current?.hidePopover();
            }}
          >
            إعادة ضبط
          </button>
        </div>
      </div>
    </>
  );
}

export type RecordFilter = { from: string; to: string; status?: string };
export function RecordFilters({
  value,
  onFilter,
}: {
  value: RecordFilter;
  onFilter: (v: RecordFilter) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <FilterMenu
      active={!!(value.from || value.to || (value.status && value.status !== 'all'))}
      onOpen={() => setDraft(value)}
      onApply={() => onFilter(draft)}
      onReset={() => onFilter({ from: '', to: '', status: 'all' })}
    >
      {value.status !== undefined && (
        <label className="field">
          الحالة
          <select
            aria-label="تصفية الفواتير حسب الحالة"
            value={draft.status ?? 'all'}
            onChange={(e) => setDraft({ ...draft, status: e.target.value })}
          >
            <option value="all">الكل</option>
            <option value="complete">مكتملة الدفع</option>
            <option value="credit">آجلة</option>
          </select>
        </label>
      )}
      <div className="pharmacy-period-fields">
        <label className="field">
          من تاريخ
          <input
            type="date"
            value={draft.from}
            max={draft.to || undefined}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label className="field">
          إلى تاريخ
          <input
            type="date"
            value={draft.to}
            min={draft.from || undefined}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
      </div>
    </FilterMenu>
  );
}
