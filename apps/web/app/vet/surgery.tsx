import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { vetCageStates, vetSurgeryStates } from '../../../../packages/contracts/src/vet-surgery';
import { vetSurgeryText } from '../../../../packages/localization/src/vet-surgery';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import type { VetLocale } from './booking-form';
import { queueText } from './booking-form';
import { vetError } from './clinic-fields';
import { RecordError, request, titleOf, useData, type Animal, type Rows } from './records/shared';

type SurgeryState = (typeof vetSurgeryStates)[number];
type Tab = 'surgeries' | 'admissions' | 'cages';
type Cage = {
  id: string;
  number: string;
  kind: string;
  size: string;
  location: string;
  suitableFor: string;
  priceIqd: number;
  state: string;
  occupancy: string | null;
  version: number;
};
type Entry = {
  id: string;
  animalId: string;
  animal: { animalName: string; animalNumber: string };
  owner: { fullName: string };
  status: string;
  version: number;
  operation?: string;
  room?: string;
  startsAt: string;
  endsAt?: string;
  expectedEnd?: string;
  cage?: Pick<Cage, 'number'>;
  estimatedIqd?: number;
  finalIqd?: number | null;
  events: Event[];
};
type Event = {
  id: string;
  action: string;
  version: number;
  data: Record<string, string | number>;
  createdAt: string;
};
type FieldSpec = string | readonly [id: string, format: string, required?: boolean];
type Modal =
  | { kind: 'newSurgery' | 'newAdmission' | 'newCage' }
  | { kind: 'cage'; cage: Cage }
  | { kind: 'entry'; tab: Exclude<Tab, 'cages'>; id: string };
const surgeryNext: Record<string, SurgeryState[]> = {
  proposed: ['scheduled', 'cancelled'],
  scheduled: ['preparation', 'postponed', 'cancelled'],
  preparation: ['ready', 'postponed', 'cancelled'],
  ready: ['operating', 'postponed', 'cancelled'],
  operating: ['recovery'],
  recovery: ['completed'],
  postponed: ['scheduled', 'cancelled'],
};
const stages: Record<string, string[]> = {
  proposed: ['consent'],
  scheduled: ['consent', 'assessment'],
  preparation: ['consent', 'assessment'],
  postponed: ['consent'],
  ready: ['consent', 'assessment', 'anesthesia'],
  operating: ['anesthesia', 'observation', 'report'],
  recovery: ['anesthesia', 'observation', 'report', 'recovery'],
};
const commands: Record<string, FieldSpec[]> = {
  consent: [
    ['signer', 'text', true],
    ['signedAt', 'datetime-local', true],
    ['risks', 'textarea', true],
    ['alternatives', 'textarea', true],
    ['estimatedIqd', 'number', true],
    'notes',
  ],
  assessment: [
    ['history', 'textarea', true],
    'weight',
    ['findings', 'textarea', true],
    ['risks', 'textarea', true],
    'medications',
    'reactions',
    ['lastFoodAt', 'datetime-local'],
    ['lastWaterAt', 'datetime-local'],
    'exams',
    ['decision', 'textarea', true],
  ],
  anesthesia: [
    ['kind', 'text', true],
    ['practitioner', 'text', true],
    ['startsAt', 'datetime-local', true],
    ['endsAt', 'datetime-local'],
    ['plan', 'textarea', true],
    ['medications', 'textarea'],
    'fluids',
  ],
  observation: [
    ['observedAt', 'datetime-local', true],
    ['pulse', 'number'],
    ['respiration', 'number'],
    ['oxygen', 'number'],
    'pressure',
    ['temperature', 'number'],
    ['etco2', 'number'],
    'actions',
    'notes',
  ],
  report: [
    ['start', 'datetime-local', true],
    ['end', 'datetime-local', true],
    ['preDiagnosis', 'text', true],
    ['finalDiagnosis', 'text', true],
    ['findings', 'textarea', true],
    'materials',
    'implants',
    'sutures',
    'samples',
    'complications',
    ['report', 'textarea', true],
  ],
  recovery: [
    ['consciousness', 'text', true],
    'pain',
    'wound',
    'complications',
    'treatment',
    ['instructions', 'textarea', true],
    'followUp',
    ['disposition', 'discharge|admission|referral', true],
  ],
  task: [
    ['title', 'text', true],
    ['dueAt', 'datetime-local', true],
    ['category', 'medication|care|measurement|feeding', true],
    'notes',
  ],
  done: [['doneAt', 'datetime-local', true], 'notes'],
  round: [
    ['observedAt', 'datetime-local', true],
    'water',
    'food',
    'fluids',
    'elimination',
    'activity',
    'wound',
    'measurements',
    'notes',
  ],
  discharge: [['report', 'textarea', true], 'followUp'],
  cancel: [['reason', 'textarea', true]],
  admit: [],
};
const submissionFields = (form: HTMLFormElement) => {
  const data: Record<string, string | number | boolean> = {};
  for (const field of Array.from(form.elements)) {
    if (
      !(
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement ||
        field instanceof HTMLSelectElement
      ) ||
      !field.name ||
      field.disabled
    )
      continue;
    const value = field.value.trim();
    if (!value && field.name === 'signatureAttachment') continue;
    if (field instanceof HTMLInputElement && field.type === 'date' && !value) continue;
    if (field instanceof HTMLInputElement && field.type === 'checkbox') {
      data[field.name] = field.checked;
      continue;
    }
    if (field instanceof HTMLInputElement && field.type === 'number') {
      if (value !== '') data[field.name] = Number(value);
    } else if (field instanceof HTMLInputElement && field.type === 'datetime-local') {
      if (value !== '') data[field.name] = new Date(value).toISOString();
    } else data[field.name] = value;
  }
  return data;
};

