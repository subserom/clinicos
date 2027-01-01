import { useRef, useState, type FormEvent } from 'react';
import { CalendarCheck, CalendarClock, Clock, Syringe } from 'lucide-react';
import {
  vetPreventiveKinds,
  vetPreventionStates,
  type VetPreventionEvent,
} from '../../../../packages/contracts/src/vet-prevention';
import { species } from '../../../../packages/contracts/src/vet-animals';
import { vetStockText } from '../../../../packages/localization/src/vet-stock';
import { vetPreventionLabel } from '../../../../packages/localization/src/vet-prevention';
import { animalText } from '../../../../packages/localization/src/vet-animals';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import { BookingQr } from '../clinic/booking-ticket';
import { queueText, type VetLocale } from './booking-form';
import { vetError } from './clinic-fields';
import {
  dateLabel,
  RecordError,
  request,
  titleOf,
  useData,
  type Animal,
  type Rows,
} from './records/shared';

type Totals = { due: number; soon: number; overdue: number; given: number };
type Page = { rows: VetPreventionEvent[]; pages: number; totals: Totals };
type Certificate = {
  id: string;
  serial: string;
  revision: number;
  verificationToken: string;
  issuedAt: string;
  revokedAt: string | null;
  snapshot: { clinic: string; record: VetPreventionEvent };
};
type Program = {
  id: string;
  definition: {
    name: string;
    species: string;
    source: string;
    reviewedOn: string;
    approved: boolean;
  };
};
type Modal =
  | { type: 'record'; row?: VetPreventionEvent }
  | { type: 'cancel' | 'postpone' | 'certificate'; row: VetPreventionEvent }
  | { type: 'program' };
type Key = Parameters<typeof vetPreventionLabel>[1];
const sourceOptions = ['scheduled', 'administered', 'external'] as const;

