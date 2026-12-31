import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookingQr } from '../clinic/booking-ticket';
import { FileText, Plus } from 'lucide-react';
import {
  vetExpenseCategories,
  vetFinancialMethods,
  vetInvoiceCategories,
  type VetInvoiceInput,
} from '../../../../packages/contracts/src/vet-finance';
import { vetFinanceText } from '../../../../packages/localization/src/vet-finance';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import { vetError } from './clinic-fields';
import type { VetLocale } from './booking-form';
import {
  dateLabel,
  RecordError,
  request,
  titleOf,
  today,
  useData,
  type Animal,
  type Owner,
  type Rows,
} from './records/shared';

type ListInvoice = {
  id: string;
  serial: string;
  ownerName: string;
  ownerId: string;
  day: string;
  status: 'draft' | 'issued' | 'cancelled';
  version: number;
  totalIqd: number;
  paidIqd: number;
};
type Invoice = ListInvoice & {
  clinicName: string;
  organizationId: string;
  branchId: string;
  logo?: string;
  appointments: { id: string; day: string; time: string | null; number: number }[];
  subtotalIqd: number;
  discountIqd: number;
  notes: string;
  lines: {
    id: string;
    label: string;
    category: string;
    animalName?: string;
    quantity: string;
    unitPriceIqd: number;
    lineTotalIqd: number;
    discountIqd: number;
    notes: string;
  }[];
  ledger: {
    id: string;
    day: string;
    kind: string;
    method: string;
    amountIqd: number;
    notes: string;
  }[];
};
type Expense = {
  id: string;
  title: string;
  day: string;
  category: string;
  method: string;
  amountIqd: number;
};
type Shift = {
  id: string;
  openedAt: string;
  closedAt: string | null;
  openingIqd: number;
  expectedCashIqd: string | null;
  actualCashIqd: string | null;
  differenceIqd: string | null;
  version: number;
  closing?: {
    entries: { kind: string; method: string; amount: string }[];
    expenses: { method: string; amount: string }[];
  };
};
type Candidate = {
  kind: NonNullable<VetInvoiceInput['lines'][number]['source']>['kind'];
  id: string;
  label?: string;
  animalId?: string;
  farmId?: string;
  amount?: number;
  category: VetInvoiceInput['lines'][number]['category'];
  fixed?: boolean;
};
type EditableLine = VetInvoiceInput['lines'][number] & { key: string; fixed?: boolean };
const blank = (): EditableLine => ({
  key: crypto.randomUUID(),
  label: '',
  category: 'consultation',
  quantity: '1',
  unitPriceIqd: 0,
  discountIqd: 0,
  notes: '',
});
const asMoney = (locale: VetLocale, value: number | bigint | string) =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-IQ' : 'en-IQ').format(
    typeof value === 'string' ? BigInt(value) : value,
  );

