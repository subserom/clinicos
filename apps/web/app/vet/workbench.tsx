import Link from 'next/link';
import { useRef, useState } from 'react';
import { CircleAlert, CircleCheck, Clock, LoaderCircle, Plus } from 'lucide-react';
import type { VetAppointmentRow } from '../../../../packages/contracts/src/vet-appointments';
import {
  vetVisitAddons,
  vetAddonLabels,
} from '../../../../packages/contracts/src/vet-visit-templates';
import type { VetVisitDocument } from '../../../../packages/contracts/src/vet-visits';
import { animalText } from '../../../../packages/localization/src/vet-animals';
import { vetAppointmentStatusText } from '../../../../packages/localization/src/vet-appointments';
import { vetWorkLabel } from '../../../../packages/localization/src/vet-visits';
import { MedicalFormRenderer } from '../clinic/forms/renderer';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import { queueText, type VetLocale } from './booking-form';
import { vetError } from './clinic-fields';
import { VetIntercom } from './queue';
import { useVetPolling } from './use-vet-polling';
import { VetPreventionSummary } from './prevention';
import { VetExamDialog, type VetExamNoticeData } from './exams';
import VetPrescriptionDialog from './prescription';
import { vetSurgeryText } from '../../../../packages/localization/src/vet-surgery';
import { vetDiagnosticsText } from '../../../../packages/localization/src/vet-diagnostics';
import {
  ageLabel,
  Avatar,
  dateLabel,
  RecordError,
  request,
  titleOf,
  useData,
  type Animal,
  type Rows,
} from './records/shared';
import { VetVisitHistory, type VetVisitHistoryResult } from './visit-history';
import { useVetVisitDraft } from './use-visit-draft';

const expandedGroups = new Set(['vetSection_history', 'vetSection_exam', 'vetSection_plan']);
type Row = VetAppointmentRow & { visit: { id: string } | null };
type Props = {
  base: string;
  hrefBase: string;
  locale: VetLocale;
  permissions: string[];
  actorId: string;
};