export default function VetSurgery({
  base,
  locale,
  animalId,
  visitId,
  canWrite,
  canManage,
}: {
  base: string;
  locale: VetLocale;
  animalId?: string;
  visitId?: string;
  canWrite: boolean;
  canManage: boolean;
}) {
  const t = (id: string) => vetSurgeryText(locale, id);
  const [tab, setTab] = useState<Tab>('surgeries'),
    [revision, refresh] = useState(0),
    [page, setPage] = useState(1);
  const [status, setStatus] = useState(''),
    [modal, setModal] = useState<Modal>();
  const query = new URLSearchParams({ page: String(page) });
  if (tab === 'surgeries' && status) query.set('status', status);
  if (tab === 'surgeries' && animalId) query.set('animalId', animalId);
  const logs = useData<{ rows: Entry[]; more: boolean }>(
    tab !== 'cages' ? base + '/' + tab + '?' + query : '',
    revision,
  );
  const cages = useData<Cage[]>(
    tab !== 'surgeries' || modal?.kind === 'newAdmission' ? base + '/cages' : '',
    revision,
  );
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(iso),
    );
  const complete = () => {
    refresh((n) => n + 1);
    setModal(undefined);
  };
  return (
    <div className="ui-form">
      <div className="actions">
        {(['surgeries', 'admissions', 'cages'] as const).map((id) => (
          <button
            className="ui-button secondary"
            type="button"
            key={id}
            aria-pressed={id === tab}
            onClick={() => {
              setTab(id);
              setPage(1);
            }}
          >
            {t(id)}
          </button>
        ))}
        {(tab === 'cages' ? canManage : canWrite) && (
          <button
            className="ui-button primary"
            type="button"
            onClick={() =>
              setModal({
                kind:
                  tab === 'surgeries'
                    ? 'newSurgery'
                    : tab === 'admissions'
                      ? 'newAdmission'
                      : 'newCage',
              })
            }
          >
            {t(
              tab === 'surgeries'
                ? 'newSurgery'
                : tab === 'admissions'
                  ? 'newAdmission'
                  : 'newCage',
            )}
          </button>
        )}
      </div>
      {tab === 'surgeries' && (
        <label className="field">
          <span>{t('status')}</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('all')}</option>
            {vetSurgeryStates.map((id) => (
              <option key={id} value={id}>
                {t(id)}
              </option>
            ))}
          </select>
        </label>
      )}
      <section className="ui-card">
        {!!(logs?.error || cages?.error) && (
          <p role="alert">{vetError(logs?.error || cages?.error, locale)}</p>
        )}
        {tab === 'cages' ? (
          <>
            {cages?.data?.length === 0 && <p>{t('empty')}</p>}
            {cages?.data?.map((cage) => (
              <article key={cage.id} className="ui-card vet-diagnostic-card">
                <strong>
                  {cage.number} · {cage.kind}
                </strong>
                <p>
                  {cage.size} · {cage.location} · {t(cage.occupancy || cage.state)}
                </p>
                <p>
                  {cage.suitableFor} · {cage.priceIqd} د.ع
                </p>
                {canManage && (
                  <button
                    className="ui-button secondary"
                    onClick={() => setModal({ kind: 'cage', cage })}
                  >
                    {t('transition')}
                  </button>
                )}
              </article>
            ))}
          </>
        ) : (
          <>
            {logs?.data?.rows.length === 0 && <p>{t('empty')}</p>}
            {!!logs?.data?.rows.length && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {[
                        'animal',
                        'owner',
                        tab === 'surgeries' ? 'operation' : 'cageId',
                        'startsAt',
                        'status',
                        'actions',
                      ].map((id) => (
                        <th key={id}>{t(id)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {logs.data.rows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.animal.animalName || row.animal.animalNumber}</td>
                        <td>{row.owner.fullName}</td>
                        <td>
                          {row.operation ?? row.cage?.number}
                          {row.room && <small>{row.room}</small>}
                        </td>
                        <td>{date(row.startsAt)}</td>
                        <td>{t(row.status)}</td>
                        <td>
                          <button
                            className="text-button"
                            onClick={() => setModal({ kind: 'entry', tab, id: row.id })}
                          >
                            {t('review')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {logs?.data && (page > 1 || logs.data.more) && (
              <div className="actions">
                <button
                  className="ui-button secondary"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  {queueText(locale, 'previous')}
                </button>
                <button
                  className="ui-button secondary"
                  disabled={!logs.data.more}
                  onClick={() => setPage(page + 1)}
                >
                  {queueText(locale, 'next')}
                </button>
              </div>
            )}
          </>
        )}
      </section>
      {modal?.kind === 'entry' && (
        <EntryDialog
          base={base}
          locale={locale}
          canWrite={canWrite}
          tab={modal.tab}
          id={modal.id}
          close={complete}
        />
      )}
      {modal && modal.kind !== 'entry' && (
        <NewRecord
          base={base}
          locale={locale}
          animalId={animalId}
          visitId={visitId}
          modal={modal}
          cages={cages?.data || []}
          close={() => setModal(undefined)}
          complete={complete}
        />
      )}
    </div>
  );
}

export function ClinicEventFields({
  list,
  locale,
  label,
}: {
  list: FieldSpec[];
  locale: VetLocale;
  label?: (id: string) => string;
}) {
  const t = label ?? ((id: string) => vetSurgeryText(locale, id));
  return (
    <div className="vet-fields">
      {list.map((item) => {
        const [id, format, required] = typeof item === 'string' ? [item, 'text', false] : item;
        return (
          <label className="field" key={id}>
            <span>{t(id)}</span>
            {format.includes('|') || format.startsWith('select:') ? (
              <select name={id}>
                {format
                  .replace(/^select:/, '')
                  .split('|')
                  .map((value) => (
                    <option key={value} value={value}>
                      {t(value)}
                    </option>
                  ))}
              </select>
            ) : format === 'textarea' ? (
              <textarea dir="auto" name={id} required={required} rows={1} maxLength={2000} />
            ) : (
              <input
                name={id}
                type={format}
                dir="auto"
                required={required}
                min={format === 'number' ? 0 : undefined}
                step={format === 'number' ? 'any' : undefined}
                maxLength={500}
              />
            )}
          </label>
        );
      })}
    </div>
  );
}

export function ClinicEventForm({
  path,
  method,
  locale,
  data,
  complete,
  children,
  needsKey = true,
}: {
  path: string;
  method: string;
  locale: VetLocale;
  data: Record<string, unknown> | null;
  complete: () => void;
  children: ReactNode;
  needsKey?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const pending = useRef<{ fingerprint: string; key: string }>(null);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || busy) return;
    const payload = { ...data, ...submissionFields(event.currentTarget) };
    const fingerprint = JSON.stringify(payload);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setError(undefined);
    try {
      await request(path, method, {
        ...payload,
        ...(needsKey ? { requestKey: pending.current.key } : {}),
      });
      complete();
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="ui-form" onSubmit={save}>
      <fieldset className="ui-form" disabled={busy}>
        {children}
        {!!error && <p role="alert">{vetError(error, locale)}</p>}
        <button className="ui-button primary" disabled={!data}>
          {vetSurgeryText(locale, 'save')}
        </button>
      </fieldset>
    </form>
  );
}

function NewRecord({
  base,
  locale,
  modal,
  cages,
  animalId,
  visitId,
  close,
  complete,
}: {
  base: string;
  locale: VetLocale;
  modal: Exclude<Modal, { kind: 'entry' }>;
  cages: Cage[];
  animalId?: string;
  visitId?: string;
  close: () => void;
  complete: () => void;
}) {
  const t = (id: string) => vetSurgeryText(locale, id);
  const [selected, setSelected] = useState<Animal>(),
    [search, setSearch] = useState('');
  const picker = modal.kind === 'newAdmission' || modal.kind === 'newSurgery';
  const animals = useData<Rows<Animal>>(
    picker && !animalId && search.trim().length >= 2
      ? base + '/records/animals?' + new URLSearchParams({ q: search, status: 'active' })
      : '',
    0,
    200,
  );
  const path =
    base +
    (modal.kind === 'newSurgery'
      ? '/surgeries'
      : modal.kind === 'newAdmission'
        ? '/admissions'
        : modal.kind === 'cage'
          ? '/cages/' + modal.cage.id
          : '/cages');
  const data = picker
    ? animalId || selected
      ? {
          animalId: animalId || selected?.id,
          ...(modal.kind === 'newSurgery' && visitId ? { visitId } : {}),
        }
      : null
    : modal.kind === 'cage'
      ? { version: modal.cage.version }
      : {};
  return (
    <WorkbenchDialog
      title={t(modal.kind === 'cage' ? 'transition' : modal.kind)}
      language={locale}
      close={close}
    >
      <ClinicEventForm
        path={path}
        method={modal.kind === 'cage' ? 'PATCH' : 'POST'}
        locale={locale}
        data={data}
        needsKey={picker}
        complete={complete}
      >
        {picker && !animalId && (
          <>
            <label className="field">
              <span>{t('search')}</span>
              <input
                type="search"
                value={search}
                maxLength={120}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <div className="vet-booking-matches">
              {animals?.data?.rows.map((row) => (
                <button
                  type="button"
                  className="text-button"
                  key={row.id}
                  onClick={() => setSelected(row)}
                  aria-pressed={selected?.id === row.id}
                >
                  {titleOf(row)} · {row.owner.fullName}
                </button>
              ))}
            </div>
            {selected && <strong>{titleOf(selected)}</strong>}
          </>
        )}
        {modal.kind === 'newSurgery' && (
          <ClinicEventFields
            locale={locale}
            list={[
              ['operation', 'text', true],
              ['room', 'text', true],
              ['startsAt', 'datetime-local', true],
              ['minutes', 'number', true],
              ['priority', 'routine|urgent|emergency'],
              ['estimatedIqd', 'number', true],
              'site',
              'side',
              'team',
              ['reason', 'textarea', true],
              'notes',
            ]}
          />
        )}
        {modal.kind === 'newAdmission' && (
          <>
            <label className="field">
              <span>{t('cageId')}</span>
              <select name="cageId" required>
                <option value="">—</option>
                {cages
                  .filter((row) => ['available', 'isolation'].includes(row.state))
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.number} · {row.kind} · {row.priceIqd}
                    </option>
                  ))}
              </select>
            </label>
            <ClinicEventFields
              locale={locale}
              list={[
                ['startsAt', 'datetime-local', true],
                ['expectedEnd', 'datetime-local', true],
                ['reason', 'textarea', true],
                'instructions',
              ]}
            />
          </>
        )}
        {modal.kind === 'newCage' && (
          <ClinicEventFields
            locale={locale}
            list={[
              ['number', 'text', true],
              ['kind', 'text', true],
              ['size', 'text', true],
              ['location', 'text', true],
              'suitableFor',
              ['priceIqd', 'number', true],
            ]}
          />
        )}
        {modal.kind === 'cage' && (
          <ClinicEventFields
            locale={locale}
            list={[
              ['state', vetCageStates.join('|'), true],
              ['reason', 'textarea', true],
            ]}
          />
        )}
      </ClinicEventForm>
    </WorkbenchDialog>
  );
}

function EntryDialog({
  base,
  tab,
  id,
  locale,
  canWrite,
  close,
}: {
  base: string;
  tab: 'surgeries' | 'admissions';
  id: string;
  locale: VetLocale;
  canWrite: boolean;
  close: () => void;
}) {
  const t = (key: string) => vetSurgeryText(locale, key);
  const [revision, refresh] = useState(0),
    [action, setAction] = useState(''),
    [task, setTask] = useState(''),
    [print, setPrint] = useState<Event>();
  const path = base + '/' + tab + '/' + id,
    result = useData<Entry>(path, revision),
    row = result?.data;
  const signature = useData<Rows<{ id: string; filename: string; mime: string }>>(
    row && action === 'consent' ? base + '/records/animals/' + row.animalId + '/attachments' : '',
  );
  const observed = row?.events?.filter((event) => event.action === 'observation') || [];
  const done = new Set(
    row?.events
      ?.filter((event) => event.action === 'done')
      .map((event) => String(event.data.taskId)),
  );
  const step = () => {
    refresh((n) => n + 1);
    setAction('');
    setTask('');
  };
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(iso),
    );
  return (
    <WorkbenchDialog
      title={t(tab === 'surgeries' ? 'surgeries' : 'admissions')}
      language={locale}
      close={close}
    >
      {!!result?.error && <p role="alert">{vetError(result.error, locale)}</p>}
      {row && (
        <>
          <header className="no-print">
            <h2>
              {row.operation || row.cage?.number} ·{' '}
              {row.animal.animalName || row.animal.animalNumber}
            </h2>
            <p>
              {row.owner.fullName} · {t(row.status)} · {date(row.startsAt)}
            </p>
            {row.finalIqd != null && (
              <p>
                {t('finalIqd')} · {row.finalIqd}
              </p>
            )}
          </header>
          {!print && canWrite && !action && (
            <div className="actions">
              {tab === 'surgeries' ? (
                <>
                  {!!surgeryNext[row.status]?.length && (
                    <button className="ui-button secondary" onClick={() => setAction('transition')}>
                      {t('transition')}
                    </button>
                  )}
                  {stages[row.status]?.map((id) => (
                    <button key={id} className="ui-button secondary" onClick={() => setAction(id)}>
                      {t(id)}
                    </button>
                  ))}
                </>
              ) : (
                (row.status === 'reserved'
                  ? ['admit', 'cancel']
                  : row.status === 'admitted'
                    ? ['task', 'round', 'discharge']
                    : []
                ).map((id) => (
                  <button key={id} className="ui-button secondary" onClick={() => setAction(id)}>
                    {t(id)}
                  </button>
                ))
              )}
            </div>
          )}
          {!print && action && (
            <ClinicEventForm
              key={action + task}
              path={path}
              method="PATCH"
              locale={locale}
              complete={step}
              data={{ action, version: row.version, ...(task ? { taskId: task } : {}) }}
            >
              <h3>{t(action)}</h3>
              {action === 'transition' ? (
                <ClinicEventFields
                  locale={locale}
                  list={[
                    ['status', 'select:' + surgeryNext[row.status].join('|'), true],
                    'reason',
                    ['startsAt', 'datetime-local'],
                    ['minutes', 'number'],
                  ]}
                />
              ) : (
                <ClinicEventFields locale={locale} list={commands[action] || []} />
              )}
              {action === 'consent' && !!signature?.data?.rows.length && (
                <label className="field">
                  <span>{t('signatureAttachment')}</span>
                  <select name="signatureAttachment">
                    <option value="">—</option>
                    {signature.data.rows.map((file) => (
                      <option key={file.id} value={file.id}>
                        {file.filename}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                className="ui-button secondary"
                onClick={() => {
                  setAction('');
                  setTask('');
                }}
              >
                {queueText(locale, 'back')}
              </button>
            </ClinicEventForm>
          )}
          {!print && (
            <>
              {!!observed.length && <Monitoring locale={locale} data={observed} />}
              <h3>{t('timeline')}</h3>
              {row.events?.map((event) => (
                <article className="ui-card vet-diagnostic-card" key={event.id}>
                  <strong>
                    {t(event.action)} · {date(event.createdAt)}
                  </strong>
                  {event.action === 'task' &&
                    !done.has(event.id) &&
                    Date.parse(String(event.data.dueAt)) < Date.now() && (
                      <small> · {t('overdue')}</small>
                    )}
                  <EventDetails locale={locale} data={event.data} />
                  {event.action === 'task' &&
                    !done.has(event.id) &&
                    canWrite &&
                    row.status === 'admitted' &&
                    !action && (
                      <button
                        className="text-button"
                        onClick={() => {
                          setTask(event.id);
                          setAction('done');
                        }}
                      >
                        {t('done')}
                      </button>
                    )}
                  {['consent', 'report', 'discharge', 'recovery'].includes(event.action) && (
                    <button className="text-button" onClick={() => setPrint(event)}>
                      {t('print')}
                    </button>
                  )}
                </article>
              ))}
            </>
          )}
          {print && (
            <>
              <article className="workbench-print-body vet-certificate">
                <h2>{t(print.action)}</h2>
                <p>
                  {row.animal.animalName || row.animal.animalNumber} · {row.owner.fullName}
                </p>
                <p>{date(print.createdAt)}</p>
                <EventDetails locale={locale} data={print.data} />
              </article>
              <div className="actions no-print">
                <button
                  className="ui-button primary"
                  onClick={() => void document.fonts.ready.then(() => window.print())}
                >
                  {t('print')}
                </button>
                <button className="ui-button secondary" onClick={() => setPrint(undefined)}>
                  {queueText(locale, 'back')}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </WorkbenchDialog>
  );
}

function EventDetails({
  locale,
  data,
}: {
  locale: VetLocale;
  data: Record<string, string | number>;
}) {
  const t = (id: string) => vetSurgeryText(locale, id);
  return (
    <dl>
      {Object.entries(data)
        .filter(
          ([name, value]) =>
            value !== '' && !['from', 'taskId', 'signatureAttachment'].includes(name),
        )
        .map(([name, value]) => (
          <div key={name}>
            <dt>{t(name)}</dt>
            <dd>{t(String(value))}</dd>
          </div>
        ))}
    </dl>
  );
}

function Monitoring({ locale, data }: { locale: VetLocale; data: Event[] }) {
  const keyTypes = ['pulse', 'respiration', 'oxygen', 'temperature', 'etco2'];
  const [metric, setMetric] = useState('pulse'),
    t = (id: string) => vetSurgeryText(locale, id);
  const points = data
    .flatMap(({ data }) =>
      typeof data[metric] === 'number'
        ? [{ value: Number(data[metric]), time: Date.parse(String(data.observedAt)) }]
        : [],
    )
    .sort((a, b) => a.time - b.time);
  const first = points[0]?.time || 0,
    span = Math.max(1, (points.at(-1)?.time || 0) - first);
  const min = Math.min(...points.map((point) => point.value)),
    max = Math.max(...points.map((point) => point.value));
  const xy = points.map(({ time, value }) => ({
    x: 20 + ((time - first) / span) * 370,
    y: 105 - ((value - min) / Math.max(1, max - min)) * 80,
    value,
  }));
  return (
    <section className="ui-card">
      <label className="field">
        <span>{t('measurements')}</span>
        <select value={metric} onChange={(e) => setMetric(e.target.value)}>
          {keyTypes.map((id) => (
            <option key={id} value={id}>
              {t(id)}
            </option>
          ))}
        </select>
      </label>
      {xy.length ? (
        <svg viewBox="0 0 410 120" role="img" aria-label={t(metric)} style={{ maxWidth: 480 }}>
          <path d="M20 15V105H390" fill="none" stroke="currentColor" />
          <polyline
            points={xy.map((point) => point.x + ',' + point.y).join(' ')}
            fill="none"
            stroke="var(--green)"
            strokeWidth={2}
          />
          {xy.map((point, index) => (
            <circle key={index} cx={point.x} cy={point.y} r={4} fill="currentColor">
              <title>{point.value}</title>
            </circle>
          ))}
        </svg>
      ) : (
        <p>{t('empty')}</p>
      )}
    </section>
  );
}