export default function VetFinance({
  base,
  locale,
  canDiscount,
  initialOwner,
  initialAnimal,
  initialInvoice,
}: {
  base: string;
  locale: VetLocale;
  canDiscount: boolean;
  initialOwner?: string;
  initialAnimal?: string;
  initialInvoice?: string;
}) {
  const t = (id: string) => vetFinanceText(locale, id);
  const [tab, setTab] = useState<'invoices' | 'expenses' | 'shifts'>('invoices'),
    [revision, refresh] = useState(0),
    [page, setPage] = useState(1);
  const [open, setOpen] = useState<
    'invoice' | 'newInvoice' | 'expense' | 'openShift' | 'closeShift' | 'correctShift' | undefined
  >(initialInvoice ? 'invoice' : undefined);
  const [invoiceId, setInvoiceId] = useState(initialInvoice || ''),
    [shift, setShift] = useState<Shift>();
  const [ownerId, setOwner] = useState(initialOwner),
    [animalId, setAnimal] = useState(initialAnimal);
  const [ownerQuery, search] = useState('');
  const ownerPicker = useData<Rows<Owner>>(
    tab === 'invoices' && ownerQuery.trim().length >= 2
      ? base + '/records/owners?' + new URLSearchParams({ q: ownerQuery })
      : '',
    0,
    200,
  );
  const params = new URLSearchParams({
    page: String(page),
    ...(ownerId ? { ownerId } : {}),
    ...(animalId ? { animalId } : {}),
  });
  const invoices = useData<
    Rows<ListInvoice> & { totals: { totalIqd: number | null; paidIqd: number | null } }
  >(tab === 'invoices' ? base + '/invoices?' + params : '', revision);
  const expenses = useData<Rows<Expense>>(
    tab === 'expenses' ? base + '/expenses?page=' + page : '',
    revision,
  );
  const shifts = useData<Rows<Shift>>(
    tab === 'shifts' || open === 'invoice'
      ? base + '/cash-shifts?page=' + (tab === 'shifts' ? page : 1)
      : '',
    revision,
  );
  const [summaryId, setSummaryId] = useState('');
  const summary = invoices?.data?.rows.find((row) => row.id === summaryId) ?? invoices?.data?.rows[0];
  const data = tab === 'invoices' ? invoices : tab === 'expenses' ? expenses : shifts;
  const complete = () => {
    refresh((n) => n + 1);
    setOpen(undefined);
  };
  return (
    <div className="ui-form">
      <div className="actions">
        {(['invoices', 'expenses', 'shifts'] as const).map((name) => (
          <button
            className="ui-button secondary"
            key={name}
            aria-pressed={tab === name}
            onClick={() => {
              setTab(name);
              setPage(1);
            }}
          >
            {t(name)}
          </button>
        ))}
        {tab === 'invoices' && (
          <button className="ui-button primary" onClick={() => setOpen('newInvoice')}>
            <Plus size={18} />
            {t('newInvoice')}
          </button>
        )}
        {tab === 'expenses' && (
          <button className="ui-button primary" onClick={() => setOpen('expense')}>
            {t('addExpense')}
          </button>
        )}
        {tab === 'shifts' &&
          shifts?.data &&
          !shifts.data.rows.some((row) => !row.closedAt) &&
          page === 1 && (
            <button className="ui-button primary" onClick={() => setOpen('openShift')}>
              {t('openShift')}
            </button>
          )}
      </div>
      <section className="ui-card ui-form">
        {!!data?.error && <p role="alert">{vetError(data.error, locale)}</p>}
        {tab === 'invoices' && (
          <>
            <label className="field">
              <span>{t('selectOwner')}</span>
              <input
                type="search"
                value={ownerQuery}
                maxLength={120}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            {ownerPicker?.data && (
              <div className="vet-booking-matches">
                {ownerPicker.data.rows.map((owner) => (
                  <button
                    className="text-button"
                    key={owner.id}
                    type="button"
                    onClick={() => {
                      setOwner(owner.id);
                      setAnimal(undefined);
                      setPage(1);
                      search('');
                    }}
                  >
                    {owner.fullName} · <bdi>{owner.ownerNumber}</bdi>
                  </button>
                ))}
              </div>
            )}
            {(ownerId || animalId) && (
              <button
                className="ui-button secondary"
                type="button"
                onClick={() => {
                  setOwner(undefined);
                  setAnimal(undefined);
                  setPage(1);
                }}
              >
                {t('all')}
              </button>
            )}
            {invoices?.data?.totals && (
              <div className="actions">
                <span>
                  {t('totalIqd')} · {asMoney(locale, invoices.data.totals.totalIqd ?? 0)} {t('iqd')}
                </span>
                <span>
                  {t('paidIqd')} · {asMoney(locale, invoices.data.totals.paidIqd ?? 0)} {t('iqd')}
                </span>
                <span>
                  {t('balance')} ·{' '}
                  {asMoney(
                    locale,
                    (invoices.data.totals.totalIqd ?? 0) - (invoices.data.totals.paidIqd ?? 0),
                  )}{' '}
                  {t('iqd')}
                </span>
              </div>
            )}
            {!!invoices?.data?.rows.length && (
              <div className="vet-invoice-layout"><div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {['serial', 'owner', 'day', 'status', 'totalIqd', 'paidIqd', 'balance'].map(
                        (id) => (
                          <th key={id}>{t(id)}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.data.rows.map((row) => (
                      <tr key={row.id} data-current={row.id === summary?.id} onClick={() => setSummaryId(row.id)} onFocus={() => setSummaryId(row.id)}>
                        <td>
                          <button
                            className="text-button"
                            onClick={() => {
                              setInvoiceId(row.id);
                              setOpen('invoice');
                            }}
                          >
                            <FileText size={14} /> <bdi>{row.serial.slice(0, 14)}</bdi>
                          </button>
                        </td>
                        <td>{row.ownerName}</td>
                        <td>{dateLabel(row.day, locale)}</td>
                        <td>
                          {t(
                            row.status === 'issued'
                              ? row.paidIqd === row.totalIqd
                                ? 'paid'
                                : row.paidIqd
                                  ? 'partial'
                                  : 'unpaid'
                              : row.status,
                          )}
                        </td>
                        <td>{asMoney(locale, row.totalIqd)}</td>
                        <td>{asMoney(locale, row.paidIqd)}</td>
                        <td>{asMoney(locale, row.totalIqd - row.paidIqd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {summary && <aside className="vet-invoice-summary">
                <h2>{t('preview')}</h2>
                <strong>{summary.ownerName}</strong><bdi>{summary.serial}</bdi>
                {(['totalIqd', 'paidIqd', 'balance'] as const).map((key) => (
                  <p key={key}><span>{t(key)}</span><b>{asMoney(locale, key === 'balance' ? summary.totalIqd - summary.paidIqd : summary[key])} {t('iqd')}</b></p>
                ))}
                <button className="ui-button secondary" onClick={() => { setInvoiceId(summary.id); setOpen('invoice'); }}>{t('preview')}</button>
              </aside>}
              </div>
            )}
          </>
        )}
        {tab === 'expenses' && !!expenses?.data?.rows.length && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {['title', 'category', 'day', 'method', 'amountIqd'].map((id) => (
                    <th key={id}>{t(id)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {expenses.data.rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.title}</td>
                    <td>{t(row.category)}</td>
                    <td>{dateLabel(row.day, locale)}</td>
                    <td>{t(row.method)}</td>
                    <td>
                      {asMoney(locale, row.amountIqd)} {t('iqd')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === 'shifts' &&
          shifts?.data?.rows.map((row) => (
            <article className="ui-card" key={row.id}>
              <h3>
                {t(row.closedAt ? 'closed' : 'opened')} · {dateLabel(row.openedAt, locale)}
              </h3>
              <p>
                {t('openingIqd')} · {asMoney(locale, row.openingIqd)}
              </p>
              {row.closedAt ? (
                <>
                  <p>
                    {t('expectedCashIqd')} {asMoney(locale, row.expectedCashIqd ?? '0')} ·{' '}
                    {t('actualCashIqd')} {asMoney(locale, row.actualCashIqd ?? '0')} ·{' '}
                    {t('differenceIqd')} {asMoney(locale, row.differenceIqd ?? '0')}
                  </p>
                  {row.closing?.entries.map((entry) => (
                    <p key={entry.kind + entry.method}>
                      {t(entry.kind)} · {t(entry.method)} · {asMoney(locale, entry.amount)}
                    </p>
                  ))}
                  {row.closing?.expenses.map((entry) => (
                    <p key={entry.method}>
                      {t('expenses')} · {t(entry.method)} · {asMoney(locale, entry.amount)}
                    </p>
                  ))}
                  {canDiscount && (
                    <button
                      className="ui-button secondary"
                      onClick={() => {
                        setShift(row);
                        setOpen('correctShift');
                      }}
                    >
                      {t('correctShift')}
                    </button>
                  )}
                </>
              ) : (
                <button
                  className="ui-button secondary"
                  onClick={() => {
                    setShift(row);
                    setOpen('closeShift');
                  }}
                >
                  {t('closeShift')}
                </button>
              )}
            </article>
          ))}
        {data?.data?.rows.length === 0 && <p>{t('noRows')}</p>}
        {(data?.data?.more || page > 1) && (
          <div className="actions">
            <button
              className="ui-button secondary"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              {t('previous')}
            </button>
            <button
              className="ui-button secondary"
              disabled={!data?.data?.more}
              onClick={() => setPage(page + 1)}
            >
              {t('next')}
            </button>
          </div>
        )}
      </section>
      {open === 'newInvoice' && (
        <InvoiceForm
          base={base}
          locale={locale}
          allowDiscount={canDiscount}
          initialOwner={ownerId}
          close={() => setOpen(undefined)}
          complete={(id) => {
            setInvoiceId(id);
            setOpen('invoice');
            refresh((n) => n + 1);
          }}
        />
      )}
      {open === 'invoice' && (
        <InvoiceDialog
          base={base}
          id={invoiceId}
          locale={locale}
          close={complete}
          hasShift={!!shifts?.data?.rows.some((row) => !row.closedAt)}
        />
      )}
      {open && ['expense', 'openShift', 'closeShift', 'correctShift'].includes(open) && (
        <CashForm
          type={open}
          base={base}
          locale={locale}
          shift={shift}
          close={() => setOpen(undefined)}
          complete={complete}
        />
      )}
    </div>
  );
}

function useSave() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const attempt = useRef<{ signature: string; key: string }>(null);
  async function save<T>(path: string, method: string, payload: unknown) {
    const signature = path + JSON.stringify(payload);
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setError(undefined);
    try {
      return await request<T>(path, method, {
        ...(payload as object),
        requestKey: attempt.current.key,
      });
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, save };
}
function InvoiceForm({
  base,
  locale,
  allowDiscount,
  initialOwner,
  close,
  complete,
}: {
  base: string;
  locale: VetLocale;
  allowDiscount: boolean;
  initialOwner?: string;
  close: () => void;
  complete: (id: string) => void;
}) {
  const t = (id: string) => vetFinanceText(locale, id),
    writer = useSave();
  const [q, setQuery] = useState(''),
    [owner, setOwner] = useState(initialOwner || ''),
    [farm, setFarm] = useState('');
  const [lines, setLines] = useState<EditableLine[]>(() => [blank()]);
  const ownerData = useData<Owner>(owner ? base + '/records/owners/' + owner : '');
  const matches = useData<Rows<Owner>>(
    q.trim().length >= 2 ? base + '/records/owners?' + new URLSearchParams({ q }) : '',
    0,
    220,
  );
  const animals = useData<Rows<Animal>>(
    owner ? base + '/records/animals?' + new URLSearchParams({ ownerId: owner }) : '',
  );
  const sources = useData<{ candidates: Candidate[]; farms: { id: string; name: string }[] }>(
    owner ? base + '/invoice-sources?ownerId=' + owner : '',
  );
  function update(line: EditableLine) {
    setLines((items) => items.map((item) => (item.key === line.key ? line : item)));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owner || !lines.length) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      ownerId: owner,
      farmId: farm || undefined,
      day: form.get('day'),
      notes: form.get('notes'),
      discountIqd: Number(form.get('discount') || 0),
      lines: lines.map(({ key, fixed, ...line }) => line),
    };
    const result = await writer.save<{ id: string }>(base + '/invoices', 'POST', payload);
    if (result) complete(result.id);
  }
  return (
    <WorkbenchDialog title={t('newInvoice')} language={locale} close={close} busy={writer.busy}>
      <form className="ui-form" onSubmit={save}>
        <fieldset className="ui-form" disabled={writer.busy}>
          <label className="field">
            <span>{t('selectOwner')}</span>
            <input
              type="search"
              value={q}
              maxLength={120}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="vet-booking-matches">
            {matches?.data?.rows.map((item) => (
              <button
                type="button"
                key={item.id}
                className="text-button"
                aria-pressed={owner === item.id}
                onClick={() => {
                  if (owner !== item.id) {
                    setOwner(item.id);
                    setFarm('');
                    setLines([blank()]);
                  }
                  setQuery('');
                }}
              >
                {item.fullName} · {item.ownerNumber}
              </button>
            ))}
          </div>
          {ownerData?.data && <strong>{ownerData.data.fullName}</strong>}
          {!!sources?.data?.farms.length && (
            <label className="field">
              <span>{t('farm')}</span>
              <select
                value={farm}
                onChange={(e) => {
                  setFarm(e.target.value);
                  setLines((entries) =>
                    entries.filter((line) => !line.source || !line.source.kind.startsWith('farm_')),
                  );
                }}
              >
                <option value="">—</option>
                {sources.data.farms.map((row) => (
                  <option value={row.id} key={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>{t('day')}</span>
            <input required name="day" type="date" defaultValue={today()} max={today()} />
          </label>
          {lines.map((line) => {
            const used = new Set(
              lines
                .filter((row) => row.key !== line.key && row.source)
                .map((row) => row.source!.kind + ':' + row.source!.id),
            );
            const available =
              sources?.data?.candidates.filter(
                (row) => (!row.farmId || row.farmId === farm) && !used.has(row.kind + ':' + row.id),
              ) || [];
            return (
              <fieldset key={line.key} className="ui-form">
                <legend>{t('item')}</legend>
                <div className="vet-fields">
                  {!!available.length && (
                    <label className="field">
                      <span>{t('source')}</span>
                      <select
                        value={line.source ? line.source.kind + ':' + line.source.id : ''}
                        onChange={(e) => {
                          const selected = available.find(
                            (row) => row.kind + ':' + row.id === e.target.value,
                          );
                          update(
                            selected
                              ? {
                                  ...line,
                                  source: { kind: selected.kind, id: selected.id },
                                  animalId: selected.animalId,
                                  category: selected.category,
                                  label: selected.label || t(selected.category),
                                  quantity: '1',
                                  unitPriceIqd: selected.amount ?? 0,
                                  fixed: selected.fixed,
                                }
                              : {
                                  ...line,
                                  source: undefined,
                                  fixed: false,
                                  label: '',
                                  animalId: undefined,
                                },
                          );
                        }}
                      >
                        <option value="">{t('manual')}</option>
                        {available.map((row) => (
                          <option value={row.kind + ':' + row.id} key={row.kind + ':' + row.id}>
                            {t(row.kind)} · {row.label || t(row.category)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!line.source && (
                    <label className="field">
                      <span>{t('animal')}</span>
                      <select
                        value={line.animalId || ''}
                        onChange={(e) => update({ ...line, animalId: e.target.value || undefined })}
                      >
                        <option value="">—</option>
                        {animals?.data?.rows.map((row) => (
                          <option key={row.id} value={row.id}>
                            {titleOf(row)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="field">
                    <span>{t('title')}</span>
                    <input
                      required
                      dir="auto"
                      maxLength={160}
                      value={line.label}
                      onChange={(e) => update({ ...line, label: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>{t('category')}</span>
                    <select
                      value={line.category}
                      onChange={(e) =>
                        update({
                          ...line,
                          category:
                            vetInvoiceCategories.find((id) => id === e.target.value) ?? 'other',
                        })
                      }
                    >
                      {vetInvoiceCategories.map((id) => (
                        <option key={id} value={id}>
                          {t(id)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{t('quantity')}</span>
                    <input
                      inputMode="decimal"
                      required
                      readOnly={line.fixed}
                      value={line.quantity}
                      onChange={(e) => update({ ...line, quantity: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>{t('unitPriceIqd')}</span>
                    <input
                      type="number"
                      required
                      min={0}
                      readOnly={line.fixed}
                      value={line.unitPriceIqd}
                      onChange={(e) => update({ ...line, unitPriceIqd: Number(e.target.value) })}
                    />
                  </label>
                  {allowDiscount && (
                    <label className="field">
                      <span>{t('discountIqd')}</span>
                      <input
                        type="number"
                        min={0}
                        value={line.discountIqd}
                        onChange={(e) => update({ ...line, discountIqd: Number(e.target.value) })}
                      />
                    </label>
                  )}
                  <label className="field">
                    <span>{t('notes')}</span>
                    <input
                      dir="auto"
                      value={line.notes}
                      onChange={(e) => update({ ...line, notes: e.target.value })}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="text-button"
                  disabled={lines.length === 1}
                  onClick={() => setLines((rows) => rows.filter((row) => row.key !== line.key))}
                >
                  {t('remove')}
                </button>
              </fieldset>
            );
          })}
          <button
            type="button"
            className="ui-button secondary"
            disabled={lines.length >= 60}
            onClick={() => setLines((rows) => [...rows, blank()])}
          >
            {t('addLine')}
          </button>
          {allowDiscount && (
            <label className="field">
              <span>
                {t('discountIqd')} · {t('totalIqd')}
              </span>
              <input name="discount" type="number" min={0} defaultValue={0} />
            </label>
          )}
          <label className="field">
            <span>
              {t('notes')} · {t('invoices')}
            </span>
            <textarea name="notes" rows={1} dir="auto" maxLength={1000} />
          </label>
          {!!writer.error && <p role="alert">{vetError(writer.error, locale)}</p>}
          <button className="ui-button primary" disabled={!owner || !lines.length}>
            {t('save')}
          </button>
        </fieldset>
      </form>
    </WorkbenchDialog>
  );
}

function InvoiceDialog({
  base,
  id,
  locale,
  hasShift,
  close,
}: {
  base: string;
  id: string;
  locale: VetLocale;
  hasShift: boolean;
  close: () => void;
}) {
  const t = (id: string) => vetFinanceText(locale, id),
    writer = useSave();
  const [revision, refresh] = useState(0),
    [action, setAction] = useState<'issue' | 'pay' | 'refund' | 'cancel'>(),
    [size, setSize] = useState<'a4' | 'thermal'>('a4');
  const path = base + '/invoices/' + id,
    data = useData<Invoice>(path, revision),
    invoice = data?.data;
  const printVersion = useRef<number | null>(null);
  const paper = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!invoice || invoice.version !== printVersion.current) return;
    const frame = requestAnimationFrame(() => {
      printVersion.current = null;
      void print(size);
    });
    return () => cancelAnimationFrame(frame);
  }, [invoice, size]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || !invoice) return;
    const fields = new FormData(event.currentTarget);
    const extra =
      action === 'pay' || action === 'refund'
        ? {
            amountIqd: Number(fields.get('amount')),
            method: fields.get('method'),
            notes: fields.get('notes'),
          }
        : action === 'cancel'
          ? { reason: fields.get('notes') }
          : {};
    const saved = await writer.save<ListInvoice>(path, 'PATCH', { action, version: invoice.version, ...extra });
    if (saved) {
      if (action === 'pay') printVersion.current = saved.version;
      refresh((n) => n + 1);
      setAction(undefined);
    }
  }
  async function print(mode: typeof size) {
    setSize(mode);
    await document.fonts.ready;
    await paper.current?.querySelector('img')?.decode().catch(() => {});
    requestAnimationFrame(() => {
      if (paper.current?.isConnected) window.print();
    });
  }
  return (
    <WorkbenchDialog title={t('preview')} language={locale} busy={writer.busy} close={close}>
      {!!data?.error && <p role="alert">{vetError(data.error, locale)}</p>}
      {invoice && (
        <>
          <style media="print">
            {size === 'thermal'
              ? '@page{size:auto;margin:3mm}.vet-invoice-doc{max-width:76mm;font-size:10pt}'
              : '@page{size:A4;margin:12mm}'}
          </style>
          <article ref={paper} className="workbench-print-body vet-certificate vet-invoice-doc">
            {invoice.logo && (
              <img src={invoice.logo} alt="" style={{ maxHeight: 65, maxWidth: 130 }} />
            )}
            <h2>{invoice.clinicName}</h2>
            {invoice.appointments.map((a) => (
              <p key={a.id}>
                {dateLabel(a.day, locale)} {a.time} · #{a.number}
              </p>
            ))}
            <p>
              {t('serial')} · <bdi>{invoice.serial}</bdi> · {dateLabel(invoice.day, locale)}
            </p>
            <p>{t(invoice.status)}</p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {['item', 'quantity', 'unitPriceIqd', 'discountIqd', 'totalIqd'].map((id) => (
                      <th key={id}>{t(id)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {invoice.lines.map((line) => (
                    <tr key={line.id}>
                      <td>
                        {line.label === line.animalName || line.label === invoice.ownerName
                          ? t(line.category)
                          : line.label}
                      </td>
                      <td>{line.quantity}</td>
                      <td>{asMoney(locale, line.unitPriceIqd)}</td>
                      <td>{asMoney(locale, line.discountIqd)}</td>
                      <td>{asMoney(locale, line.lineTotalIqd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ width: '35mm', margin: 'auto' }}>
              <BookingQr
                label={locale === 'ar' ? 'رمز الفاتورة' : 'Invoice QR'}
                value={
                  new URL(
                    '/vet?' +
                      new URLSearchParams({
                        org: invoice.organizationId,
                        branch: invoice.branchId,
                        view: 'accounts',
                        entry: invoice.id,
                      }),
                    window.location.origin,
                  ).href
                }
              />
            </div>
            <p>
              {t('subtotalIqd')} · {asMoney(locale, invoice.subtotalIqd)} {t('iqd')} ·{' '}
              {t('discountIqd')} · {asMoney(locale, invoice.discountIqd)}
            </p>
            <p>
              <strong>
                {t('totalIqd')} · {asMoney(locale, invoice.totalIqd)} {t('iqd')}
              </strong>
            </p>
            <p>
              {t('paidIqd')} · {asMoney(locale, invoice.paidIqd)} · {t('balance')} ·{' '}
              {asMoney(locale, invoice.totalIqd - invoice.paidIqd)} {t('iqd')}
            </p>
          </article>
          {!!invoice.ledger.length && (
            <section className="no-print">
              <h3>{t('receipts')}</h3>
              {invoice.ledger.map((row) => (
                <p key={row.id}>
                  {t(row.kind)} · {t(row.method)} · {asMoney(locale, row.amountIqd)} ·{' '}
                  {dateLabel(row.day, locale)} {row.notes}
                </p>
              ))}
            </section>
          )}
          <div className="actions no-print">
            {invoice.status === 'draft' && (
              <button className="ui-button primary" onClick={() => setAction('issue')}>
                {t('issue')}
              </button>
            )}
            {invoice.status === 'issued' && (
              <>
                {hasShift && invoice.totalIqd > invoice.paidIqd && (
                  <button className="ui-button primary" onClick={() => setAction('pay')}>
                    {t('pay')}
                  </button>
                )}
                {hasShift && invoice.paidIqd > 0 && (
                  <button className="ui-button secondary" onClick={() => setAction('refund')}>
                    {t('refund')}
                  </button>
                )}
                <button className="ui-button secondary" onClick={() => print('a4')}>
                  {t('a4')}
                </button>
                <button className="ui-button secondary" onClick={() => print('thermal')}>
                  {t('thermal')}
                </button>
              </>
            )}
            {invoice.status !== 'cancelled' && invoice.paidIqd === 0 && (
              <button className="ui-button secondary" onClick={() => setAction('cancel')}>
                {t('cancel')}
              </button>
            )}
          </div>
          {action && (
            <form className="ui-form no-print" onSubmit={save}>
              {(action === 'pay' || action === 'refund') && (
                <div className="vet-fields">
                  <label className="field">
                    <span>{t('amountIqd')}</span>
                    <input
                      name="amount"
                      type="number"
                      min={1}
                      required
                      max={action === 'pay' ? invoice.totalIqd - invoice.paidIqd : invoice.paidIqd}
                    />
                  </label>
                  <label className="field">
                    <span>{t('method')}</span>
                    <select name="method">
                      {vetFinancialMethods.map((id) => (
                        <option value={id} key={id}>
                          {t(id)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {action !== 'issue' && (
                <label className="field">
                  <span>{t(action === 'pay' ? 'notes' : 'reason')}</span>
                  <input
                    name="notes"
                    required={action !== 'pay'}
                    minLength={action === 'pay' ? undefined : 3}
                    maxLength={500}
                    dir="auto"
                  />
                </label>
              )}
              {!!writer.error && <p role="alert">{vetError(writer.error, locale)}</p>}
              <button className="ui-button primary" disabled={writer.busy}>
                {t('save')}
              </button>
            </form>
          )}
        </>
      )}
    </WorkbenchDialog>
  );
}

function CashForm({
  type,
  base,
  locale,
  shift,
  close,
  complete,
}: {
  type: string;
  base: string;
  locale: VetLocale;
  shift?: Shift;
  close: () => void;
  complete: () => void;
}) {
  const t = (id: string) => vetFinanceText(locale, id),
    writer = useSave();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const payload =
      type === 'expense'
        ? {
            title: fields.get('title'),
            amountIqd: Number(fields.get('amount')),
            method: fields.get('method'),
            category: fields.get('category'),
            notes: fields.get('notes'),
          }
        : type === 'openShift'
          ? { openingIqd: Number(fields.get('amount')) }
          : {
              version: shift?.version,
              actualCashIqd: Number(fields.get('amount')),
              ...(type === 'correctShift' ? { reason: fields.get('notes') } : {}),
            };
    const path =
      base +
      (type === 'expense'
        ? '/expenses'
        : type === 'openShift'
          ? '/cash-shifts'
          : '/cash-shifts/' + shift?.id + '/' + (type === 'correctShift' ? 'correct' : 'close'));
    if (await writer.save(path, 'POST', payload)) complete();
  }
  return (
    <WorkbenchDialog
      title={t(type === 'expense' ? 'addExpense' : type)}
      language={locale}
      close={close}
      busy={writer.busy}
    >
      <form className="ui-form" onSubmit={save}>
        {type === 'expense' && (
          <>
            <label className="field">
              <span>{t('title')}</span>
              <input name="title" dir="auto" required maxLength={160} />
            </label>
            <label className="field">
              <span>{t('category')}</span>
              <select name="category">
                {vetExpenseCategories.map((id) => (
                  <option key={id} value={id}>
                    {t(id)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('method')}</span>
              <select name="method">
                {vetFinancialMethods.map((id) => (
                  <option key={id} value={id}>
                    {t(id)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className="field">
          <span>
            {t(
              type === 'expense'
                ? 'amountIqd'
                : type === 'openShift'
                  ? 'openingIqd'
                  : 'actualCashIqd',
            )}
          </span>
          <input
            name="amount"
            type="number"
            min={type === 'expense' ? 1 : 0}
            required
            max={1000000000}
          />
        </label>
        {(type === 'expense' || type === 'correctShift') && (
          <label className="field">
            <span>{t(type === 'expense' ? 'notes' : 'reason')}</span>
            <input
              name="notes"
              dir="auto"
              required={type === 'correctShift'}
              minLength={type === 'correctShift' ? 3 : undefined}
              maxLength={500}
            />
          </label>
        )}
        {!!writer.error && <p role="alert">{vetError(writer.error, locale)}</p>}
        <button className="ui-button primary" disabled={writer.busy}>
          {t('save')}
        </button>
      </form>
    </WorkbenchDialog>
  );
}