export default function VetWorkbench({ base, hrefBase, locale, permissions, actorId }: Props) {
  const t = (id: Parameters<typeof vetWorkLabel>[1]) => vetWorkLabel(locale, id);
  const [revision, refresh] = useVetPolling();
  const result = useData<Row[]>(base + '/work-queue', revision);
  const notices = useData<VetExamNoticeData>(base + '/exam-notices', revision);
  const [diagnostics, setDiagnostics] = useState<{ visitId: string; type: 'exams' | 'prescription' }>();
  const [drafts, setDrafts] = useState<Record<string, VetVisitDocument>>({});
  const [selected, setSelected] = useState('');
  const [opening, setOpening] = useState('');
  const [error, setError] = useState<unknown>();
  const [done, setDone] = useState(false);
  const [history, setHistory] = useState<string>();
  const [showHistory, setShowHistory] = useState(false);
  const numbers = new Intl.NumberFormat(locale);
  const index = locale === 'ar' ? 0 : 1;

  async function activate(row: Row) {
    const current = Object.values(drafts).find((visit) => visit.appointmentId === row.id);
    setDone(false);
    if (current) {
      setSelected(current.id);
      return;
    }
    setOpening(row.id);
    setSelected('');
    setError(undefined);
    try {
      const visit = await request<VetVisitDocument>(
        base + '/appointments/' + row.id + '/visit',
        'POST',
        {},
      );
      setDrafts((previous) => ({ ...previous, [visit.id]: visit }));
      setSelected(visit.id);
      refresh();
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setOpening('');
    }
  }

  async function call(row: Row) {
    try {
      await request(base + '/appointments/' + row.id, 'PATCH', {
        action: 'call',
        version: row.version,
      });
      refresh();
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
      refresh();
    }
  }

  function finished(id: string) {
    setDrafts((previous) =>
      Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)),
    );
    setSelected((previous) => (previous === id ? '' : previous));
    setDone(true);
    refresh();
  }

  const openHistory = (animalId?: string) => {
    setHistory(animalId);
    setShowHistory(true);
  };

  return (
    <>
      <div className="actions vet-work-toolbar">
        <button className="ui-button secondary" onClick={() => openHistory()}>
          {t('history')}
        </button>
        {permissions.includes('queue.manage') && <VetIntercom base={base} doctor />}
      </div>
      {!!error && (
        <p role="alert" className="notice">
          {vetError(error, locale)}
        </p>
      )}
      {done && (
        <p role="status" className="notice">
          {t('closed')}
        </p>
      )}
      <div className="doctor-workbench vet-doctor-workbench">
        <aside className="clinic-card ui-card workbench-queue">
          <h2>{t('queue')}</h2>
          <div className="workbench-scroll">
            {!result && <p>{t('loading')}</p>}
            {!!result?.error && <p role="alert">{vetError(result.error, locale)}</p>}
            {result?.data?.length === 0 && <p>{t('noQueue')}</p>}
            {result?.data?.map((row) => {
              const selectedRow = drafts[selected]?.appointmentId === row.id;
              const animalName = row.animal.animalName || row.animal.animalNumber;
              return (
                <div
                  className={'workbench-queue-row ' + (selectedRow ? 'selected' : '')}
                  key={row.id}
                  data-emergency={row.priority === 'emergency' || row.visitType === 'emergency'}
                >
                  <div className="vet-queue-person">
                    <button
                      type="button"
                      className="text-button workbench-queue-name"
                      aria-pressed={selectedRow}
                      disabled={!!opening}
                      onClick={() => activate(row)}
                    >
                      {row.visit && notices?.data?.visitIds.includes(row.visit.id) && (
                        <span className="workbench-unread-dot" role="img" aria-label={vetDiagnosticsText(locale, 'notices')} />
                      )}
                      <span>
                        {numbers.format(row.number)} - {animalName}
                      </span>
                    </button>
                    <small>
                      {row.animal.customSpecies || animalText(locale, row.animal.species)} ·{' '}
                      {row.owner.fullName}
                    </small>
                    <small
                      className={row.status === 'in_progress' ? 'workbench-in-progress' : undefined}
                    >
                      {vetAppointmentStatusText[row.status][index]}
                    </small>
                  </div>
                  {permissions.includes('queue.manage') &&
                    ['arrived', 'called'].includes(row.status) && (
                      <button className="button secondary workbench-call" onClick={() => call(row)}>
                        {queueText(locale, row.status === 'called' ? 'recall' : 'call')}
                      </button>
                    )}
                </div>
              );
            })}
          </div>
        </aside>
        <div className="workbench-editors">
          {!selected && (
            <section className="clinic-card ui-card">
              <p>{opening ? t('opening') : t('empty')}</p>
            </section>
          )}
          {Object.values(drafts).map((visit) => (
            <div className="workbench-visit" key={visit.id} hidden={selected !== visit.id}>
              <VisitEditor
                base={base}
                visit={visit}
                locale={locale}
                finished={() => finished(visit.id)}
              />
              <AnimalSummary
                base={base}
                hrefBase={hrefBase}
                visit={visit}
                locale={locale}
                history={openHistory}
                diagnostics={(type) => setDiagnostics({ visitId: visit.id, type })}
              />
            </div>
          ))}
        </div>
      </div>
      {diagnostics?.type === 'exams' && <VetExamDialog base={base} locale={locale} visitId={diagnostics.visitId} notify={refresh} close={() => setDiagnostics(undefined)} />}
      {diagnostics?.type === 'prescription' && <VetPrescriptionDialog base={base} locale={locale} visitId={diagnostics.visitId} close={() => setDiagnostics(undefined)} />}
      {showHistory && (
        <VetVisitHistory
          base={base}
          locale={locale}
          animalId={history}
          actorId={actorId}
          canManage={permissions.includes('settings.manage')}
          close={() => setShowHistory(false)}
        />
      )}
    </>
  );
}