export default function VetPrevention({
  base,
  locale,
  animalId,
  visitId,
  canWrite,
  canManage,
  timezone,
}: {
  base: string;
  locale: VetLocale;
  animalId?: string;
  visitId?: string;
  canWrite: boolean;
  canManage: boolean;
  timezone: string;
}) {
  const t = (id: Key) => vetPreventionLabel(locale, id);
  const [kind, setKind] = useState('');
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [modal, setModal] = useState<Modal>();
  const [programs, setPrograms] = useState(false);
  const params = new URLSearchParams({ page: String(page) });
  if (animalId) params.set('animalId', animalId);
  if (state) params.set('state', state);
  if (kind) params.set('kind', kind);
  const result = useData<Page>(!programs ? base + '/prevention?' + params : '', revision);
  const programList = useData<Program[]>(programs ? base + '/prevention-programs' : '', revision);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const primaryActions = () => {
    refresh((n) => n + 1);
    setModal(undefined);
  };
  return (
    <div className="ui-form">
      <div className="actions">
        <button
          className="ui-button secondary"
          aria-pressed={!programs}
          onClick={() => setPrograms(false)}
        >
          {t('log')}
        </button>
        <button
          className="ui-button secondary"
          aria-pressed={programs}
          onClick={() => setPrograms(true)}
        >
          {t('programs')}
        </button>
        {programs
          ? canManage && (
              <button className="ui-button primary" onClick={() => setModal({ type: 'program' })}>
                {t('addProgram')}
              </button>
            )
          : canWrite && (
              <button className="ui-button primary" onClick={() => setModal({ type: 'record' })}>
                {t('record')}
              </button>
            )}
      </div>
      {programs ? (
        <section className="ui-card">
          {!!programList?.error && <p role="alert">{vetError(programList.error, locale)}</p>}
          {programList?.data?.length === 0 && <p>{t('noRecords')}</p>}
          {programList?.data?.map(({ id, definition }) => (
            <article className="vet-program" key={id}>
              <h2>{definition.name}</h2>
              <p>
                {animalText(locale, definition.species)} ·{' '}
                {t(definition.approved ? 'approved' : 'reviewRequired')}
              </p>
              <p>
                {definition.source} · {dateLabel(definition.reviewedOn, locale)}
              </p>
            </article>
          ))}
        </section>
      ) : (
        <>
          <div className="reception-stats">
            {(
              [
                ['due', CalendarCheck, 'orange'],
                ['soon', CalendarClock, 'gold'],
                ['overdue', Clock, 'red'],
                ['given', Syringe, 'green'],
              ] as const
            ).map(([id, Icon, tone]) => (
              <section className="clinic-card ui-card" data-tone={tone} key={id}>
                <Icon size={22} aria-hidden="true" />
                <div>
                  <span>{t(id)}</span>
                  <strong>{result?.data?.totals[id] ?? '—'}</strong>
                </div>
              </section>
            ))}
          </div>
          <section className="ui-card ui-form">
            <div className="vet-fields">
              <label className="field">
                <span>{t('kind')}</span>
                <select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{t('allKinds')}</option>
                  {vetPreventiveKinds.map((id) => (
                    <option key={id} value={id}>
                      {t(id)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{queueText(locale, 'status')}</span>
                <select
                  value={state}
                  onChange={(e) => {
                    setState(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{t('allStates')}</option>
                  {vetPreventionStates.map((id) => (
                    <option key={id} value={id}>
                      {t(id)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <small>{t('reminders')}</small>
            {!!result?.error && <p role="alert">{vetError(result.error, locale)}</p>}
            {result?.data?.rows.length === 0 && <p>{t('noRecords')}</p>}
            {!!result?.data?.rows.length && (
              <div className="table-wrap" tabIndex={0} role="region" aria-label={t('log')}>
                <table>
                  <thead>
                    <tr>
                      <th>{queueText(locale, 'animal')}</th>
                      <th>{t('kind')}</th>
                      <th>{t('product')}</th>
                      <th>{t('day')}</th>
                      <th>{queueText(locale, 'status')}</th>
                      <th>{t('action')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.rows.map((row) => (
                      <tr key={row.id}>
                        <td>
                          {row.animal.animalName || row.animal.animalNumber}
                          <small>{row.owner.fullName}</small>
                        </td>
                        <td>{t(row.kind)}</td>
                        <td>{row.product}</td>
                        <td>
                          {dateLabel(row.day, locale)}
                          {row.nextDay && (
                            <small>
                              {t('nextDay')} · {dateLabel(row.nextDay, locale)}
                            </small>
                          )}
                        </td>
                        <td>{t(row.state)}</td>
                        <td>
                          {canWrite &&
                            ['scheduled', 'due', 'overdue', 'postponed'].includes(row.state) && (
                              <div className="actions">
                                <button
                                  className="text-button"
                                  onClick={() => setModal({ type: 'record', row })}
                                >
                                  {t('give')}
                                </button>
                                <button
                                  className="text-button"
                                  onClick={() => setModal({ type: 'postpone', row })}
                                >
                                  {t('reschedule')}
                                </button>
                                <button
                                  className="text-button"
                                  onClick={() => setModal({ type: 'cancel', row })}
                                >
                                  {t('cancel')}
                                </button>
                              </div>
                            )}
                          {canWrite && row.kind === 'vaccine' && row.source === 'administered' && (
                            <button
                              className="text-button"
                              onClick={() => setModal({ type: 'certificate', row })}
                            >
                              {t('certificate')}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {result?.data && (page > 1 || result.data.pages > 1) && (
              <div className="actions">
                <button
                  className="ui-button secondary"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  {queueText(locale, 'previous')}
                </button>
                <span>
                  {page} / {result.data.pages}
                </span>
                <button
                  className="ui-button secondary"
                  disabled={page >= result.data.pages}
                  onClick={() => setPage(page + 1)}
                >
                  {queueText(locale, 'next')}
                </button>
              </div>
            )}
          </section>
        </>
      )}
      {modal?.type === 'certificate' && (
        <CertificateDialog
          base={base}
          locale={locale}
          row={modal.row}
          close={() => setModal(undefined)}
        />
      )}
      {modal && modal.type !== 'certificate' && (
        <PreventionDialog
          key={modal.type}
          modal={modal}
          base={base}
          locale={locale}
          animalId={animalId}
          visitId={visitId}
          today={today}
          close={() => setModal(undefined)}
          complete={primaryActions}
        />
      )}
    </div>
  );
}

function PreventionDialog({
  modal,
  base,
  locale,
  animalId,
  visitId,
  today,
  close,
  complete,
}: {
  modal: Exclude<Modal, { type: 'certificate' }>;
  base: string;
  locale: VetLocale;
  animalId?: string;
  visitId?: string;
  today: string;
  close: () => void;
  complete: () => void;
}) {
  const t = (id: Key) => vetPreventionLabel(locale, id);
  const isRecord = modal.type === 'record',
    isProgram = modal.type === 'program';
  const existing = modal.type === 'record' ? modal.row : undefined;
  const [source, setSource] = useState<(typeof sourceOptions)[number]>(
    existing ? 'administered' : 'scheduled',
  );
  const [selected, setSelected] = useState<Animal>();
  const [stockId, setStockId] = useState('');
  const stock = useData<{ id: string; name: string; unit: string }[]>(isRecord && source === 'administered' ? base + '/stock/options' : '');
  const selectedStock = source === 'administered' ? stock?.data?.find((item) => item.id === stockId) : undefined;
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const pending = useRef<{ key: string; fingerprint: string }>(null);
  const search = useData<Rows<Animal>>(
    isRecord && !existing && !animalId && query.trim().length >= 2
      ? base + '/records/animals?' + new URLSearchParams({ q: query, status: 'active' })
      : '',
    0,
    230,
  );
  const animal = useData<Animal>(
    animalId && !existing && isRecord ? base + '/records/animals/' + animalId : '',
  );
  const recordAnimal = existing?.animalId ?? animalId ?? selected?.id;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (isRecord && !recordAnimal)) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    let data: Record<string, unknown>;
    let path: string;
    let method = 'POST';
    if (modal.type === 'record') {
      path = base + '/prevention';
      for (const optional of ['nextDay', 'expiresOn', 'amount', 'doseNumber']) {
        if (!fields[optional]) delete fields[optional];
      }
      data = {
        ...fields,
        source,
        animalId: recordAnimal,
        visitId,
        supersedesId: existing?.id,
        ...(selectedStock ? { stockItemId: selectedStock.id, product: selectedStock.name, unit: selectedStock.unit } : {}),
        ...(fields.doseNumber ? { doseNumber: Number(fields.doseNumber) } : {}),
      };
    } else if (modal.type === 'program') {
      path = base + '/prevention-programs';
      data = { ...fields, approved: fields.approved === 'on' };
    } else {
      path = base + '/prevention/' + modal.row.id;
      method = 'PATCH';
      data = { ...fields, action: modal.type, version: modal.row.version };
    }
    const fingerprint = JSON.stringify(data);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { key: crypto.randomUUID(), fingerprint };
    setError(undefined);
    setBusy(true);
    try {
      await request(path, method, { ...data, requestKey: pending.current.key });
      complete();
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }

  const field = (
    name: Key,
    options: {
      type?: string;
      required?: boolean;
      value?: string;
      min?: string;
      max?: string;
      inputMode?: 'decimal';
    } = {},
  ) => (
    <label key={name} className="field">
      <span>{t(name)}</span>
      <input
        name={name}
        type={options.type ?? 'text'}
        required={options.required}
        defaultValue={options.value}
        min={options.min}
        max={options.max}
        dir="auto"
        inputMode={options.inputMode}
      />
    </label>
  );

  return (
    <WorkbenchDialog
      title={t(
        isRecord
          ? 'record'
          : isProgram
            ? 'addProgram'
            : modal.type === 'cancel'
              ? 'cancel'
              : 'reschedule',
      )}
      language={locale}
      busy={busy}
      close={close}
    >
      <form className="ui-form" onSubmit={save}>
        <fieldset className="ui-form" disabled={busy}>
          {modal.type === 'record' && (
            <>
              {existing ? (
                <p>{existing.animal.animalName || existing.animal.animalNumber}</p>
              ) : animalId ? (
                animal?.data && <p>{titleOf(animal.data)}</p>
              ) : (
                <>
                  <label className="field">
                    <span>{t('search')}</span>
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      maxLength={120}
                    />
                  </label>
                  {!!search?.error && <p role="alert">{vetError(search.error, locale)}</p>}
                  <div className="vet-booking-matches">
                    {search?.data?.rows.map((match) => (
                      <button
                        type="button"
                        key={match.id}
                        className="text-button"
                        aria-pressed={selected?.id === match.id}
                        onClick={() => setSelected(match)}
                      >
                        {titleOf(match)} · {match.owner.fullName} · {match.animalNumber}
                      </button>
                    ))}
                  </div>
                  {selected && <strong>{titleOf(selected)}</strong>}
                </>
              )}
              <div className="vet-fields">
                <label className="field">
                  <span>{t('source')}</span>
                  <select
                    value={source}
                    disabled={!!existing}
                    onChange={(e) =>
                      setSource(
                        sourceOptions.find((option) => option === e.target.value) ?? 'scheduled',
                      )
                    }
                  >
                    {sourceOptions.map((id) => (
                      <option key={id} value={id}>
                        {t(id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{t('kind')}</span>
                  <select name="kind" defaultValue={existing?.kind ?? 'vaccine'}>
                    {vetPreventiveKinds.map((id) => (
                      <option key={id} value={id}>
                        {t(id)}
                      </option>
                    ))}
                  </select>
                </label>
                {source === 'administered' && !!stock?.data?.length && (
                  <label className="field"><span>{vetStockText(locale, 'clinicStock')}</span>
                    <select value={stockId} onChange={(e) => setStockId(e.target.value)}>
                      <option value="">{vetStockText(locale, 'noClinicStock')}</option>
                      {stock.data.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.unit}</option>)}
                    </select>
                  </label>
                )}
                {!selectedStock && field('product', { required: true, value: existing?.product })}
                {field('day', {
                  type: 'date',
                  required: true,
                  value: today,
                  ...(source === 'scheduled' ? { min: today } : { max: today }),
                })}
                {field('targets', { value: existing?.targets })}
                {source !== 'scheduled' && (
                  <>
                    {field('manufacturer')}
                    {field('lot', { required: !!selectedStock })}
                    {field('expiresOn', { type: 'date' })}
                    {field('amount', { required: source === 'administered', inputMode: 'decimal' })}
                    {!selectedStock && field('unit', { required: source === 'administered' })}
                    {field('route', { required: source === 'administered' })}
                    {field('site')}
                    {field('doseNumber', { type: 'number', min: '1', max: '100' })}
                    {field('nextDay', { type: 'date' })}
                    {field('adverseEffects')}
                  </>
                )}
                {field('notes')}
              </div>
            </>
          )}
          {modal.type === 'program' && (
            <div className="vet-fields">
              <label className="field">
                <span>{t('programName')}</span>
                <input name="name" required />
              </label>
              <label className="field">
                <span>{t('species')}</span>
                <select name="species">
                  {species.map((id) => (
                    <option key={id} value={id}>
                      {animalText(locale, id)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('kind')}</span>
                <select name="kind">
                  {vetPreventiveKinds.map((id) => (
                    <option key={id} value={id}>
                      {t(id)}
                    </option>
                  ))}
                </select>
              </label>
              {field('product')}
              {field('ageAndHistory')}
              {field('risksAndRegion')}
              <label className="field">
                <span>{t('reference')}</span>
                <input name="source" required />
              </label>
              {field('productInstructions')}
              {field('iraqiAuthority')}
              {field('reviewedOn', { type: 'date', required: true, value: today, max: today })}
              <label className="vet-template-checkbox">
                <input name="approved" type="checkbox" />
                {t('approved')}
              </label>
            </div>
          )}
          {(modal.type === 'cancel' || modal.type === 'postpone') && (
            <>
              <p>
                {modal.row.product} · {dateLabel(modal.row.day, locale)}
              </p>
              {field('reason', { required: true })}
              {modal.type === 'postpone' &&
                field('day', { type: 'date', required: true, min: today })}
            </>
          )}
          {!!error && <p role="alert">{vetError(error, locale)}</p>}
          <button className="ui-button primary" disabled={isRecord && !recordAnimal}>
            {t('save')}
          </button>
        </fieldset>
      </form>
    </WorkbenchDialog>
  );
}

function CertificateDialog({
  base,
  locale,
  row,
  close,
}: {
  base: string;
  locale: VetLocale;
  row: VetPreventionEvent;
  close: () => void;
}) {
  const t = (id: Key) => vetPreventionLabel(locale, id);
  const [language, setLanguage] = useState(locale);
  const [data, setData] = useState<Certificate>();
  const [action, setAction] = useState<'revoke' | 'reissue'>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const pending = useRef<{ key: string; reason: string }>(null);
  async function issue(correction = '') {
    if (busy) return;
    if (pending.current?.reason !== correction)
      pending.current = { key: crypto.randomUUID(), reason: correction };
    setBusy(true);
    setError(undefined);
    try {
      setData(
        await request(base + '/prevention/' + row.id + '/certificates', 'POST', {
          requestKey: pending.current.key,
          reason: correction,
        }),
      );
      pending.current = null;
      setAction(undefined);
      setReason('');
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }
  async function revise(event: FormEvent) {
    event.preventDefault();
    if (!data) return;
    if (action === 'reissue') return issue(reason);
    setBusy(true);
    setError(undefined);
    try {
      await request(base + '/prevention/certificates/' + data.id, 'PATCH', { reason });
      setData({ ...data, revokedAt: new Date().toISOString() });
      setAction(undefined);
      setReason('');
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }
  const label = (id: Key) => vetPreventionLabel(language, id);
  const documentEvent = data?.snapshot.record;
  const verify = data ? '/vet/certificates/' + data.verificationToken : '';
  return (
    <WorkbenchDialog title={t('certificate')} language={locale} close={close} busy={busy}>
      {!!error && <p role="alert">{vetError(error, locale)}</p>}
      {!data && (
        <button className="ui-button primary" disabled={busy} onClick={() => issue()}>
          {t('certificate')}
        </button>
      )}
      {data && documentEvent && (
        <>
          <div className="actions no-print">
            <button className="ui-button secondary" onClick={() => setLanguage('ar')}>
              العربية
            </button>
            <button className="ui-button secondary" onClick={() => setLanguage('en')}>
              English
            </button>
          </div>
          <article
            className="workbench-print-body vet-certificate"
            lang={language}
            dir={language === 'ar' ? 'rtl' : 'ltr'}
          >
            <h2>{label('certificate')}</h2>
            <h3>{data.snapshot.clinic}</h3>
            <p>
              {label('serial')} · <bdi>{data.serial}</bdi>
            </p>
            <p>
              {label('revision')} · {data.revision} · {dateLabel(data.issuedAt, language)}
            </p>
            <p>{label(data.revokedAt ? 'invalid' : 'valid')}</p>
            <p>
              {documentEvent.animal.animalName || documentEvent.animal.animalNumber} ·{' '}
              {documentEvent.animal.animalNumber}
            </p>
            <p>{documentEvent.owner.fullName}</p>
            <p>
              {label('issuer')} · {documentEvent.doctor.name}
            </p>
            <dl>
              {(
                [
                  'product',
                  'targets',
                  'manufacturer',
                  'lot',
                  'expiresOn',
                  'day',
                  'amount',
                  'unit',
                  'route',
                  'site',
                  'doseNumber',
                  'nextDay',
                ] as const
              )
                .filter((id) => documentEvent[id] !== undefined && documentEvent[id] !== '')
                .map((id) => (
                  <div key={id}>
                    <dt>{label(id)}</dt>
                    <dd>
                      {['day', 'nextDay', 'expiresOn'].includes(id)
                        ? dateLabel(String(documentEvent[id]), language)
                        : String(documentEvent[id])}
                    </dd>
                  </div>
                ))}
            </dl>
            <a href={verify} className="booking-ticket-qr" aria-label={label('verify')}>
              <BookingQr
                value={new URL(verify, window.location.origin).href}
                label={label('verify')}
              />
            </a>
          </article>
          <div className="actions no-print">
            <button
              className="ui-button primary"
              disabled={!!data.revokedAt}
              onClick={() => void document.fonts.ready.then(() => window.print())}
            >
              {t('print')}
            </button>
            {!data.revokedAt && (
              <button className="ui-button secondary" onClick={() => setAction('revoke')}>
                {t('revoke')}
              </button>
            )}
            <button className="ui-button secondary" onClick={() => setAction('reissue')}>
              {t('reissue')}
            </button>
          </div>
          {action && (
            <form className="ui-form no-print" onSubmit={revise}>
              <label className="field">
                <span>{t('reason')}</span>
                <input
                  required
                  minLength={3}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button className="ui-button primary" disabled={busy}>
                {t('save')}
              </button>
            </form>
          )}
        </>
      )}
    </WorkbenchDialog>
  );
}

export function VetPreventionSummary({
  base,
  href,
  animalId,
  locale,
}: {
  base: string;
  href: string;
  animalId: string;
  locale: VetLocale;
}) {
  const root = base + '/prevention?' + new URLSearchParams({ animalId, kind: 'vaccine' });
  const administered = useData<Page>(root + '&state=administered');
  const scheduled = useData<Page>(root + '&upcoming=1');
  const last = administered?.data?.rows[0];
  const next = scheduled?.data?.rows[0];
  const t = (id: Key) => vetPreventionLabel(locale, id);
  return (
    <section className="vet-prevention-summary">
      {last && (
        <p>
          {t('administered')} · {last.product} · {dateLabel(last.day, locale)}
        </p>
      )}
      {next && (
        <p>
          {t('nextDay')} · {next.product} · {dateLabel(next.day, locale)}
        </p>
      )}
      <a className="ui-button secondary" href={href} target="_blank" rel="noopener noreferrer">
        {t('log')}
      </a>
    </section>
  );
}
