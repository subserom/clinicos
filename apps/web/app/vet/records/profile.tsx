'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { maxAttachmentBytes } from '../../../../../packages/contracts/src/attachments';
import {
  reproductiveSpecies,
  weightDelta,
  vetAttachmentKinds,
} from '../../../../../packages/contracts/src/vet-animals';
import {
  ageLabel,
  avatarPath,
  Avatar,
  breedOf,
  Choice,
  dateLabel,
  Dialog,
  Field,
  message,
  Pages,
  RecordError,
  request,
  today,
  titleOf,
  useData,
  type Animal,
  type Records,
  type Rows,
  type Weight,
} from './shared';

type Props = Records & { animal: Animal; revision: number };
const medicalKeys = [
  'allergies',
  'chronicConditions',
  'medications',
  'previousSurgeries',
  'medicalNotes',
  'alerts',
] as const;
const reproductive = ['unknown', 'pregnant', 'lactating', 'estrus', 'notPregnant'];
const weightLabel = (weight: Weight, t: Records['t']) =>
  weight.weight + ' ' + t(weight.unit === 'kg' ? 'kilograms' : 'grams');

function useWrite(t: Records['t'], reload: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function run(action: () => Promise<unknown>) {
    if (busy) return false;
    setError(undefined);
    setBusy(true);
    try {
      await action();
      reload();
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    run,
    notice:
      error != null ? (
        <p className="notice error" role="alert">
          {message(error, t)}
        </p>
      ) : null,
  };
}

export default function AnimalProfile(
  p: Props & { edit: () => void; transfer: () => void; owner: () => void },
) {
  const { animal: a, t, locale, can, base } = p;
  const [tab, setTab] = useState('overview');
  const [status, setStatus] = useState(false);
  const readOnly = a.status === 'archived';
  const tabs = [
    'overview',
    'basic',
    ...(can('animals.weights.read') ? ['weights'] : []),
    ...(can('animals.medical.read') ? ['medical'] : []),
    ...(can('animals.attachments.read') ? ['attachments'] : []),
    ...(can('animals.transferOwnership') ? ['ownership'] : []),
  ];
  const info: [string, string | null | undefined][] = [
    ['species', a.customSpecies || t(a.species)],
    ['breed', breedOf(a, t)],
    ['sex', t(a.sex)],
    ['age', ageLabel(a, locale)],
    ['status', t(a.status)],
  ];
  const header = [
    ...info,
    ...(a.weights?.[0] ? [['weight', weightLabel(a.weights[0], t)] as [string, string]] : []),
  ];
  const medicalOverview = a.medical
    ? ([
        ['sterilization', t(a.medical.sterilization || 'unknown')],
        ...(a.sex === 'female' && reproductiveSpecies.includes(a.species)
          ? [['reproductiveStatus', t(a.medical.reproductiveStatus || 'unknown')]]
          : []),
        ...(['alerts', 'chronicConditions', 'medicalNotes'] as const).map((key) => [
          key,
          a.medical?.[key],
        ]),
      ] as [string, string | undefined][])
    : [];
  return (
    <>
      <section className="ui-card vet-profile-header">
        <Avatar base={base} animal={a} t={t} />
        <div>
          <h2>{titleOf(a)}</h2>
          <bdi>{a.animalNumber}</bdi>
          <p>
            {header
              .map(([, v]) => v)
              .filter(Boolean)
              .join(' · ')}
          </p>
          {can('owners.read') ? (
            <button className="text-button" onClick={p.owner}>
              {a.owner.fullName}
            </button>
          ) : (
            <span>{a.owner.fullName}</span>
          )}
        </div>
        <div className="actions">
          {!readOnly && can('animals.update') && (
            <button className="ui-button secondary" onClick={p.edit}>
              {t('edit')}
            </button>
          )}
          {can('animals.archive') && (
            <button className="ui-button secondary" onClick={() => setStatus(true)}>
              {t(readOnly ? 'restore' : 'status')}
            </button>
          )}
          {!readOnly && can('animals.transferOwnership') && (
            <button className="ui-button secondary" onClick={p.transfer}>
              {t('transfer')}
            </button>
          )}
        </div>
      </section>
      <div className="workspace-settings-tabs" role="tablist" aria-label={t('animals')}>
        {tabs.map((key) => (
          <button
            type="button"
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
          >
            {t(key)}
          </button>
        ))}
      </div>
      {tab === 'overview' && (
        <section className="ui-card" role="tabpanel">
          <Facts
            t={t}
            rows={[
              ...header,
              ['fullName', a.owner.fullName],
              ['phone', a.owner.phone],
              ...(a.weights?.[0]
                ? [
                    ['measurementDate', dateLabel(a.weights[0].measurementDate, locale)] as [
                      string,
                      string,
                    ],
                  ]
                : []),
              ...medicalOverview,
            ]}
          />
          {can('animals.weights.read') && !a.weights?.length && <p>{t('noWeight')}</p>}
        </section>
      )}
      {tab === 'basic' && (
        <section className="ui-card" role="tabpanel">
          <Facts
            t={t}
            rows={[
              ...info,
              ...(
                [
                  'dateOfBirth',
                  'ageReferenceDate',
                  'color',
                  'distinguishingMarks',
                  'microchipNumber',
                  'tagNumber',
                  'passportNumber',
                  'deathDate',
                  'deathCause',
                  'deathNotes',
                  'deathRecordedBy',
                ] as const
              )
                .filter((k) => !k.startsWith('death') || a.deathDate)
                .map(
                  (k) =>
                    [k === 'deathRecordedBy' ? 'recordedBy' : k, a[k]] as [string, string | null],
                ),
            ]}
          />
        </section>
      )}
      {tab === 'weights' && <Weights {...p} />}
      {tab === 'medical' && <Medical {...p} key={a.version} />}
      {tab === 'attachments' && <Files {...p} />}
      {tab === 'ownership' && <History {...p} />}
      {status && <StatusForm {...p} close={() => setStatus(false)} />}
    </>
  );
}

function Facts({ rows, t }: { rows: [string, string | null | undefined][]; t: Records['t'] }) {
  return (
    <dl className="vet-fields vet-description">
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{t(key)}</dt>
          <dd>{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function StatusForm(p: Props & { close: () => void }) {
  const { t, animal, base } = p;
  const [status, setStatus] = useState(animal.status === 'archived' ? 'active' : animal.status);
  const writer = useWrite(t, p.reload);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (
      await writer.run(() =>
        request(base + '/animals/' + animal.id + '/status', 'PATCH', {
          version: animal.version,
          status,
          deathDate: f.get('deathDate') || null,
          deathCause: f.get('deathCause') || '',
          deathNotes: f.get('deathNotes') || '',
        }),
      )
    )
      p.close();
  }
  return (
    <Dialog title={t('status')} close={p.close} t={t}>
      <form className="ui-form" onSubmit={(e) => void save(e)}>
        {animal.status === 'archived' ? (
          <p>{t('restore')}</p>
        ) : (
          <Choice
            name="status"
            t={t}
            options={['active', 'missing', 'deceased', 'archived']}
            value={status}
            onChange={setStatus}
          />
        )}
        {status === 'deceased' && (
          <div className="vet-fields">
            <Field
              name="deathDate"
              t={t}
              type="date"
              value={animal.deathDate || today()}
              required
            />
            <Field name="deathCause" t={t} value={animal.deathCause} />
            <Field name="deathNotes" t={t} value={animal.deathNotes} />
          </div>
        )}
        {writer.notice}
        <div className="actions">
          <button className="ui-button" disabled={writer.busy}>
            {t('save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Medical(p: Props) {
  const { t, animal: a, can, base } = p,
    writer = useWrite(t, p.reload);
  const m = a.medical || {};
  const allow = a.sex === 'female' && reproductiveSpecies.includes(a.species);
  if (!can('animals.medical.write') || a.status === 'archived')
    return (
      <section className="ui-card" role="tabpanel">
        <Facts
          t={t}
          rows={[
            ['sterilization', t(m.sterilization || 'unknown')],
            ...(allow
              ? [['reproductiveStatus', t(m.reproductiveStatus || 'unknown')] as [string, string]]
              : []),
            ...medicalKeys.map((key) => [key, m[key]] as [string, string]),
          ]}
        />
      </section>
    );
  return (
    <section className="ui-card" role="tabpanel">
      <form
        className="ui-form"
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          void writer.run(() =>
            request(base + '/animals/' + a.id + '/medical', 'PATCH', { version: a.version, data }),
          );
        }}
      >
        <div className="vet-fields">
          <Choice
            name="sterilization"
            t={t}
            value={m.sterilization || 'unknown'}
            options={['unknown', 'yes', 'no']}
          />
          {allow && (
            <Choice
              name="reproductiveStatus"
              t={t}
              value={m.reproductiveStatus || 'unknown'}
              options={reproductive}
            />
          )}
          {medicalKeys.map((key) => (
            <label className="field" key={key}>
              <span>{t(key)}</span>
              <textarea name={key} rows={2} defaultValue={m[key] || ''} />
            </label>
          ))}
        </div>
        {writer.notice}
        <div className="actions">
          <button className="ui-button" disabled={writer.busy}>
            {t('save')}
          </button>
        </div>
      </form>
    </section>
  );
}

function Weights(p: Props) {
  const { t, locale, animal: a, base, revision, can } = p;
  const [page, setPage] = useState(1);
  const [correction, setCorrection] = useState<Weight>();
  const path = base + '/animals/' + a.id + '/weights',
    data = useData<Rows<Weight>>(path + '?page=' + page, revision);
  const recent = page === 1 ? data : undefined;
  const writer = useWrite(t, p.reload);
  const [last, previous] = a.weights || [];
  const delta = last && previous ? weightDelta(Number(last.grams), Number(previous.grams)) : null;
  const format = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 6,
    signDisplay: 'exceptZero',
  });
  const chart = recent?.data?.rows.slice().reverse() || [];
  const write = can('animals.weights.write') && a.status !== 'archived';
  const [showForm, setShowForm] = useState(false);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (
      await writer.run(() =>
        request(path, 'POST', {
          ...Object.fromEntries(f),
          ...(correction ? { correctionOfId: correction.id } : {}),
        }),
      )
    ) {
      setPage(1);
      setShowForm(false);
      setCorrection(undefined);
    }
  }
  return (
    <section className="ui-card" role="tabpanel">
      {last ? (
        <Facts
          t={t}
          rows={[
            ['weight', weightLabel(last, t)],
            ['measurementDate', dateLabel(last.measurementDate, locale)],
            ...(previous && delta
              ? ([
                  ['previousWeight', weightLabel(previous, t)],
                  [
                    'difference',
                    format.format(delta.grams) +
                      ' ' +
                      t('grams') +
                      (delta.percent === null ? '' : ' · ' + format.format(delta.percent) + '%'),
                  ],
                ] as [string, string][])
              : []),
          ]}
        />
      ) : (
        <p>{t('noWeight')}</p>
      )}
      {chart.length > 1 && <WeightChart rows={chart} t={t} />}
      {write && (
        <div className="actions">
          <button
            className="ui-button"
            onClick={() => {
              setCorrection(undefined);
              setShowForm(true);
            }}
          >
            {t('weight')} +
          </button>
        </div>
      )}
      {showForm && (
        <Dialog title={t(correction ? 'correct' : 'weight')} close={() => setShowForm(false)} t={t}>
          <form className="ui-form" onSubmit={(e) => void save(e)}>
            <div className="vet-fields">
              <label className="field">
                <span>{t('weight')}</span>
                <input
                  name="weight"
                  type="number"
                  step="0.000001"
                  min="0.000001"
                  defaultValue={correction?.weight}
                  required
                />
              </label>
              <label className="field">
                <span>{t('estimatedAgeUnit')}</span>
                <select name="unit" defaultValue={correction?.unit || 'kg'}>
                  <option value="kg">{t('kilograms')}</option>
                  <option value="g">{t('grams')}</option>
                </select>
              </label>
              <Field
                name="measurementDate"
                type="date"
                t={t}
                value={correction?.measurementDate || today()}
                required
              />
              <Field name="notes" t={t} value={correction?.notes} />
            </div>
            {writer.notice}
            <div className="actions">
              <button className="ui-button" disabled={writer.busy}>
                {t('save')}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {data?.error != null && <p role="alert">{message(data.error, t)}</p>}
      <ul className="vet-list">
        {data?.data?.rows.map((w) => (
          <li key={w.id}>
            <span>
              {dateLabel(w.measurementDate, locale)} · {weightLabel(w, t)}{' '}
              {w.correctionOfId ? ' · ' + t('correct') : ''} {w.notes ? ' · ' + w.notes : ''}
            </span>
            {write && (
              <button
                className="ui-button secondary"
                onClick={() => {
                  setCorrection(w);
                  setShowForm(true);
                }}
              >
                {t('correct')}
              </button>
            )}
          </li>
        ))}
      </ul>
      <Pages page={page} more={Boolean(data?.data?.more)} set={setPage} t={t} />
    </section>
  );
}

function WeightChart({ rows, t }: { rows: Weight[]; t: Records['t'] }) {
  const values = rows.map((row) => Number(row.grams));
  const min = Math.min(...values),
    max = Math.max(...values);
  const times = rows.map((row) => +new Date(row.measurementDate + 'T12:00:00Z'));
  const start = times[0],
    duration = times.at(-1)! - start;
  const points = values.map((value, i) => [
    16 + 288 * (duration ? (times[i] - start) / duration : i / (values.length - 1)),
    100 - 76 * (max === min ? 0.5 : (value - min) / (max - min)),
  ]);
  return (
    <figure className="vet-weight-chart">
      <figcaption>
        {t('chart')} · {t('grams')}
      </figcaption>
      <svg viewBox="0 0 320 115" role="img" aria-label={t('chart')}>
        <polyline
          points={points.map((point) => point.join(',')).join(' ')}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        />
        {points.map(([cx, cy], i) => (
          <circle key={rows[i].id} cx={cx} cy={cy} r="4" fill="currentColor">
            <title>
              {rows[i].measurementDate} · {values[i]} {t('grams')}
            </title>
          </circle>
        ))}
      </svg>
      <small>
        <bdi>
          {rows[0].measurementDate} — {rows.at(-1)?.measurementDate}
        </bdi>
      </small>
    </figure>
  );
}

type FileRow = {
  id: string;
  filename: string;
  kind: string;
  documentDate: string | null;
  createdAt: string;
  uploadedBy: string;
  uploadedByName?: string;
  notes: string;
};
function Files(p: Props) {
  const { animal: a, base, t, locale, revision, can } = p;
  const [page, setPage] = useState(1);
  const path = base + '/animals/' + a.id + '/attachments',
    data = useData<Rows<FileRow>>(path + '?page=' + page, revision);
  const writer = useWrite(t, p.reload);
  const [upload, setUpload] = useState<'file' | 'avatar'>();
  const [preview, setPreview] = useState('');
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  useEffect(() => {
    if (!upload) setPreview('');
  }, [upload]);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      file = f.get('file');
    if (
      await writer.run(async () => {
        if (!(file instanceof File) || !file.size || file.size > maxAttachmentBytes)
          throw new RecordError(400);
        const contentBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        await request(path, 'POST', {
          file: { filename: file.name, mime: file.type, contentBase64 },
          avatar: upload === 'avatar',
          kind: upload === 'avatar' ? 'photo' : f.get('kind'),
          documentDate: f.get('documentDate') || null,
          notes: f.get('notes') || '',
        });
      })
    ) {
      setUpload(undefined);
      setPage(1);
    }
  }
  const write = can('animals.attachments.write') && a.status !== 'archived';
  return (
    <section className="ui-card" role="tabpanel">
      {write && (
        <div className="actions">
          <button className="ui-button" onClick={() => setUpload('file')}>
            {t('upload')}
          </button>
          <button className="ui-button secondary" onClick={() => setUpload('avatar')}>
            {t('avatar')}
          </button>
          {a.profileImageId && (
            <button
              className="ui-button secondary"
              disabled={writer.busy}
              onClick={() =>
                void writer.run(() => request(base + '/animals/' + a.id + '/avatar', 'DELETE'))
              }
            >
              {t('removeAvatar')}
            </button>
          )}
        </div>
      )}
      {upload && (
        <Dialog
          title={t(upload === 'avatar' ? 'avatar' : 'upload')}
          close={() => {
            if (!writer.busy) setUpload(undefined);
          }}
          t={t}
        >
          <form className="ui-form" onSubmit={(e) => void send(e)}>
            {(preview || (upload === 'avatar' && a.profileImageId)) && (
              <img
                className="vet-preview"
                src={preview || avatarPath(base, a)}
                alt={t('avatarAlt')}
              />
            )}
            <label className="field">
              <span>{t(upload === 'avatar' ? 'avatar' : 'attachments')}</span>
              <input
                type="file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  setPreview(
                    file &&
                      ['image/png', 'image/jpeg'].includes(file.type) &&
                      file.size <= maxAttachmentBytes
                      ? URL.createObjectURL(file)
                      : '',
                  );
                }}
                name="file"
                required
                accept={
                  upload === 'avatar'
                    ? 'image/png,image/jpeg'
                    : 'image/png,image/jpeg,application/pdf'
                }
              />
            </label>
            {upload === 'file' && (
              <Choice name="kind" options={vetAttachmentKinds} value="other" t={t} />
            )}
            <Field name="documentDate" type="date" t={t} />
            <Field name="notes" t={t} />
            {writer.notice}
            <div className="actions">
              <button className="ui-button" disabled={writer.busy}>
                {t('save')}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {!upload && writer.notice}
      {data?.error != null && <p role="alert">{message(data.error, t)}</p>}
      {data?.data?.rows.length === 0 && <p>{t('empty')}</p>}
      <ul className="vet-list">
        {data?.data?.rows.map((file) => (
          <li key={file.id}>
            <div>
              <strong>
                <bdi>{file.filename}</bdi>
              </strong>
              <p>
                {t(file.kind)} · {dateLabel(file.createdAt, locale)}{' '}
                {file.documentDate ? ' · ' + dateLabel(file.documentDate, locale) : ''}
              </p>
              <small>
                {t('recordedBy')} · <bdi>{file.uploadedByName || file.uploadedBy}</bdi>
              </small>
              {file.notes && <p>{file.notes}</p>}
            </div>
            <div className="actions">
              <a className="ui-button secondary" href={'/api/' + path + '/' + file.id}>
                {t('download')}
              </a>
              {write && (
                <button
                  className="ui-button secondary"
                  disabled={writer.busy}
                  onClick={() => {
                    if (confirm(t('confirmRemove')))
                      void writer.run(() => request(path + '/' + file.id, 'DELETE'));
                  }}
                >
                  {t('remove')}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Pages page={page} more={Boolean(data?.data?.more)} set={setPage} t={t} />
    </section>
  );
}

type OwnershipRow = {
  id: string;
  transferDate: string;
  previousOwner: { fullName: string; ownerNumber: string } | null;
  newOwner: { fullName: string; ownerNumber: string };
  reason: string;
  notes: string;
  recordedBy: string;
  recordedByName?: string;
};
function History({ animal, base, locale, revision, t }: Props) {
  const [page, setPage] = useState(1);
  const data = useData<Rows<OwnershipRow>>(
    base + '/animals/' + animal.id + '/ownership?page=' + page,
    revision,
  );
  return (
    <section className="ui-card" role="tabpanel">
      <p>{t('historyPrivacy')}</p>
      {data?.error != null && <p role="alert">{message(data.error, t)}</p>}
      <ul className="vet-list">
        {data?.data?.rows.map((row) => (
          <li key={row.id}>
            <div>
              <strong>
                {dateLabel(row.transferDate, locale)} ·{' '}
                {row.previousOwner && row.previousOwner.fullName + ' ← '}
                {row.newOwner.fullName}
              </strong>
              {row.reason && <p>{row.reason}</p>}
              {row.notes && <p>{row.notes}</p>}
              <small>
                {t('recordedBy')} · <bdi>{row.recordedByName || row.recordedBy}</bdi>
              </small>
            </div>
          </li>
        ))}
      </ul>
      <Pages page={page} more={Boolean(data?.data?.more)} set={setPage} t={t} />
    </section>
  );
}
