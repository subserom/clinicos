'use client';
import JsBarcode from 'jsbarcode';
import {
  invoiceNet,
  invoicePaid,
  invoiceBalance,
} from '../../../../../packages/contracts/src/pharmacy-operations';
import { csvCell } from '../../../../../packages/contracts/src/csv';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type KeyboardEventHandler,
} from 'react';
import { createPortal } from 'react-dom';
import { X, Search, FileText, Printer, Download } from 'lucide-react';
import type { SpecialistInvoice } from '../../../../../packages/contracts/src/specialist';
import { baghdadDay } from '../../../../../packages/config/src/clinic-time';
const amountFormatter = new Intl.NumberFormat('ar-IQ');
const dayFormatter = new Intl.DateTimeFormat('ar-IQ', {
  timeZone: 'Asia/Baghdad',
  dateStyle: 'medium',
});
export const number = (n: number) => amountFormatter.format(n);
export const money = (n: number) => number(n) + ' د.ع';
export const date = (day: string) =>
  dayFormatter.format(new Date(day.length === 10 ? day + 'T12:00:00Z' : day));
export async function api(path: string, body?: unknown, method = 'POST', signal?: AbortSignal) {
  const r = await fetch(path, {
    method: body === undefined ? 'GET' : method,
    signal,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!r.ok) {
    let code = '';
    try {
      const v = await r.json();
      code = v.message || v.code || '';
    } catch {}
    if (r.status === 401) throw Error('انتهت الجلسة. سجّل الدخول مجدداً.');
    if (r.status === 403) throw Error('ما عندك صلاحية لهذا الإجراء أو الوصول موقوف.');
    if (
      (r.status === 400 || r.status === 409) &&
      typeof code === 'string' &&
      /[\u0600-\u06ff]/u.test(code)
    )
      throw Error(code);
    if (r.status === 409)
      throw Error(
        code === 'INSUFFICIENT_STOCK'
          ? 'الكمية المطلوبة غير متاحة ضمن التشغيلات الصالحة.'
          : 'تغيّرت البيانات أو السجل موجود مسبقاً. حدّث الصفحة وراجع الطلب.',
      );
    throw Error(
      r.status === 400
        ? 'تحقق من الحقول والمبالغ والتواريخ المطلوبة.'
        : 'تعذّر إكمال العملية. أعد المحاولة.',
    );
  }
  return r.json();
}
export function Empty({
  children = 'لا يوجد بيانات بعد. ابدأ بإضافة أول سجل.',
}: {
  children?: ReactNode;
}) {
  return (
    <div className="special-empty">
      <FileText size={30} aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}
export function Stats({
  items,
}: {
  items: { label: string; value: string | number; warning?: boolean; tone?: 'green' | 'blue' | 'orange' }[];
}) {
  return (
    <div className="special-stats">
      {items.map((i) => (
        <section className="ui-card" data-tone={i.tone ?? (i.warning ? 'gold' : undefined)} key={i.label}>
          <span>{i.label}</span>
          <strong>{typeof i.value === 'number' ? number(i.value) : i.value}</strong>
        </section>
      ))}
    </div>
  );
}
export function SearchBox({
  value,
  onChange,
  label = 'ابحث بالاسم أو رقم السجل',
  inputRef,
  onKeyDown,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
}) {
  return (
    <label className="special-search">
      <Search size={20} aria-hidden="true" />
      <input
        ref={inputRef}
        onKeyDown={onKeyDown}
        dir="auto"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export type Field = {
  name: string;
  label: string;
  type?: string;
  value?: string | number;
  min?: number | string;
  max?: number | string;
  required?: boolean;
  options?: { value: string; label: string }[];
};
export function EntryDialog({
  title,
  fields,
  children,
  className,
  onClose,
  onSave,
  onDraft,
  saveLabel = 'حفظ',
  notice,
}: {
  title: string;
  fields: Field[];
  children?: ReactNode;
  className?: string;
  onClose: () => void;
  onSave: (data: Record<string, string>, key: string) => Promise<void>;
  onDraft?: (data: Record<string, string>) => Promise<void>;
  saveLabel?: string;
  notice?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    busyRef = useRef(false),
    requestKey = useRef('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    ref.current?.showModal();
    requestKey.current = crypto.randomUUID();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={className ? 'ui-dialog ' + className : 'ui-dialog'}
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else onClose();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button
          className="icon-button"
          type="button"
          aria-label="إغلاق"
          disabled={busy}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </header>
      {notice && (
        <p className="special-notice" role="status">
          {notice}
        </p>
      )}
      <form
        className="ui-form"
        aria-busy={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busyRef.current) return;
          busyRef.current = true;
          setBusy(true);
          setError('');
          const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          try {
            const submitter = (e.nativeEvent as SubmitEvent).submitter;
            if (submitter?.getAttribute('value') === 'draft' && onDraft) await onDraft(data);
            else await onSave(data, requestKey.current);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            busyRef.current = false;
            setBusy(false);
          }
        }}
      >
        {fields.map((f) => (
          <label key={f.name}>
            {f.label}
            {f.options ? (
              <select
                aria-label={f.label}
                name={f.name}
                required={f.required !== false}
                defaultValue={f.value ?? ''}
              >
                {f.options.map((o) => (
                  <option value={o.value} key={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : f.type === 'textarea' ? (
              <textarea
                dir="auto"
                rows={1}
                name={f.name}
                defaultValue={f.value ?? ''}
                maxLength={5000}
                required={f.required !== false}
              />
            ) : (
              <input
                name={f.name}
                type={f.type || 'text'}
                dir={!f.type || f.type === 'text' || f.type === 'search' ? 'auto' : undefined}
                defaultValue={f.value ?? ''}
                min={f.min ?? (f.type === 'number' ? 0 : undefined)}
                max={
                  f.max ??
                  (f.type === 'date' ? undefined : f.type === 'number' ? 1000000000 : undefined)
                }
                maxLength={f.type === 'text' || !f.type ? 160 : undefined}
                step={f.type === 'number' ? 1 : undefined}
                required={f.required !== false}
              />
            )}
          </label>
        ))}
        {children}
        {error && (
          <p className="ui-error full" role="alert">
            {error}
          </p>
        )}
        <div className="actions full">
          <button className="ui-button" disabled={busy}>
            {busy ? 'جارٍ الحفظ…' : saveLabel}
          </button>
          {onDraft && (
            <button className="ui-button secondary" type="submit" value="draft" disabled={busy}>
              حفظ المسودة
            </button>
          )}
          <button className="ui-button secondary" type="button" disabled={busy} onClick={onClose}>
            إلغاء
          </button>
        </div>
      </form>
    </dialog>
  );
}
export function InvoiceList({
  invoices,
  logo,
  pharmacyName,
  onReceipt,
  contactName,
  receiptAllowed,
  onSelect,
  selectedId,
}: {
  invoices: SpecialistInvoice[];
  logo?: string;
  pharmacyName?: string;
  onReceipt?: (i: SpecialistInvoice) => void;
  contactName?: (id: string | null) => string;
  receiptAllowed?: (i: SpecialistInvoice) => boolean;
  onSelect?: (i: SpecialistInvoice) => void;
  selectedId?: string;
}) {
  const [selected, setSelected] = useState<SpecialistInvoice | null>(null);
  return (
    <>
      {!invoices.length ? (
        <Empty />
      ) : (
        <div className="special-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>الفاتورة</th>
                <th>التاريخ</th>
                <th>العميل / المورد</th>
                <th>الإجمالي</th>
                <th>المدفوع</th>
                <th>المتبقي</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => {
                const paid = invoicePaid(i);
                return (
                  <tr
                    key={i.id}
                    aria-selected={selectedId === undefined ? undefined : selectedId === i.id}
                  >
                    <td>
                      <b dir="ltr">{i.reference}</b>
                      <small>
                        {i.kind === 'purchase' ? 'شراء' : i.kind === 'sale' ? 'بيع' : 'خدمة مختبر'}
                      </small>
                    </td>
                    <td>{date(i.day)}</td>
                    <td>{contactName?.(i.contactId) || '—'}</td>
                    <td>{money(invoiceNet(i))}</td>
                    <td>{money(paid)}</td>
                    <td>
                      <span className={'special-badge ' + (paid < invoiceNet(i) ? 'warn' : '')}>
                        {money(invoiceBalance(i))}
                      </span>
                    </td>
                    <td>
                      <div className="actions">
                        <button
                          className="ui-button secondary"
                          onClick={() => (onSelect || setSelected)(i)}
                        >
                          تفاصيل
                        </button>
                        {onReceipt &&
                          (!receiptAllowed || receiptAllowed(i)) &&
                          paid < invoiceNet(i) && (
                            <button className="ui-button secondary" onClick={() => onReceipt(i)}>
                              تسجيل دفعة
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {selected && (
        <InvoicePreview
          invoice={invoices.find((i) => i.id === selected.id) || selected}
          logo={logo}
          pharmacyName={pharmacyName}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
export function PrintDocument({
  children,
  receiptRef,
}: {
  children: ReactNode;
  receiptRef?: Ref<HTMLElement>;
}) {
  return typeof document === 'undefined'
    ? null
    : createPortal(
        <article
          ref={receiptRef}
          className={'special-print-document' + (receiptRef ? ' pharmacy-thermal-receipt' : '')}
        >
          {children}
        </article>,
        document.body,
      );
}
function SaleBarcode({ reference }: { reference: string }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (svg.current)
      JsBarcode(svg.current, reference, {
        format: 'CODE128',
        width: 2,
        height: 72,
        margin: 22,
        displayValue: false,
      });
  }, [reference]);
  return (
    <svg
      ref={svg}
      role="img"
      aria-label={'باركود الفاتورة ' + reference}
      style={{ display: 'block', width: '55mm', maxWidth: '100%', height: 'auto', margin: 'auto' }}
    />
  );
}
const receiptTime = new Intl.DateTimeFormat('ar-IQ', {
  timeZone: 'Asia/Baghdad',
  timeStyle: 'short',
});

function SaleReceipt({
  invoice,
  logo,
  pharmacyName,
}: {
  invoice: SpecialistInvoice;
  logo?: string;
  pharmacyName?: string;
}) {
  const discount = invoice.lines.reduce((sum, line) => sum + (line.invoiceDiscount || 0), 0);
  const issuedAt = invoice.createdAt ? new Date(invoice.createdAt) : undefined;
  const rows: [string, number | undefined][] = [
    ['المجموع', invoice.total + discount],
    ['الخصم', discount],
    ['المرتجع', invoice.returnedTotal || undefined],
    ['المسترد', invoice.refundedTotal || undefined],
    ['الصافي', invoiceNet(invoice)],
    ['المقبوض', invoicePaid(invoice)],
    ['المتبقي', invoiceBalance(invoice)],
  ];
  return (
    <>
      <header className="thermal-receipt-brand">
        {logo && <img src={logo} className="pharmacy-invoice-logo" alt="شعار الصيدلية" />}
        <h1>{pharmacyName || 'فاتورة بيع'}</h1>
      </header>
      <dl className="thermal-receipt-meta">
        <div>
          <dt>رقم الفاتورة</dt>
          <dd>
            <bdi>{invoice.reference}</bdi>
          </dd>
        </div>
        <div>
          <dt>التاريخ</dt>
          <dd>
            {date(invoice.day)}
            {issuedAt && !isNaN(issuedAt.getTime()) && ' · ' + receiptTime.format(issuedAt)}
          </dd>
        </div>
      </dl>
      <table className="ui-table thermal-receipt-lines">
        <thead>
          <tr>
            <th>الصنف</th>
            <th>الكمية</th>
            <th>الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line, index) => (
            <tr key={index}>
              <td>
                <strong>{line.name}</strong>
                <small>سعر الوحدة {money(line.price)}</small>
              </td>
              <td>
                {number(line.quantity)}
                {line.unit && <small>{line.unit}</small>}
              </td>
              <td>{number(line.price * line.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="thermal-receipt-totals">
        {rows.map(([label, amount]) =>
          amount === undefined ? null : (
            <div key={label} className={label === 'الصافي' ? 'thermal-receipt-net' : undefined}>
              <dt>{label}</dt>
              <dd>{money(amount)}</dd>
            </div>
          ),
        )}
      </dl>
      <footer className="thermal-receipt-code">
        <SaleBarcode reference={invoice.reference} />
        <bdi>{invoice.reference}</bdi>
      </footer>
    </>
  );
}

export function AutomaticSalePrint({
  onClose,
  ...receiptProps
}: Parameters<typeof SaleReceipt>[0] & { onClose: () => void }) {
  const receipt = useRef<HTMLElement>(null);
  const finish = useRef(onClose);
  useEffect(() => {
    finish.current = onClose;
  }, [onClose]);

  useEffect(() => {
    let active = true;
    const frame = window.requestAnimationFrame(async () => {
      await Promise.all([
        document.fonts.ready,
        receipt.current?.querySelector('img')?.decode().catch(() => {}),
      ]);
      if (!active || !receipt.current) return;
      try {
        window.print();
      } finally {
        finish.current();
      }
    });
    return () => {
      active = false;
      window.cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <PrintDocument receiptRef={receipt}>
      <SaleReceipt {...receiptProps} />
    </PrintDocument>
  );
}

export function InvoicePreview({
  invoice: i,
  logo,
  pharmacyName,
  onClose,
}: {
  invoice: SpecialistInvoice;
  logo?: string;
  pharmacyName?: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const receipt = useRef<HTMLElement>(null);
  const printing = useRef(false);

  async function printInvoice() {
    if (printing.current) return;
    printing.current = true;
    try {
      await Promise.all([
        document.fonts.ready,
        receipt.current
          ?.querySelector('img')
          ?.decode()
          .catch(() => {}),
      ]);
      if (ref.current?.open) window.print();
    } finally {
      printing.current = false;
    }
  }

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog className="ui-dialog special-invoice" ref={ref} onCancel={onClose}>
      <header>
        <h2>
          فاتورة <span dir="ltr">{i.reference}</span>
        </h2>
        <button className="icon-button" aria-label="إغلاق" onClick={onClose}>
          <X />
        </button>
      </header>
      {logo && <img src={logo} className="pharmacy-invoice-logo" alt="شعار الصيدلية" />}
      {pharmacyName && <h2>{pharmacyName}</h2>}
      <p>{date(i.day)}</p>
      {i.kind === 'sale' && <SaleBarcode reference={i.reference} />}
      {i.kind === 'sale' ? (
        <PrintDocument receiptRef={receipt}>
          <SaleReceipt invoice={i} logo={logo} pharmacyName={pharmacyName} />
        </PrintDocument>
      ) : (
        <PrintDocument>
          {logo && <img src={logo} className="pharmacy-invoice-logo" alt="شعار الصيدلية" />}
          {pharmacyName && <h1>{pharmacyName}</h1>}
          <h2>
            فاتورة <bdi>{i.reference}</bdi>
          </h2>
          <p>{date(i.day)}</p>
          <table className="ui-table">
            <thead>
              <tr>
                <th>الصنف / الخدمة</th>
                <th>الكمية</th>
                <th>السعر</th>
                <th>الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {i.lines.map((l, n) => (
                <tr key={n}>
                  <td>{l.name}</td>
                  <td>{number(l.quantity)}</td>
                  <td>{money(l.price)}</td>
                  <td>{money(l.total ?? l.price * l.quantity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>
            {i.returnedTotal ? 'الإجمالي بعد المرتجعات' : 'الإجمالي'}: {money(invoiceNet(i))}
          </h2>
          {!!i.returnedTotal && (
            <p>
              الإجمالي الأصلي {money(i.total)} · المرتجع {money(i.returnedTotal)} · المسترد{' '}
              {money(i.refundedTotal || 0)}
            </p>
          )}
          <h3>سجل الدفعات</h3>
          {i.receipts.map((r) => (
            <p key={r.id}>
              {date(r.day)} — {money(r.amount)}
            </p>
          ))}
          <h3>المتبقي: {money(invoiceBalance(i))}</h3>
        </PrintDocument>
      )}
      <table className="ui-table">
        <thead>
          <tr>
            <th>الصنف / الخدمة</th>
            <th>الكمية</th>
            <th>السعر</th>
          </tr>
        </thead>
        <tbody>
          {i.lines.map((l, n) => (
            <tr key={n}>
              <td>{l.name}</td>
              <td>{number(l.quantity)}</td>
              <td>{money(l.price)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>الإجمالي: {money(invoiceNet(i))}</h3>
      <h3>سجل الدفعات</h3>
      {i.receipts.length ? (
        i.receipts.map((r) => (
          <p key={r.id}>
            {date(r.day)} — {money(r.amount)}
          </p>
        ))
      ) : (
        <p>لا يوجد دفعات بعد.</p>
      )}
      <button className="ui-button" onClick={() => void printInvoice()}>
        <Printer size={18} />
        طباعة الفاتورة
      </button>
    </dialog>
  );
}
export function receiptFields(
  i: Parameters<typeof invoiceBalance>[0],
  options?: { minDay: string },
): Field[] {
  return [
    {
      name: 'amount',
      label: 'مبلغ الدفعة (د.ع)',
      type: 'number',
      min: 1,
      max: invoiceBalance(i),
    },
    {
      name: 'day',
      label: 'تاريخ الاستلام',
      type: 'date',
      value: baghdadDay(),
      min: options?.minDay,
      max: options ? baghdadDay() : undefined,
    },
    {
      name: 'method',
      label: 'طريقة الدفع',
      value: 'cash',
      options: [
        { value: 'cash', label: 'نقداً' },
        { value: 'card', label: 'بطاقة' },
        { value: 'transfer', label: 'تحويل' },
      ],
    },
  ];
}
export function downloadCsv(filename: string, rows: (string | number | null)[][]) {
  const csv = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function exportInvoices(rows: SpecialistInvoice[]) {
  downloadCsv('statement-' + baghdadDay() + '.csv', [
    ['الفاتورة', 'النوع', 'التاريخ', 'الإجمالي', 'المدفوع', 'المتبقي'],
    ...rows.map((i) => [
      i.reference,
      i.kind,
      i.day,
      invoiceNet(i),
      invoicePaid(i),
      invoiceBalance(i),
    ]),
  ]);
}
export function ExportButton({ rows }: { rows: SpecialistInvoice[] }) {
  return (
    <button
      className="ui-button secondary"
      disabled={!rows.length}
      onClick={() => exportInvoices(rows)}
    >
      <Download size={18} />
      تصدير الكشف
    </button>
  );
}
