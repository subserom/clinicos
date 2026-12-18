import { useState } from 'react';
import { species } from '../../../../packages/contracts/src/vet-animals';
import { vetFarmText } from '../../../../packages/localization/src/vet-farms';
import { animalText } from '../../../../packages/localization/src/vet-animals';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import { type VetLocale, queueText } from './booking-form';
import { vetError } from './clinic-fields';
import { titleOf, useData, type Animal, type Owner, type Rows } from './records/shared';
import { ClinicEventFields, ClinicEventForm } from './surgery';

type Farm = {
  id: string;
  name: string;
  number: string;
  manager: string;
  owner: { fullName: string; ownerNumber: string };
  _count: { herds: number };
};
type Herd = {
  id: string;
  name: string;
  code: string;
  headcount: number;
  isolated: number;
  version: number;
  mode: 'individual' | 'counted';
  species: string;
  pen: string;
};
type Entry = {
  id: string;
  action: string;
  day: string;
  count: number | null;
  feeIqd: number | null;
  details: Record<string, unknown>;
  data?: Record<string, unknown>;
};
type Case = {
  id: string;
  animalId: string;
  animal: { animalName: string; animalNumber: string };
  status: string;
  day: string;
  reference: string;
  expectedFrom?: string;
  expectedTo?: string;
  version: number;
  entries: Entry[];
};
type Modal =
  | {
      type:
        | 'newFarm'
        | 'newHerd'
        | 'newCase'
        | 'visit'
        | 'production'
        | 'group_care'
        | 'isolation_review';
    }
  | { type: 'motion' | 'members'; herd: Herd }
  | { type: 'pregnancy_exam' | 'estimate' | 'birth'; record: Case };
const actions = ['add', 'purchase', 'sale', 'birth', 'death', 'transfer', 'isolate', 'return'];
const events = ['visit', 'production', 'group_care', 'isolation_review'];

