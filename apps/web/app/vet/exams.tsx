import { useRef, useState, type FormEvent } from 'react';
import { Bell } from 'lucide-react';
import { useVetPolling } from './use-vet-polling';
import {
  vetExamGroups,
  type VetExamDocument,
} from '../../../../packages/contracts/src/vet-diagnostics';
import {
  vetDiagnosticsText,
  vetExamName,
} from '../../../../packages/localization/src/vet-diagnostics';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import type { VetLocale } from './booking-form';
import { vetError } from './clinic-fields';
import { dateLabel, RecordError, request, today, useData, type Rows } from './records/shared';

type Key = Parameters<typeof vetDiagnosticsText>[1];
type Props = {
  base: string;
  visitId: string;
  locale: VetLocale;
  close: () => void;
  notify?: () => void;
};
type Comparison = {
  examId: string;
  reportDay: string;
  name: string;
  unit: string;
  previous: string;
  current: string;
};

export function VetExamDialog({ base, visitId, locale, close, notify }: Props) {
  const t = (key: Key) => vetDiagnosticsText(locale, key);
  const path = base + '/visits/' + visitId + '/exams';
  const [tick, refresh] = useState(0);
  const [creating, create] = useState(false);
  const [receiving, receive] = useState<VetExamDocument>();
  const [comparing, compare] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const data = useData<VetExamDocument[]>(path, tick);
  const comparison = useData<Comparison[]>(
    comparing ? base + '/exams/' + comparing + '/comparable' : '',
    tick,
  );
  function changed() {
    refresh((n) => n + 1);
    notify?.();
  }
  async function transition(exam: VetExamDocument, action: 'process' | 'review' | 'cancel') {
    setError(undefined);
    setBusy(true);
    try {
      await request(base + '/exams/' + exam.id, 'PATCH', {
        version: exam.version,
        requestKey: crypto.randomUUID(),
        action,
      });
      changed();
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
      changed();
    } finally {
      setBusy(false);
    }
  }
  return (
    <WorkbenchDialog title={t('exams')} language={locale} close={close} busy={busy}>
      {!!error && <p role="alert">{vetError(error, locale)}</p>}
      {!!data?.error && <p role="alert">{vetError(data.error, locale)}</p>}
      {!creating && !receiving && (
        <>
          <button className="ui-button primary" onClick={() => create(true)}>
            {t('request')}
          </button>
          {data?.data?.length === 0 && <p>{t('empty')}</p>}
          {data?.data?.map((exam) => (
            <article className="ui-card vet-diagnostic-card" key={exam.id}>
              <h3>
                {vetExamName(locale, exam.test)} · <small>{t(exam.status)}</small>
              </h3>
              {exam.details.sample && (
                <p>
                  {t('sample')} · {exam.details.sample}
                </p>
              )}
              {exam.details.laboratory && (
                <p>
                  {t('laboratory')} · {exam.details.laboratory}
                </p>
              )}
              {exam.result && (
                <>
                  <p>
                    {dateLabel(exam.result.reportDay, locale)} · {exam.result.report}
                  </p>
                  {exam.result.measurements.map((value) => (
                    <p key={value.name}>
                      {value.name} ·{' '}
                      <bdi>
                        {value.value} {value.unit}
                      </bdi>
                      {value.reference && ' · ' + value.reference}
                    </p>
                  ))}
                  {exam.result.attachments.map((id, index) => (
                    <a
                      key={id}
                      className="text-button"
                      target="_blank"
                      rel="noopener noreferrer"
                      href={
                        '/api/' + base + '/records/animals/' + exam.animalId + '/attachments/' + id
                      }
                    >
                      {t('attachment')} {index + 1}
                    </a>
                  ))}
                </>
              )}
              <div className="actions">
                {exam.status === 'requested' && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => transition(exam, 'process')}
                  >
                    {t('process')}
                  </button>
                )}
                {['requested', 'processing'].includes(exam.status) && (
                  <>
                    <button className="text-button" disabled={busy} onClick={() => receive(exam)}>
                      {t('receive')}
                    </button>
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => transition(exam, 'cancel')}
                    >
                      {t('cancel')}
                    </button>
                  </>
                )}
                {exam.status === 'received' && (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => transition(exam, 'review')}
                  >
                    {t('review')}
                  </button>
                )}
                {!!exam.result?.measurements.length && (
                  <button
                    className="text-button"
                    onClick={() => compare(comparing === exam.id ? undefined : exam.id)}
                  >
                    {t('comparable')}
                  </button>
                )}
              </div>
              {comparing === exam.id &&
                comparison?.data?.map((item) => (
                  <p key={item.name}>
                    {item.name} · {dateLabel(item.reportDay, locale)} ·{' '}
                    <bdi>
                      {item.previous} → {item.current} {item.unit}
                    </bdi>
                  </p>
                ))}
            </article>
          ))}
        </>
      )}
      {creating && (
        <ExamRequest
          base={base}
          visitId={visitId}
          locale={locale}
          close={() => create(false)}
          complete={() => {
            create(false);
            changed();
          }}
        />
      )}
      {receiving && (
        <ExamResult
          base={base}
          exam={receiving}
          locale={locale}
          close={() => receive(undefined)}
          complete={() => {
            receive(undefined);
            changed();
          }}
        />
      )}
    </WorkbenchDialog>
  );
}

