import { useRef, useState, type FormEvent } from 'react';
import type { VetPrescriptionDraft } from '../../../../packages/contracts/src/vet-diagnostics';
import { vetDiagnosticsText } from '../../../../packages/localization/src/vet-diagnostics';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import type { VetLocale } from './booking-form';
import { vetError } from './clinic-fields';
import { dateLabel, RecordError, request, useData } from './records/shared';

type Props = { base: string; visitId: string; locale: VetLocale; close: () => void };
type Key = Parameters<typeof vetDiagnosticsText>[1];
type Line = VetPrescriptionDraft['lines'][number];
type Draft = Pick<VetPrescriptionDraft, 'lines' | 'instructions'>;
type Revision = {
  version: number;
  createdAt: string;
  snapshot: {
    clinic: string;
    animal: { animalName: string; animalNumber: string };
    owner: string;
    veterinarian: string;
    weight: { value: string; unit: string; day: string } | null;
    instructions: string;
    lines: (Line & { withdrawalEnds: Partial<Record<'milk' | 'meat' | 'eggs', string>> })[];
  };
};
type Data = {
  version: number;
  status: 'draft' | 'approved';
  draft: Draft | null;
  revisions: Revision[];
};
const lineFields = [
  'drug',
  'ingredient',
  'form',
  'strength',
  'dose',
  'doseUnit',
  'route',
  'frequency',
  'duration',
  'quantity',
  'quantityUnit',
  'instructions',
] as const;
const required = new Set([
  'drug',
  'dose',
  'doseUnit',
  'route',
  'frequency',
  'duration',
  'quantity',
  'quantityUnit',
]);
const products = ['milk', 'meat', 'eggs'] as const;
const blank = (): Line => ({
  drug: '',
  ingredient: '',
  form: '',
  strength: '',
  dose: '',
  doseUnit: '',
  route: '',
  frequency: '',
  duration: '',
  quantity: '',
  quantityUnit: '',
  instructions: '',
});
const date = (iso: string) => {
  const value = new Date(iso);
  if (Number.isNaN(+value)) return '';
  return new Date(+value - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function VetPrescriptionDialog({ base, visitId, locale, close }: Props) {
  const t = (key: Key) => vetDiagnosticsText(locale, key);
  const path = base + '/visits/' + visitId + '/prescription';
  const [revision, refresh] = useState(0);
  const state = useData<Data>(path, revision);
  return (
    <WorkbenchDialog title={t('prescription')} language={locale} close={close}>
      {!!state?.error && <p role="alert">{vetError(state.error, locale)}</p>}
      {state?.data && (
        <PrescriptionEditor
          key={state.data.version}
          initial={state.data}
          base={base}
          path={path}
          locale={locale}
          refresh={() => refresh((n) => n + 1)}
        />
      )}
    </WorkbenchDialog>
  );
}

function PrescriptionEditor({
  initial,
  base,
  path,
  locale,
  refresh,
}: {
  initial: Data;
  base: string;
  path: string;
  locale: VetLocale;
  refresh: () => void;
}) {
  const t = (key: Key) => vetDiagnosticsText(locale, key);
  const [rows, setRows] = useState(() =>
    (initial.draft?.lines ?? [blank()]).map((line) => ({
      id: crypto.randomUUID(),
      line,
    })),
  );
  const [instructions, setInstructions] = useState(initial.draft?.instructions ?? '');
  const [version, setVersion] = useState(initial.version);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [reason, setReason] = useState('');
  const [correction, setCorrection] = useState(false);
  const [document, setDocument] = useState<Revision>();
  const [calculator, setCalculator] = useState<string>();
  const pending = useRef<{ fingerprint: string; key: string }>(null);

  function key(payload: unknown) {
    const fingerprint = JSON.stringify(payload);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    return pending.current.key;
  }
  function change(id: string, line: Line) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, line } : row)));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const shouldApprove =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'approve';
    const data = { version, instructions, lines: rows.map((row) => row.line) };
    setBusy(true);
    setError(undefined);
    try {
      const saved = await request<{ version: number }>(path, 'PATCH', {
        ...data,
        requestKey: key(data),
      });
      setVersion(saved.version);
      if (shouldApprove) {
        const payload = { version: saved.version };
        await request(path + '/approve', 'POST', {
          ...payload,
          requestKey: key({ action: 'approve', ...payload }),
        });
      }
      refresh();
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }
  async function correct(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const data = { version, reason };
      await request(path + '/correct', 'POST', { ...data, requestKey: key(data) });
      refresh();
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p>{t(initial.status)}</p>
      {!!error && <p role="alert">{vetError(error, locale)}</p>}
      {!document && (
        <>
          {initial.status === 'draft' && (
            <form className="ui-form" onSubmit={save}>
              <fieldset className="ui-form" disabled={busy}>
                {rows.map(({ id, line }, index) => (
                  <fieldset key={id} className="ui-form">
                    <legend>
                      {t('drug')} {index + 1}
                    </legend>
                    <div className="vet-fields">
                      {lineFields.map((field) => (
                        <label className="field" key={field}>
                          <span>{t(field)}</span>
                          <input
                            dir="auto"
                            required={required.has(field)}
                            value={line[field]}
                            inputMode={
                              field === 'dose' || field === 'quantity' ? 'decimal' : undefined
                            }
                            onChange={(event) =>
                              change(id, { ...line, [field]: event.target.value })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <details>
                      <summary>{t('withdrawal')}</summary>
                      <WithdrawalFields
                        locale={locale}
                        value={line.withdrawal}
                        change={(withdrawal) => change(id, { ...line, withdrawal })}
                      />
                    </details>
                    <div className="actions">
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setCalculator(id)}
                      >
                        {t('calculator')}
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={rows.length === 1}
                        onClick={() => setRows((list) => list.filter((row) => row.id !== id))}
                      >
                        {t('remove')}
                      </button>
                    </div>
                  </fieldset>
                ))}
                <button
                  type="button"
                  className="ui-button secondary"
                  disabled={rows.length >= 40}
                  onClick={() =>
                    setRows((list) => [...list, { id: crypto.randomUUID(), line: blank() }])
                  }
                >
                  {t('addLine')}
                </button>
                <label className="field">
                  <span>{t('instructions')}</span>
                  <textarea
                    rows={1}
                    maxLength={1000}
                    dir="auto"
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                  />
                </label>
                <div className="actions">
                  <button className="ui-button secondary" type="submit" value="save">
                    {t('save')}
                  </button>
                  <button className="ui-button primary" type="submit" value="approve">
                    {t('approve')}
                  </button>
                </div>
              </fieldset>
            </form>
          )}
          {initial.status === 'approved' && (
            <button
              type="button"
              className="ui-button secondary"
              onClick={() => setCorrection(true)}
            >
              {t('correct')}
            </button>
          )}
          {correction && (
            <form className="ui-form" onSubmit={correct}>
              <label className="field">
                <span>{t('correctionReason')}</span>
                <input
                  required
                  minLength={3}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button className="ui-button primary" disabled={busy}>
                {t('correct')}
              </button>
            </form>
          )}
          {!!initial.revisions.length && (
            <section>
              <h3>{t('revisions')}</h3>
              {initial.revisions.map((row) => (
                <button
                  type="button"
                  key={row.version}
                  className="text-button"
                  onClick={() => setDocument(row)}
                >
                  {t('preview')} · {row.version} · {dateLabel(row.createdAt, locale)}
                </button>
              ))}
            </section>
          )}
        </>
      )}
      {document && (
        <PrescriptionPrint
          revision={document}
          locale={locale}
          close={() => setDocument(undefined)}
        />
      )}
      {calculator && (
        <DoseDialog
          base={base}
          locale={locale}
          close={() => setCalculator(undefined)}
          use={(dose, doseUnit) => {
            const row = rows.find((item) => item.id === calculator);
            if (row) change(row.id, { ...row.line, dose, doseUnit });
            setCalculator(undefined);
          }}
        />
      )}
    </>
  );
}

function WithdrawalFields({
  locale,
  value,
  change,
}: {
  locale: VetLocale;
  value: Line['withdrawal'];
  change: (value: Line['withdrawal']) => void;
}) {
  const t = (key: Key) => vetDiagnosticsText(locale, key);
  const fallback = { lastGivenAt: '', milk: null, meat: null, eggs: null };
  return (
    <div className="ui-form">
      <label className="vet-template-checkbox">
        <input
          type="checkbox"
          checked={!!value}
          onChange={(e) => change(e.target.checked ? fallback : undefined)}
        />
        {t('withdrawal')}
      </label>
      {value && (
        <>
          <label className="field">
            <span>{t('lastGivenAt')}</span>
            <input
              type="datetime-local"
              required
              value={date(value.lastGivenAt)}
              onChange={(e) =>
                change({
                  ...value,
                  lastGivenAt: e.target.value ? new Date(e.target.value).toISOString() : '',
                })
              }
            />
          </label>
          {products.map((key) => {
            const current = value[key];
            return (
              <fieldset className="vet-fields" key={key}>
                <legend>{t(key)}</legend>
                <label className="field">
                  <span>{t('duration')}</span>
                  <input
                    aria-label={t(key) + ' · ' + t('duration')}
                    type="number"
                    min={0}
                    max={3650}
                    step={1}
                    placeholder={t('unknown')}
                    value={current?.duration ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      change({
                        ...value,
                        [key]:
                          raw === ''
                            ? null
                            : {
                                duration: Number(raw),
                                unit: current?.unit ?? 'days',
                                source: current?.source ?? '',
                              },
                      });
                    }}
                  />
                </label>
                {current && (
                  <>
                    <label className="field">
                      <span>{t('unit')}</span>
                      <select
                        value={current.unit}
                        onChange={(e) =>
                          change({
                            ...value,
                            [key]: {
                              ...current,
                              unit: e.target.value === 'hours' ? 'hours' : 'days',
                            },
                          })
                        }
                      >
                        <option value="days">{t('days')}</option>
                        <option value="hours">{t('hours')}</option>
                      </select>
                    </label>
                    <label className="field">
                      <span>{t('withdrawalSource')}</span>
                      <input
                        required
                        dir="auto"
                        value={current.source}
                        onChange={(e) =>
                          change({ ...value, [key]: { ...current, source: e.target.value } })
                        }
                      />
                    </label>
                  </>
                )}
              </fieldset>
            );
          })}
        </>
      )}
    </div>
  );
}

function DoseDialog({
  base,
  locale,
  close,
  use,
}: {
  base: string;
  locale: VetLocale;
  close: () => void;
  use: (dose: string, unit: string) => void;
}) {
  const t = (key: Key) => vetDiagnosticsText(locale, key);
  const [result, setResult] = useState<{
    weightKg: string;
    doseUnit: string;
    perDose: string;
    daily: string;
    factor: string;
    doses: number;
    basis: string;
  }>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  async function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    try {
      const calculated = await request<
        Omit<NonNullable<typeof result>, 'factor' | 'doses' | 'basis'>
      >(base + '/dose-calculation', 'POST', { ...data, dosesPerDay: Number(data.dosesPerDay) });
      setResult({
        ...calculated,
        factor: String(data.perKg),
        doses: Number(data.dosesPerDay),
        basis: String(data.inputBasis),
      });
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <WorkbenchDialog title={t('calculator')} language={locale} close={close} busy={busy}>
      <form className="ui-form" onSubmit={calculate} onChange={() => setResult(undefined)}>
        <div className="vet-fields">
          <label className="field">
            <span>{t('weight')}</span>
            <input required name="weight" inputMode="decimal" />
          </label>
          <label className="field">
            <span>{t('unit')}</span>
            <select name="weightUnit">
              <option>kg</option>
              <option>g</option>
            </select>
          </label>
          <label className="field">
            <span>{t('perKg')}</span>
            <input required name="perKg" inputMode="decimal" />
          </label>
          <label className="field">
            <span>{t('doseUnit')}</span>
            <select name="doseUnit">
              {['mg', 'µg', 'mL', 'IU'].map((unit) => (
                <option key={unit}>{unit}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t('dosesPerDay')}</span>
            <input required name="dosesPerDay" type="number" min={1} max={24} defaultValue={1} />
          </label>
          <label className="field">
            <span>{t('inputBasis')}</span>
            <select name="inputBasis">
              <option value="perDose">{t('perDose')}</option>
              <option value="perDay">{t('perDay')}</option>
            </select>
          </label>
        </div>
        {!!error && <p role="alert">{vetError(error, locale)}</p>}
        {result && (
          <div>
            <p>
              <bdi>
                {result.weightKg} kg × {result.factor} {result.doseUnit}/kg
                {result.basis === 'perDay' ? ' ÷ ' + result.doses : ''} = {result.perDose}{' '}
                {result.doseUnit}
              </bdi>
            </p>
            <p>
              {t('perDay')} ·{' '}
              <bdi>
                {result.daily} {result.doseUnit}
              </bdi>
            </p>
          </div>
        )}
        <div className="actions">
          <button className="ui-button primary" disabled={busy}>
            {t('calculate')}
          </button>
          {result && (
            <button
              className="ui-button secondary"
              type="button"
              onClick={() => use(result.perDose, result.doseUnit)}
            >
              {t('useResult')}
            </button>
          )}
        </div>
      </form>
    </WorkbenchDialog>
  );
}

function PrescriptionPrint({
  revision,
  locale,
  close,
}: {
  revision: Revision;
  locale: VetLocale;
  close: () => void;
}) {
  const t = (key: Key) => vetDiagnosticsText(locale, key);
  const snapshot = revision.snapshot;
  return (
    <>
      <article className="workbench-print-body vet-certificate">
        <h2>
          {t('prescription')} · {snapshot.clinic}
        </h2>
        <p>
          {dateLabel(revision.createdAt, locale)} · {revision.version}
        </p>
        <p>
          {snapshot.animal.animalName || snapshot.animal.animalNumber} · {snapshot.owner}
        </p>
        <p>
          {t('veterinarian')} · {snapshot.veterinarian}
        </p>
        {snapshot.weight && (
          <p>
            {t('weight')} · {snapshot.weight.value} {snapshot.weight.unit} ·{' '}
            {dateLabel(snapshot.weight.day, locale)}
          </p>
        )}
        {snapshot.lines.map((line, index) => (
          <section key={index}>
            <h3>{line.drug}</h3>
            <dl>
              {lineFields
                .filter((field) => field !== 'drug' && line[field])
                .map((field) => (
                  <div key={field}>
                    <dt>{t(field)}</dt>
                    <dd>{line[field]}</dd>
                  </div>
                ))}
              {line.withdrawal &&
                products.map((kind) => (
                  <div key={kind}>
                    <dt>
                      {t(kind)} · {t('withdrawalEnd')}
                    </dt>
                    <dd>
                      {line.withdrawalEnds[kind]
                        ? new Intl.DateTimeFormat(locale, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }).format(new Date(line.withdrawalEnds[kind]!))
                        : t('unknown')}
                    </dd>
                  </div>
                ))}
            </dl>
          </section>
        ))}
        {snapshot.instructions && <p>{snapshot.instructions}</p>}
      </article>
      <div className="actions no-print">
        <button
          className="ui-button primary"
          type="button"
          onClick={() => void document.fonts.ready.then(() => window.print())}
        >
          {t('print')}
        </button>
        <button className="ui-button secondary" type="button" onClick={close}>
          {t('revisions')}
        </button>
      </div>
    </>
  );
}