export default function VetFarms({
  base,
  locale,
  animalId,
  canWrite,
}: {
  base: string;
  locale: VetLocale;
  animalId?: string;
  canWrite: boolean;
}) {
  const t = (id: string) => vetFarmText(locale, id);
  const [farm, setFarm] = useState(''),
    [tab, setTab] = useState<'herds' | 'record' | 'reproduction'>(
      animalId ? 'reproduction' : 'herds',
    );
  const [revision, refresh] = useState(0),
    [page, setPage] = useState(1),
    [modal, setModal] = useState<Modal>();
  const [kind, setKind] = useState(''),
    [herdFilter, setHerdFilter] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const farms = useData<Rows<Farm>>(animalId ? '' : base + '/farms', revision);
  const farmId = farm || farms?.data?.rows[0]?.id || '';
  const herds = useData<Rows<Herd>>(
    farmId ? base + '/farms/' + farmId + '/herds?page=' + (tab === 'herds' ? page : 1) : '',
    revision,
  );
  const params = new URLSearchParams({ page: String(page) });
  if (kind) params.set('action', kind);
  if (herdFilter) params.set('herdId', herdFilter);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const records = useData<Rows<Entry>>(
    farmId && tab === 'record' ? base + '/farms/' + farmId + '/events?' + params : '',
    revision,
  );
  const caseload = useData<Rows<Case>>(
    tab === 'reproduction'
      ? base +
          '/reproduction?' +
          new URLSearchParams({ page: String(page), ...(animalId ? { animalId } : {}) })
      : '',
    revision,
  );
  const complete = () => {
    refresh((n) => n + 1);
    setModal(undefined);
  };
  const open = (next: typeof tab) => {
    setTab(next);
    setPage(1);
  };
  const farmRow = farms?.data?.rows.find((row) => row.id === farmId);
  const more =
    tab === 'herds'
      ? herds?.data?.more
      : tab === 'record'
        ? records?.data?.more
        : caseload?.data?.more;
  return (
    <div className="ui-form">
      {!animalId && (
        <section className="ui-card ui-form">
          <div className="actions">
            <label className="field">
              <span>{t('farms')}</span>
              <select
                value={farmId}
                onChange={(e) => {
                  setFarm(e.target.value);
                  setPage(1);
                  setHerdFilter('');
                }}
              >
                {farms?.data?.rows.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.number} · {row.name}
                  </option>
                ))}
              </select>
            </label>
            {canWrite && (
              <button className="ui-button primary" onClick={() => setModal({ type: 'newFarm' })}>
                {t('newFarm')}
              </button>
            )}
          </div>
          {farmRow && (
            <p>
              {farmRow.owner.fullName} · {farmRow.manager} · {t('herds')} {farmRow._count.herds}
            </p>
          )}
          {farms?.data?.rows.length === 0 && <p>{t('empty')}</p>}
          {!!farms?.error && <p role="alert">{vetError(farms.error, locale)}</p>}
        </section>
      )}
      <div className="actions">
        {(['herds', 'record', 'reproduction'] as const)
          .filter((id) => !animalId || id === 'reproduction')
          .map((id) => (
            <button
              className="ui-button secondary"
              aria-pressed={tab === id}
              key={id}
              onClick={() => open(id)}
            >
              {t(id)}
            </button>
          ))}
      </div>
      <section className="ui-card ui-form">
        {tab === 'herds' && (
          <>
            {farmId && canWrite && (
              <button className="ui-button primary" onClick={() => setModal({ type: 'newHerd' })}>
                {t('newHerd')}
              </button>
            )}
            {!!herds?.error && <p role="alert">{vetError(herds.error, locale)}</p>}
            {herds?.data?.rows.length === 0 && <p>{t('empty')}</p>}
            {herds?.data?.rows.map((herd) => (
              <article key={herd.id} className="ui-card">
                <h3>
                  {herd.name} · {herd.code}
                </h3>
                <p>
                  {animalText(locale, herd.species)} · {herd.pen} · {t(herd.mode)}
                </p>
                <p>
                  {t('headcount')} {herd.headcount} · {t('isolated')} {herd.isolated}
                </p>
                <div className="actions">
                  {canWrite && (
                    <button
                      className="ui-button secondary"
                      onClick={() => setModal({ type: 'motion', herd })}
                    >
                      {t('movement')}
                    </button>
                  )}
                  {herd.mode === 'individual' && (
                    <button
                      className="ui-button secondary"
                      onClick={() => setModal({ type: 'members', herd })}
                    >
                      {t('members')}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </>
        )}
        {tab === 'record' && (
          <>
            {canWrite && farmId && (
              <div className="actions">
                {(['visit', 'production', 'group_care', 'isolation_review'] as const).map((id) => (
                  <button
                    key={id}
                    className="ui-button secondary"
                    onClick={() => setModal({ type: id })}
                  >
                    {t(id)}
                  </button>
                ))}
              </div>
            )}
            <div className="vet-fields">
              <label className="field">
                <span>{t('action')}</span>
                <select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{t('all')}</option>
                  {[...events, ...actions].map((id) => (
                    <option key={id} value={id}>
                      {t(id)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('herdId')}</span>
                <select
                  value={herdFilter}
                  onChange={(e) => {
                    setHerdFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">{t('all')}</option>
                  {herds?.data?.rows.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('from')}</span>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label className="field">
                <span>{t('to')}</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
            </div>
            {!!records?.error && <p role="alert">{vetError(records.error, locale)}</p>}
            {records?.data?.rows.length === 0 && <p>{t('empty')}</p>}
            {records?.data?.rows.some((row) => row.action === 'production') && (
              <Production locale={locale} records={records.data.rows} />
            )}
            {records?.data?.rows.map((row) => (
              <article key={row.id} className="ui-card">
                <strong>
                  {t(row.action)} · <bdi>{row.day}</bdi>
                </strong>
                {row.count != null && (
                  <p>
                    {t('count')} · {row.count}
                  </p>
                )}
                {row.feeIqd != null && (
                  <p>
                    {t('feeIqd')} · {row.feeIqd}
                  </p>
                )}
                <Facts locale={locale} data={row.details} />
              </article>
            ))}
          </>
        )}
        {tab === 'reproduction' && (
          <>
            {canWrite && (
              <button className="ui-button primary" onClick={() => setModal({ type: 'newCase' })}>
                {t('newCase')}
              </button>
            )}
            {!!caseload?.error && <p role="alert">{vetError(caseload.error, locale)}</p>}
            {caseload?.data?.rows.length === 0 && <p>{t('empty')}</p>}
            {caseload?.data?.rows.map((row) => (
              <article key={row.id} className="ui-card">
                <h3>
                  {row.animal.animalName || row.animal.animalNumber} · {t(row.status)}
                </h3>
                <p>
                  {row.day} · {row.reference}
                </p>
                {row.expectedFrom && (
                  <p>
                    <bdi>
                      {row.expectedFrom} – {row.expectedTo}
                    </bdi>
                  </p>
                )}
                {canWrite && row.status !== 'delivered' && (
                  <div className="actions">
                    {(['pregnancy_exam', 'estimate', 'birth'] as const).map((type) => (
                      <button
                        key={type}
                        className="ui-button secondary"
                        onClick={() => setModal({ type, record: row })}
                      >
                        {t(type)}
                      </button>
                    ))}
                  </div>
                )}
                {row.entries.map((event) => (
                  <div key={event.id}>
                    <strong>
                      {t(event.action)} · {event.day}
                    </strong>
                    <Facts locale={locale} data={event.data ?? event.details} />
                  </div>
                ))}
              </article>
            ))}
          </>
        )}
        {(more || page > 1) && (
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
              disabled={!more}
              onClick={() => setPage(page + 1)}
            >
              {queueText(locale, 'next')}
            </button>
          </div>
        )}
      </section>
      {modal?.type === 'members' && (
        <Members base={base} locale={locale} herd={modal.herd} close={() => setModal(undefined)} />
      )}
      {modal && modal.type !== 'members' && (
        <FarmForm
          base={base}
          locale={locale}
          animalId={animalId}
          farmId={farmId}
          modal={modal}
          herds={herds?.data?.rows || []}
          complete={complete}
          close={() => setModal(undefined)}
        />
      )}
    </div>
  );
}

function FarmForm({
  base,
  locale,
  animalId,
  farmId,
  modal,
  herds,
  complete,
  close,
}: {
  base: string;
  locale: VetLocale;
  animalId?: string;
  farmId: string;
  modal: Modal;
  herds: Herd[];
  complete: () => void;
  close: () => void;
}) {
  const t = (id: string) => vetFarmText(locale, id),
    label = (id: string) =>
      species.includes(id as (typeof species)[number]) ? animalText(locale, id) : t(id);
  const [q, setQuery] = useState(''),
    [selected, setSelected] = useState(''),
    [selectedTitle, setTitle] = useState('');
  const [motion, setMotion] = useState('add'),
    [identified, setIdentified] = useState<Animal[]>([]);
  const [stock, setStock] = useState(''),
    [herd, setHerd] = useState('');
  const searching =
    modal.type === 'newFarm' ||
    (modal.type === 'motion' && modal.herd.mode === 'individual') ||
    (modal.type === 'newCase' && !animalId);
  const owners = useData<Rows<Owner>>(
    modal.type === 'newFarm' && q.trim().length >= 2
      ? base + '/records/owners?' + new URLSearchParams({ q })
      : '',
    0,
    200,
  );
  const animals = useData<Rows<Animal>>(
    searching && modal.type !== 'newFarm' && q.trim().length >= 2
      ? base + '/records/animals?' + new URLSearchParams({ q })
      : '',
    0,
    200,
  );
  const stockItems = useData<{ id: string; name: string; unit: string }[]>(
    modal.type === 'group_care' ? base + '/stock/options' : '',
  );
  const stockItem = stockItems?.data?.find((row) => row.id === stock);
  let path = base + '/farm-events',
    method = 'POST',
    data: Record<string, unknown> | null = {
      farmId,
      action: modal.type,
      herdId: herd || undefined,
    };
  if (modal.type === 'newFarm') {
    path = base + '/farms';
    data = selected ? { ownerId: selected, active: true } : null;
  }
  if (modal.type === 'newHerd') {
    path = base + '/herds';
    data = { farmId };
  }
  if (modal.type === 'motion') {
    path = base + '/herds/movements';
    data = {
      farmId,
      herdId: modal.herd.id,
      version: modal.herd.version,
      action: motion,
      ...(modal.herd.mode === 'individual'
        ? { animals: identified.map((row) => row.id), count: identified.length }
        : {}),
    };
  }
  if (modal.type === 'newCase') {
    path = base + '/reproduction';
    data = selected || animalId ? { animalId: animalId || selected } : null;
  }
  if ('record' in modal) {
    path = base + '/reproduction/' + modal.record.id;
    method = 'PATCH';
    data = {
      action: modal.type,
      version: modal.record.version,
      ...(modal.type === 'birth' ? { herdId: herd || undefined } : {}),
    };
  }
  if (stockItem && data)
    Object.assign(data, {
      stockItemId: stockItem.id,
      product: stockItem.name,
      unit: stockItem.unit,
    });
  const field = (list: Parameters<typeof ClinicEventFields>[0]['list']) => (
    <ClinicEventFields locale={locale} list={list} label={label} />
  );
  const herdPick = (required: boolean) => (
    <label className="field">
      <span>{t('herdId')}</span>
      <select value={herd} required={required} onChange={(e) => setHerd(e.target.value)}>
        <option value="">—</option>
        {herds.map((row) => (
          <option value={row.id} key={row.id}>
            {row.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <WorkbenchDialog
      title={t(modal.type === 'motion' ? 'movement' : modal.type)}
      language={locale}
      close={close}
    >
      <ClinicEventForm path={path} method={method} locale={locale} data={data} complete={complete}>
        {searching && (
          <>
            <label className="field">
              <span>{t('search')}</span>
              <input
                type="search"
                maxLength={120}
                value={q}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="vet-booking-matches">
              {owners?.data?.rows.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  className="text-button"
                  aria-pressed={selected === row.id}
                  onClick={() => {
                    setSelected(row.id);
                    setTitle(row.fullName);
                  }}
                >
                  {row.fullName} · {row.ownerNumber}
                </button>
              ))}
              {animals?.data?.rows.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  className="text-button"
                  aria-pressed={
                    selected === row.id || identified.some((item) => item.id === row.id)
                  }
                  onClick={() => {
                    if (modal.type === 'motion')
                      setIdentified((list) =>
                        list.some((item) => item.id === row.id)
                          ? list.filter((item) => item.id !== row.id)
                          : [...list, row],
                      );
                    else {
                      setSelected(row.id);
                      setTitle(titleOf(row));
                    }
                  }}
                >
                  {titleOf(row)} · {row.owner.fullName}
                </button>
              ))}
            </div>
            {selectedTitle && <strong>{selectedTitle}</strong>}
            {!!identified.length && <p>{identified.map(titleOf).join('، ')}</p>}
          </>
        )}
        {modal.type === 'newFarm' &&
          field([
            ['number', 'text', true],
            ['name', 'text', true],
            ['manager', 'text', true],
            'phone',
            ['address', 'text', true],
            'coordinates',
            'specialization',
          ])}
        {modal.type === 'newHerd' &&
          field([
            ['code', 'text', true],
            ['name', 'text', true],
            ['species', species.join('|')],
            'breed',
            'ageGroup',
            'purpose',
            ['pen', 'text', true],
            ['mode', 'counted|individual'],
          ])}
        {modal.type === 'motion' && (
          <>
            <label className="field">
              <span>{t('action')}</span>
              <select value={motion} onChange={(e) => setMotion(e.target.value)}>
                {actions.map((id) => (
                  <option value={id} key={id}>
                    {t(id)}
                  </option>
                ))}
              </select>
            </label>
            {motion === 'transfer' && (
              <label className="field">
                <span>{t('targetHerdId')}</span>
                <select name="targetHerdId" required>
                  <option value="">—</option>
                  {herds
                    .filter((row) => row.id !== modal.herd.id)
                    .map((row) => (
                      <option value={row.id} key={row.id}>
                        {row.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {field([
              ['day', 'date', true],
              ...(modal.herd.mode === 'counted' ? [['count', 'number', true] as const] : []),
              'party',
              ['reason', 'textarea', true],
            ])}
          </>
        )}
        {modal.type === 'visit' && (
          <>
            {herdPick(false)}
            {field([
              ['day', 'date', true],
              ['location', 'text', true],
              ['reason', 'textarea', true],
              ['examined', 'number', true],
              ['procedures', 'textarea', true],
              ['feeIqd', 'number', true],
              ['transportIqd', 'number', true],
              ['followUp', 'date'],
              'notes',
            ])}
          </>
        )}
        {modal.type === 'production' && (
          <>
            {herdPick(false)}
            {field([
              ['day', 'date', true],
              ['metric', 'milk|eggs|weight|feed|births|mortality'],
              ['value', 'text', true],
              ['unit', 'text', true],
              'notes',
            ])}
          </>
        )}
        {modal.type === 'group_care' && (
          <>
            {herdPick(true)}
            {!!stockItems?.data?.length && (
              <label className="field">
                <span>{t('selectItem')}</span>
                <select value={stock} onChange={(e) => setStock(e.target.value)}>
                  <option value="">—</option>
                  {stockItems.data.map((row) => (
                    <option value={row.id} key={row.id}>
                      {row.name} · {row.unit}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {field([
              ['day', 'date', true],
              ['targeted', 'number', true],
              ['treated', 'number', true],
              ['excluded', 'number', true],
              ...(stockItem
                ? []
                : [['product', 'text', true] as const, ['unit', 'text', true] as const]),
              ['lot', 'text', !!stockItem],
              ['quantity', 'text', true],
              ['withdrawalUntil', 'date'],
              'notes',
            ])}
          </>
        )}
        {modal.type === 'isolation_review' && (
          <>
            {herdPick(true)}
            {field([
              ['day', 'date', true],
              ['result', 'text', true],
              ['closed', 'checkbox'],
              ['reviewOn', 'date'],
              'notes',
            ])}
          </>
        )}
        {modal.type === 'newCase' &&
          field([
            ['day', 'date', true],
            ['event', 'estrus|mating|insemination|pregnancy'],
            ['reference', 'text', true],
            'method',
            ['expectedFrom', 'date'],
            ['expectedTo', 'date'],
            'notes',
          ])}
        {modal.type === 'pregnancy_exam' &&
          field([
            ['day', 'date', true],
            ['result', 'positive|negative|uncertain'],
            'estimatedAge',
            ['fetuses', 'number'],
            'ultrasound',
            'measurements',
            ['followUp', 'date'],
            'notes',
          ])}
        {modal.type === 'estimate' &&
          field([
            ['day', 'date', true],
            ['expectedFrom', 'date', true],
            ['expectedTo', 'date', true],
            ['reference', 'text', true],
            ['reason', 'text', true],
            'notes',
          ])}
        {modal.type === 'birth' && (
          <>
            {herdPick(false)}
            {field([
              ['day', 'date', true],
              ['method', 'text', true],
              ['live', 'number', true],
              ['dead', 'number', true],
              'sexes',
              'weights',
              'complications',
              ['motherStatus', 'text', true],
              ...(herd ? [] : [['createOffspring', 'checkbox'] as const]),
              'notes',
            ])}
          </>
        )}
      </ClinicEventForm>
    </WorkbenchDialog>
  );
}

function Members({
  base,
  locale,
  herd,
  close,
}: {
  base: string;
  locale: VetLocale;
  herd: Herd;
  close: () => void;
}) {
  const rows = useData<
    Rows<{
      animalId: string;
      animal: { animalName: string; animalNumber: string };
      isolated: boolean;
    }>
  >(base + '/herds/' + herd.id + '/members');
  return (
    <WorkbenchDialog title={vetFarmText(locale, 'members')} language={locale} close={close}>
      {rows?.data?.rows.map((row) => (
        <p key={row.animalId}>
          {row.animal.animalName || row.animal.animalNumber}
          {row.isolated && ' · ' + vetFarmText(locale, 'isolate')}
        </p>
      ))}
    </WorkbenchDialog>
  );
}
function Facts({ locale, data }: { locale: VetLocale; data: Record<string, unknown> }) {
  return (
    <dl>
      {Object.entries(data)
        .filter(
          ([key, value]) =>
            !key.endsWith('Id') &&
            (typeof value === 'number' || (typeof value === 'string' && value)),
        )
        .map(([id, value]) => (
          <div key={id}>
            <dt>{vetFarmText(locale, id)}</dt>
            <dd>{vetFarmText(locale, String(value))}</dd>
          </div>
        ))}
    </dl>
  );
}
function Production({ locale, records }: { locale: VetLocale; records: Entry[] }) {
  const [metric, set] = useState('milk');
  const selected = records
    .filter((row) => row.action === 'production' && row.details.metric === metric)
    .sort((a, b) => a.day.localeCompare(b.day));
  const units = [...new Set(selected.map((row) => String(row.details.unit)))];
  return (
    <div className="ui-form">
      <label className="field">
        <span>{vetFarmText(locale, 'metric')}</span>
        <select value={metric} onChange={(e) => set(e.target.value)}>
          {['milk', 'eggs', 'weight', 'feed', 'births', 'mortality'].map((id) => (
            <option value={id} key={id}>
              {vetFarmText(locale, id)}
            </option>
          ))}
        </select>
      </label>
      {units.map((unit) => {
        const rows = selected.filter((row) => row.details.unit === unit);
        const values = rows.map((row) => Number(row.details.value)),
          top = Math.max(1, ...values);
        return (
          <svg
            key={unit}
            viewBox="0 0 400 120"
            role="img"
            aria-label={vetFarmText(locale, metric) + ' · ' + unit}
            style={{ maxWidth: 450 }}
          >
            <path d="M20 15V100H385" stroke="currentColor" fill="none" />
            {rows.map((row, index) => {
              const x = 24 + index * (350 / Math.max(rows.length, 1)),
                height = (values[index] / top) * 75;
              return (
                <rect
                  key={row.id}
                  x={x}
                  y={100 - height}
                  width={Math.max(4, 300 / rows.length)}
                  height={height}
                  fill="var(--green)"
                >
                  <title>
                    {row.day} · {values[index]} {unit}
                  </title>
                </rect>
              );
            })}
          </svg>
        );
      })}
    </div>
  );
}