function ExamRequest({
  base,
  visitId,
  locale,
  close,
  complete,
}: Omit<Props, 'notify'> & { complete: () => void }) {
  const t = (key: Key) => vetDiagnosticsText(locale, key);
  const [selected, choose] = useState<string[]>([]);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const attempt = useRef<{ hash: string; key: string }>(null);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = {
      ...Object.fromEntries(new FormData(event.currentTarget)),
      visitId,
      tests: other.trim() ? [...selected, other.trim()] : selected,
    };
    const hash = JSON.stringify(payload);
    if (attempt.current?.hash !== hash) attempt.current = { hash, key: crypto.randomUUID() };
    setBusy(true);
    setError(undefined);
    try {
      await request(base + '/exams', 'POST', { ...payload, requestKey: attempt.current.key });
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
        <legend>{t('choose')}</legend>
        {Object.entries(vetExamGroups).map(([group, tests]) => (
          <details key={group}>
            <summary>{t(group as Key)}</summary>
            <div className="vet-fields">
              {tests.map((test) => (
                <label key={test} className="vet-template-checkbox">
                  <input
                    type="checkbox"
                    checked={selected.includes(test)}
                    disabled={!selected.includes(test) && selected.length >= 19}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...selected, test]
                          : selected.filter((name) => name !== test),
                      )
                    }
                  />
                  {vetExamName(locale, test)}
                </label>
              ))}
            </div>
          </details>
        ))}
        <div className="vet-fields">
          <label className="field">
            <span>{t('customTest')}</span>
            <input
              value={other}
              maxLength={160}
              dir="auto"
              onChange={(e) => setOther(e.target.value)}
            />
          </label>
          {(['sample', 'site', 'laboratory', 'reason', 'notes'] as const).map((key) => (
            <label className="field" key={key}>
              <span>{t(key)}</span>
              <input
                name={key}
                dir="auto"
                maxLength={key === 'reason' || key === 'notes' ? 1000 : 160}
              />
            </label>
          ))}
          <label className="field">
            <span>{t('priority')}</span>
            <select name="priority">
              <option value="routine">{t('routine')}</option>
              <option value="urgent">{t('urgent')}</option>
            </select>
          </label>
        </div>
        {!!error && <p role="alert">{vetError(error, locale)}</p>}
        <div className="actions">
          <button className="ui-button primary" disabled={!selected.length && !other.trim()}>
            {t('save')}
          </button>
          <button className="ui-button secondary" type="button" onClick={close}>
            {t('exams')}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function ExamResult({
  base,
  exam,
  locale,
  close,
  complete,
}: {
  base: string;
  exam: VetExamDocument;
  locale: VetLocale;
  close: () => void;
  complete: () => void;
}) {
  const t = (key: Key) => vetDiagnosticsText(locale, key);
  const [measurements, setMeasurements] = useState<
    { id: string; name: string; value: string; unit: string; reference: string }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const attempt = useRef<{ hash: string; key: string }>(null);
  const files = useData<Rows<{ id: string; filename: string; mime: string }>>(
    base + '/records/animals/' + exam.animalId + '/attachments',
  );
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const result = {
      reportDay: data.get('day'),
      report: data.get('report'),
      measurements: measurements.map(({ id, ...fields }) => fields),
      attachments: data.getAll('attachment'),
    };
    const hash = JSON.stringify(result);
    if (attempt.current?.hash !== hash) attempt.current = { hash, key: crypto.randomUUID() };
    setBusy(true);
    setError(undefined);
    try {
      await request(base + '/exams/' + exam.id, 'PATCH', {
        action: 'receive',
        version: exam.version,
        requestKey: attempt.current.key,
        result,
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
        <legend>{vetExamName(locale, exam.test)}</legend>
        <label className="field">
          <span>{t('reportDay')}</span>
          <input type="date" required name="day" max={today()} defaultValue={today()} />
        </label>
        <label className="field">
          <span>{t('report')}</span>
          <textarea name="report" rows={1} maxLength={4000} dir="auto" />
        </label>
        {measurements.map((row) => (
          <fieldset className="vet-fields" key={row.id}>
            {(['name', 'value', 'unit', 'reference'] as const).map((field) => (
              <label className="field" key={field}>
                <span>{t(field)}</span>
                <input
                  required={field !== 'reference'}
                  inputMode={field === 'value' ? 'decimal' : undefined}
                  dir="auto"
                  value={row[field]}
                  onChange={(e) =>
                    setMeasurements((list) =>
                      list.map((current) =>
                        current.id === row.id ? { ...current, [field]: e.target.value } : current,
                      ),
                    )
                  }
                />
              </label>
            ))}
            <button
              type="button"
              className="text-button"
              onClick={() => setMeasurements((list) => list.filter((item) => item.id !== row.id))}
            >
              {t('remove')}
            </button>
          </fieldset>
        ))}
        <button
          type="button"
          className="ui-button secondary"
          disabled={measurements.length >= 40}
          onClick={() =>
            setMeasurements((rows) => [
              ...rows,
              { id: crypto.randomUUID(), name: '', value: '', unit: '', reference: '' },
            ])
          }
        >
          {t('addResult')}
        </button>
        {!!files?.data?.rows.length && (
          <fieldset>
            <legend>{t('attachment')}</legend>
            {files.data.rows
              .filter((file) => file.mime === 'application/pdf' || file.mime.startsWith('image/'))
              .map((file) => (
                <label className="vet-template-checkbox" key={file.id}>
                  <input name="attachment" type="checkbox" value={file.id} />
                  {file.filename}
                </label>
              ))}
          </fieldset>
        )}
        {!!error && <p role="alert">{vetError(error, locale)}</p>}
        <div className="actions">
          <button className="ui-button primary">{t('save')}</button>
          <button className="ui-button secondary" type="button" onClick={close}>
            {t('exams')}
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export type VetExamNoticeData = {
  count: number;
  visitIds: string[];
  rows: {
    id: string;
    visitId: string;
    test: string;
    animal: { animalName: string; animalNumber: string };
  }[];
};

export function VetExamBell({ base, locale }: { base: string; locale: VetLocale }) {
  const t = (key: Key) => vetDiagnosticsText(locale, key);
  const [tick, refresh] = useVetPolling();
  const data = useData<VetExamNoticeData>(base + '/exam-notices', tick);
  const [open, setOpen] = useState(false);
  const [visit, setVisit] = useState('');
  return (
    <>
      <button
        className="icon-button vet-exam-bell"
        type="button"
        aria-label={t('notices')}
        onClick={() => setOpen(true)}
      >
        <Bell size={19} aria-hidden="true" />
        {!!data?.data?.count && <span className="vet-exam-badge">{data.data.count}</span>}
      </button>
      {open && !visit && (
        <WorkbenchDialog title={t('notices')} language={locale} close={() => setOpen(false)}>
          {!!data?.error && <p role="alert">{vetError(data.error, locale)}</p>}
          {data?.data?.rows.length === 0 && <p>{t('noNotices')}</p>}
          {data?.data?.rows.map((row) => (
            <p key={row.id}>
              <button className="text-button" onClick={() => setVisit(row.visitId)}>
                {row.animal.animalName || row.animal.animalNumber} · {vetExamName(locale, row.test)}
              </button>
            </p>
          ))}
        </WorkbenchDialog>
      )}
      {open && visit && (
        <VetExamDialog
          base={base}
          locale={locale}
          visitId={visit}
          notify={refresh}
          close={() => setVisit('')}
        />
      )}
    </>
  );
}
