import { useState, type FormEvent } from 'react';
import type { MedicalValues } from '../../../../packages/contracts/src/medical-forms';
import {
  vetVisitTypes,
  type VetAppointmentRow,
} from '../../../../packages/contracts/src/vet-appointments';
import type { VetVisitDocument } from '../../../../packages/contracts/src/vet-visits';
import { vetVisitTypesText } from '../../../../packages/localization/src/vet-appointments';
import { vetWorkLabel } from '../../../../packages/localization/src/vet-visits';
import { MedicalFormRenderer } from '../clinic/forms/renderer';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import { queueText, type VetLocale } from './booking-form';
import { vetError } from './clinic-fields';
import { dateLabel, RecordError, request, useData } from './records/shared';

type HistoryRow = {
  id: string;
  animalId: string;
  doctorId: string;
  completedAt: string;
  doctor: { name: string };
  appointment: Pick<VetAppointmentRow, 'day' | 'visitType' | 'animal' | 'owner' | 'number'>;
};
export type VetVisitHistoryResult = { rows: HistoryRow[]; pages: number; total: number };
type Revision = {
  version: number;
  reason: string;
  createdAt: string;
  actorId: string;
  answers: MedicalValues;
};

export function VetVisitHistory({
  base,
  locale,
  animalId,
  actorId,
  canManage,
  close,
}: {
  base: string;
  locale: VetLocale;
  animalId?: string;
  actorId: string;
  canManage: boolean;
  close: () => void;
}) {
  const t = (id: Parameters<typeof vetWorkLabel>[1]) => vetWorkLabel(locale, id);
  const [q, setQuery] = useState('');
  const [day, setDay] = useState('');
  const [visitType, setType] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState('');
  const params = new URLSearchParams({ q, page: String(page) });
  if (animalId) params.set('animalId', animalId);
  if (day) params.set('day', day);
  if (visitType) params.set('visitType', visitType);
  const list = useData<VetVisitHistoryResult>(base + '/visits?' + params, 0, 250);
  const index = locale === 'ar' ? 0 : 1;
  const numbers = new Intl.NumberFormat(locale);
  return (
    <WorkbenchDialog title={t('history')} language={locale} close={close}>
      {selected ? (
        <SavedVisit
          key={selected}
          base={base}
          id={selected}
          locale={locale}
          actorId={actorId}
          canManage={canManage}
          back={() => setSelected('')}
        />
      ) : (
        <>
          <div className="reception-filters">
            <label className="field">
              <span>{queueText(locale, 'search')}</span>
              <input
                value={q}
                type="search"
                maxLength={120}
                dir="auto"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className="field">
              <span>{queueText(locale, 'date')}</span>
              <input
                type="date"
                value={day}
                onChange={(e) => {
                  setDay(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className="field">
              <span>{queueText(locale, 'type')}</span>
              <select
                value={visitType}
                onChange={(e) => {
                  setType(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">{t('allTypes')}</option>
                {vetVisitTypes.map((id) => (
                  <option key={id} value={id}>
                    {vetVisitTypesText[id][index]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!!list?.error && <p role="alert">{vetError(list.error, locale)}</p>}
          {!list && <p>{t('loading')}</p>}
          {list?.data?.rows.length === 0 && <p>{t('none')}</p>}
          {!!list?.data?.rows.length && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {(['animal', 'owner', 'date', 'type', 'doctor'] as const).map((id) => (
                      <th key={id}>{queueText(locale, id)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.data.rows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <button className="text-button" onClick={() => setSelected(row.id)}>
                          {row.appointment.animal.animalName || row.appointment.animal.animalNumber}
                        </button>{' '}
                        <small>
                          <bdi>{row.appointment.animal.animalNumber}</bdi>
                        </small>
                      </td>
                      <td>{row.appointment.owner.fullName}</td>
                      <td>{dateLabel(row.appointment.day, locale)}</td>
                      <td>{vetVisitTypesText[row.appointment.visitType][index]}</td>
                      <td>{row.doctor.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {list?.data && (page > 1 || list.data.pages > 1) && (
            <div className="actions">
              <button
                className="ui-button secondary"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                {queueText(locale, 'previous')}
              </button>
              <span>
                {numbers.format(page)} / {numbers.format(list.data.pages)}
              </span>
              <button
                className="ui-button secondary"
                disabled={page >= list.data.pages}
                onClick={() => setPage(page + 1)}
              >
                {queueText(locale, 'next')}
              </button>
            </div>
          )}
        </>
      )}
    </WorkbenchDialog>
  );
}

function SavedVisit({
  base,
  id,
  locale,
  actorId,
  canManage,
  back,
}: {
  base: string;
  id: string;
  locale: VetLocale;
  actorId: string;
  canManage: boolean;
  back: () => void;
}) {
  const t = (key: Parameters<typeof vetWorkLabel>[1]) => vetWorkLabel(locale, key);
  const [refresh, setRefresh] = useState(0);
  const [chosen, setChosen] = useState('');
  const [editing, setEditing] = useState<MedicalValues>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const path = base + '/visits/' + id;
  const state = useData<VetVisitDocument>(path, refresh);
  const revisions = useData<Revision[]>(path + '/revisions', refresh);
  const current = state?.data;
  const chosenRevision = revisions?.data?.find((row) => String(row.version) === chosen);
  const canCorrect = current && (canManage || actorId === current.doctorId);

  async function correct(event: FormEvent) {
    event.preventDefault();
    if (!current || !editing || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await request(path + '/corrections', 'POST', {
        version: current.version,
        answers: editing,
        reason,
        requestKey: crypto.randomUUID(),
      });
      setEditing(undefined);
      setReason('');
      setRefresh((n) => n + 1);
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ui-form">
      <div className="actions">
        <button className="ui-button secondary" disabled={busy} onClick={back}>
          {queueText(locale, 'back')}
        </button>
        {canCorrect && !editing && (
          <button
            className="ui-button secondary"
            onClick={() => {
              setChosen('');
              setEditing(current.answers);
            }}
          >
            {t('correction')}
          </button>
        )}
      </div>
      {state?.error ? (
        <p role="alert">{vetError(state.error, locale)}</p>
      ) : !current ? (
        <p>{t('loading')}</p>
      ) : (
        <>
          {editing ? (
            <form className="ui-form" onSubmit={correct}>
              <p>{t('immutable')}</p>
              <MedicalFormRenderer
                definition={current.definition.forms[locale]}
                values={editing}
                disabled={busy}
                language={locale}
                readOnlyFields={immutableCorrectionFields}
                onChange={setEditing}
              />
              <label className="field">
                <span>{t('correctionReason')}</span>
                <textarea
                  rows={1}
                  dir="auto"
                  required
                  minLength={3}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              {!!error && <p role="alert">{vetError(error, locale)}</p>}
              <div className="actions">
                <button className="ui-button primary" disabled={busy}>
                  {t('saveCorrection')}
                </button>
                <button
                  className="ui-button secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(undefined)}
                >
                  {queueText(locale, 'back')}
                </button>
              </div>
            </form>
          ) : (
            <>
              {!!revisions?.data?.length && (
                <label className="field">
                  <span>{t('revisions')}</span>
                  <select value={chosen} onChange={(e) => setChosen(e.target.value)}>
                    <option value="">{t('latest')}</option>
                    {revisions.data.map((row) => (
                      <option key={row.version} value={row.version}>
                        {dateLabel(row.createdAt, locale)} · {row.reason || t('original')}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <MedicalFormRenderer
                definition={current.definition.forms[locale]}
                values={chosenRevision?.answers ?? current.answers}
                onChange={() => {}}
                disabled
                language={locale}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
const immutableCorrectionFields = new Set(['vet_weight', 'vet_followUpDate']);