function VisitEditor({
  base,
  visit,
  locale,
  finished,
}: {
  base: string;
  visit: VetVisitDocument;
  locale: VetLocale;
  finished: () => void;
}) {
  const t = (id: Parameters<typeof vetWorkLabel>[1]) => vetWorkLabel(locale, id);
  const path = base + '/visits/' + visit.id;
  const draft = useVetVisitDraft(path, visit);
  const [definition, setDefinition] = useState(visit.definition);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [compare, setCompare] = useState(false);
  const finalKey = useRef('');
  const saved = useData<VetVisitDocument>(compare ? path : '');
  const profile = useData<Animal>(base + '/records/animals/' + visit.animalId);
  const files = useData<Rows<{ id: string; filename: string; mime: string }>>(
    base + '/records/animals/' + visit.animalId + '/attachments',
  );
  const attachmentOptions = files?.data?.rows.map((file) => ({
    ...file,
    url: '/api/' + base + '/records/animals/' + visit.animalId + '/attachments/' + file.id,
  }));
  const icon = { saved: CircleCheck, pending: Clock, saving: LoaderCircle, error: CircleAlert }[
    draft.status
  ];
  const SaveIcon = icon;
  const remaining = vetVisitAddons.filter((id) => !definition.addons.includes(id));
  const [addition, setAddition] = useState<(typeof vetVisitAddons)[number]>();

  async function action(kind: 'complete' | 'addons') {
    setError(undefined);
    setBusy(true);
    try {
      const version = await draft.flush();
      if (kind === 'complete') {
        finalKey.current ||= crypto.randomUUID();
        await request<VetVisitDocument>(path + '/complete', 'POST', {
          version,
          requestKey: finalKey.current,
        });
        finished();
      } else if (remaining.length) {
        const changed = await request<VetVisitDocument>(path + '/addons', 'PATCH', {
          version,
          addons: [addition ?? remaining[0]],
        });
        setDefinition(changed.definition);
        draft.useVersion(changed.version);
        setAddition(undefined);
      }
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }

  const failure = error ?? (draft.error instanceof RecordError ? draft.error.status : draft.error);
  return (
    <section className="clinic-card ui-card workbench-main">
      <header className="workbench-visit-title">
        <div>
          <h2>
            {t('current')}
            {profile?.data ? ' — ' + titleOf(profile.data) : ''}
          </h2>
          {profile?.data && (
            <small>
              <bdi>{profile.data.animalNumber}</bdi>
            </small>
          )}
        </div>
        <div className="workbench-visit-actions">
          <span
            role="status"
            className={'autosave workbench-save-status save-' + draft.status}
            title={t(draft.status)}
          >
            <SaveIcon size={17} aria-label={t(draft.status)} />
          </span>
          <button
            className="ui-button primary"
            disabled={busy}
            onClick={() => void action('complete')}
          >
            {t('finish')}
          </button>
        </div>
      </header>
      <div className="workbench-scroll workbench-form-body">
        {!!failure && (
          <div className="notice" role="alert">
            <p>{failure === 409 ? t('conflict') : vetError(failure, locale)}</p>
            {failure === 409 ? (
              <button className="ui-button secondary" onClick={() => setCompare(true)}>
                {t('compare')}
              </button>
            ) : (
              draft.status === 'error' && (
                <button
                  className="ui-button secondary"
                  disabled={busy}
                  onClick={() => {
                    setError(undefined);
                    void draft.flush().catch(() => {});
                  }}
                >
                  {t('retry')}
                </button>
              )
            )}
          </div>
        )}
        <MedicalFormRenderer
          definition={definition.forms[locale]}
          values={draft.answers}
          onChange={draft.change}
          language={locale}
          disabled={busy}
          attachments={attachmentOptions}
          expandedGroups={expandedGroups}
        />
        {!!remaining.length && (
          <details>
            <summary>{t('addons')}</summary>
            <div className="actions">
              <label className="field">
                <span>{t('addSection')}</span>
                <select
                  value={addition || remaining[0]}
                  onChange={(event) => {
                    setAddition(remaining.find((id) => id === event.target.value));
                  }}
                >
                  {remaining.map((id) => (
                    <option key={id} value={id}>
                      {vetAddonLabels[id][locale === 'ar' ? 0 : 1]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="ui-button secondary"
                disabled={busy}
                onClick={() => void action('addons')}
              >
                <Plus size={17} aria-hidden="true" /> {t('addSection')}
              </button>
            </div>
          </details>
        )}
      </div>
      {compare && (
        <WorkbenchDialog title={t('compare')} language={locale} close={() => setCompare(false)}>
          {saved?.data ? (
            <MedicalFormRenderer
              definition={saved.data.definition.forms[locale]}
              values={saved.data.answers}
              onChange={() => {}}
              disabled
              language={locale}
              expandedGroups={expandedGroups}
            />
          ) : (
            <p>{saved?.error ? vetError(saved.error, locale) : t('loading')}</p>
          )}
        </WorkbenchDialog>
      )}
    </section>
  );
}

function AnimalSummary({
  base,
  hrefBase,
  visit,
  locale,
  history,
  diagnostics,
}: {
  base: string;
  hrefBase: string;
  visit: VetVisitDocument;
  locale: VetLocale;
  history: (animalId?: string) => void;
  diagnostics: (type: 'exams' | 'prescription') => void;
}) {
  const t = (id: Parameters<typeof vetWorkLabel>[1]) => vetWorkLabel(locale, id);
  const a = (id: string) => animalText(locale, id);
  const animal = useData<Animal>(base + '/records/animals/' + visit.animalId);
  const previous = useData<VetVisitHistoryResult>(base + '/visits?animalId=' + visit.animalId);
  const last = previous?.data?.rows[0];
  const details = useData<VetVisitDocument>(last ? base + '/visits/' + last.id : '');
  const row = animal?.data;
  const recentWeight = row?.weights?.[0];
  const diagnosis = details?.data?.answers?.vet_diagnosis;
  const plan = details?.data?.answers?.vet_treatment;
  return (
    <aside className="clinic-card ui-card workbench-patient">
      <header>
        <h2>{t('animal')}</h2>
        {row && (
          <div className="vet-profile-header">
            <Avatar base={base + '/records'} animal={row} t={a} />
            <Link href={hrefBase + '&view=animals&animalId=' + row.id}>{titleOf(row)}</Link>
          </div>
        )}
      </header>
      <div className="workbench-scroll">
        {!!animal?.error && <p role="alert">{vetError(animal.error, locale)}</p>}
        {row && (
          <>
            <p>
              {row.customSpecies || a(row.species)}{' '}
              {row.customBreed || (row.breed !== 'unknown' ? ' · ' + a(row.breed) : '')}
            </p>
            <p>
              {a(row.sex)} · {ageLabel(row, locale)}
            </p>
            <p>{row.owner.fullName}</p>
            {recentWeight && (
              <p>
                {t('lastWeight')} · {recentWeight.weight}{' '}
                {a(recentWeight.unit === 'g' ? 'grams' : 'kilograms')}
                {' · '}
                {dateLabel(recentWeight.measurementDate, locale)}
              </p>
            )}
            {typeof row.medical?.alerts === 'string' && row.medical.alerts && (
              <p className="notice">{row.medical.alerts}</p>
            )}
          </>
        )}
        {previous?.data && (
          <p>
            {last
              ? t('previous') +
                ' · ' +
                dateLabel(last.completedAt, locale) +
                ' · ' +
                new Intl.NumberFormat(locale).format(previous.data.total)
              : t('first')}
          </p>
        )}
        {typeof diagnosis === 'string' && diagnosis && (
          <p>
            <strong>{t('lastDiagnosis')}</strong>
            <br />
            {diagnosis}
          </p>
        )}
        {typeof plan === 'string' && plan && (
          <p>
            <strong>{t('lastPlan')}</strong>
            <br />
            {plan}
          </p>
        )}
        <VetPreventionSummary
          base={base}
          href={hrefBase + '&view=vaccines&animalId=' + visit.animalId + '&visitId=' + visit.id}
          animalId={visit.animalId}
          locale={locale}
        />
        {last && (
          <button className="ui-button secondary" onClick={() => history(visit.animalId)}>
            {t('history')}
          </button>
        )}
      </div>
      <div className="actions">
        <a className="ui-button secondary" href={hrefBase+'&view=surgeries&animalId='+visit.animalId+'&visitId='+visit.id}
          target="_blank" rel="noopener noreferrer">{vetSurgeryText(locale,'surgeries')}</a>
        <button className="ui-button secondary" onClick={() => diagnostics('exams')}>{vetDiagnosticsText(locale, 'exams')}</button>
        <button className="ui-button secondary" onClick={() => diagnostics('prescription')}>{vetDiagnosticsText(locale, 'prescription')}</button>
      </div>
    </aside>
  );
}
