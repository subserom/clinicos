import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BellRing,
  CalendarDays,
  ClipboardCheck,
  Clock,
  Monitor,
  Printer,
  Ticket,
} from 'lucide-react';
import {
  vetAppointmentStatuses,
  type VetAppointmentRow,
  type VetAppointmentStatus,
  type VetBookingDetails,
  type VetSchedule,
} from '../../../../packages/contracts/src/vet-appointments';
import type { VetBookingMode } from '../../../../packages/contracts/src/vet';
import { animalText } from '../../../../packages/localization/src/vet-animals';
import {
  vetAppointmentStatusText,
  vetQueueWords,
  vetVisitTypesText,
} from '../../../../packages/localization/src/vet-appointments';
import Intercom from '../clinic/intercom';
import { BookingQr } from '../clinic/booking-ticket';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import { dateLabel, request, today, useData } from './records/shared';
import VetBookingForm, {
  BookingDetailsFields,
  queueText,
  type VetDoctor,
  type VetLocale,
} from './booking-form';
import { vetApi, vetError } from './clinic-fields';

type QueueAction = 'arrive' | 'call' | 'cancel' | 'no_show' | 'edit' | 'ticket';
type QueueProps = {
  base: string;
  hrefBase: string;
  clinicName: string;
  logo?: string;
  locale: VetLocale;
  permissions: string[];
  mode: VetBookingMode;
  initial?: { day?: string; entry?: string; animalId?: string; ownerId?: string };
};

export function useVetPolling(interval = 5000) {
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const tick = setInterval(() => {
      if (!document.hidden) refresh((count) => count + 1);
    }, interval);
    return () => clearInterval(tick);
  }, [interval]);
  return [revision, () => refresh((count) => count + 1)] as const;
}

export function VetIntercom({ base, doctor }: { base: string; doctor: boolean }) {
  const api = useCallback(
    <T,>(path: string, body?: unknown, method?: string) =>
      vetApi<T>(base + '/' + path, method ?? 'POST', body),
    [base],
  );
  return <Intercom api={api} doctor={doctor} />;
}

export function VetWaitingRoom({
  base,
  clinicName,
  locale,
}: Pick<QueueProps, 'base' | 'clinicName' | 'locale'>) {
  const [revision] = useVetPolling(2500);
  const result = useData<{ number: number; calledAt: string }[]>(
    base + '/appointments/waiting',
    revision,
  );
  const t = (id: keyof typeof vetQueueWords) => queueText(locale, id);
  const num = new Intl.NumberFormat(locale);
  return (
    <main className="vet-waiting-screen" lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <h1>{clinicName}</h1>
      <section className="ui-card">
        <h2>
          <BellRing aria-hidden="true" /> {t('calledNumbers')}
        </h2>
        {result?.error ? (
          <p role="alert">{vetError(result.error, locale)}</p>
        ) : !result?.data ? (
          <p>{t('loading')}</p>
        ) : result.data.length === 0 ? (
          <p>{t('noneCalled')}</p>
        ) : (
          <ol aria-live="polite" className="vet-waiting-numbers">
            {result.data.map(({ number }) => (
              <li key={number}>{num.format(number)}</li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}

export default function VetQueue({
  base,
  hrefBase,
  clinicName,
  logo,
  locale,
  permissions,
  mode,
  initial,
}: QueueProps) {
  const t = (id: keyof typeof vetQueueWords) => queueText(locale, id);
  const index = locale === 'ar' ? 0 : 1;
  const currentDay = today();
  const [day, setDay] = useState(
    initial?.day ?? (initial?.animalId || initial?.ownerId ? '' : currentDay),
  );
  const [entry, setEntry] = useState(initial?.entry);
  const [animalId, setAnimalId] = useState(initial?.animalId);
  const [ownerId, setOwnerId] = useState(initial?.ownerId);
  const [status, setStatus] = useState<VetAppointmentStatus | ''>('');
  const [q, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [revision, refresh] = useVetPolling();
  const [modal, setModal] = useState<{ action: QueueAction; row: VetAppointmentRow }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [edit, setEdit] = useState<VetBookingDetails>();
  const params = new URLSearchParams({ page: String(page), q });
  if (day) params.set('day', day);
  if (status) params.set('status', status);
  if (entry) params.set('entry', entry);
  if (animalId) params.set('animalId', animalId);
  if (ownerId) params.set('ownerId', ownerId);
  const result = useData<VetSchedule>(base + '/appointments?' + params, revision, 180);
  const doctors = useData<VetDoctor[]>(base + '/appointments/doctors');
  const numbers = new Intl.NumberFormat(locale === 'ar' ? 'ar-IQ' : 'en');
  const showAll = !!(entry || animalId || ownerId);
  const totals = [
    ['booked', CalendarDays],
    ['waiting', Clock],
    ['inProgress', Monitor],
    ['completed', ClipboardCheck],
  ] as const;
  const link = (view: string, extra: Record<string, string> = {}) =>
    hrefBase + '&' + new URLSearchParams({ view, ...extra }).toString();
  const doctor = permissions.includes('vet.animals.medical.write');

  async function apply(event?: FormEvent) {
    event?.preventDefault();
    if (!modal || busy || modal.action === 'ticket') return;
    const { action, row } = modal;
    setError(undefined);
    setBusy(true);
    try {
      await request(base + '/appointments/' + row.id, 'PATCH', {
        action,
        version: row.version,
        ...(action === 'edit' && edit ? { details: edit } : {}),
      });
      if (action === 'edit' && edit?.day && edit.day !== row.day) setDay(edit.day);
      setModal(undefined);
    } catch (failure) {
      setError(
        typeof failure === 'object' && failure && 'status' in failure ? failure.status : failure,
      );
    } finally {
      refresh();
      setBusy(false);
    }
  }

  function act(action: QueueAction, row: VetAppointmentRow) {
    setError(undefined);
    if (action === 'edit') {
      const { day, time, doctorId, visitType, priority, notes, fee, paymentMethod } = row;
      setEdit({ day, time, doctorId, visitType, priority, notes, fee, paymentMethod });
    }
    setModal({ action, row });
  }

  return (
    <div className="reception-workspace vet-reception">
      <div className="reception-stats">
        {totals.map(([name, Icon]) => (
          <section className="clinic-card ui-card" key={name}>
            <Icon size={22} aria-hidden="true" />
            <div>
              <span>{t(name)}</span>
              <strong>{result?.data ? numbers.format(result.data.totals[name]) : '—'}</strong>
            </div>
          </section>
        ))}
      </div>
      <div className="reception-layout">
        <VetBookingForm
          base={base}
          day={day || currentDay}
          mode={mode}
          locale={locale}
          canRegister={
            permissions.includes('vet.animals.create') && permissions.includes('vet.owners.create')
          }
          doctors={doctors?.data ?? []}
          onSave={(savedDay) => {
            setDay(savedDay);
            setEntry(undefined);
            setAnimalId(undefined);
            setOwnerId(undefined);
            setStatus('');
            setPage(1);
            setQuery('');
            refresh();
          }}
        />
        <section className="clinic-card ui-card reception-list">
          <div className="card-heading">
            <h2>{t('list')}</h2>
            <div className="actions vet-queue-toolbar">
              <VetIntercom base={base} doctor={doctor} />
              <Link
                className="ui-button secondary"
                href={link('waiting')}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('waitingScreen')}
              </Link>
            </div>
          </div>
          {showAll && (
            <button
              type="button"
              className="ui-button secondary"
              onClick={() => {
                setEntry(undefined);
                setAnimalId(undefined);
                setOwnerId(undefined);
                setDay(currentDay);
                setPage(1);
              }}
            >
              {t('showAll')}
            </button>
          )}
          <div className="reception-filters">
            <label className="field">
              <span>{t('date')}</span>
              <input
                type="date"
                value={day}
                onChange={(e) => {
                  setDay(e.target.value);
                  setEntry(undefined);
                  setPage(1);
                }}
              />
            </label>
            <label className="field">
              <span>{t('search')}</span>
              <input
                type="search"
                maxLength={120}
                dir="auto"
                value={q}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className="field">
              <span>{t('status')}</span>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(vetAppointmentStatuses.find((id) => id === e.target.value) ?? '');
                  setPage(1);
                }}
              >
                <option value="">{t('all')}</option>
                {vetAppointmentStatuses.map((id) => (
                  <option key={id} value={id}>
                    {vetAppointmentStatusText[id][index]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!!result?.error && <p role="alert">{vetError(result.error, locale)}</p>}
          {!result && <p>{t('loading')}</p>}
          {result?.data && result.data.rows.length === 0 && <p>{t('empty')}</p>}
          {!!result?.data?.rows.length && (
            <div
              className="table-wrap reception-scroll"
              role="region"
              aria-label={t('list')}
              tabIndex={0}
            >
              <table className="reception-table">
                <thead>
                  <tr>
                    {(
                      ['number', 'animal', 'owner', 'type', 'time', 'status', 'actions'] as const
                    ).map((id) => (
                      <th key={id} scope="col">
                        {t(id)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.data.rows.map((row) => (
                    <tr
                      key={row.id}
                      data-emergency={row.priority === 'emergency' || row.visitType === 'emergency'}
                    >
                      <td>
                        <bdi>{numbers.format(row.number)}</bdi>
                      </td>
                      <td>
                        {permissions.includes('vet.animals.read') ? (
                          <Link href={link('animals', { animalId: row.animalId })}>
                            {row.animal.animalName || row.animal.animalNumber}
                          </Link>
                        ) : (
                          row.animal.animalName || row.animal.animalNumber
                        )}
                        <small>
                          {row.animal.customSpecies || animalText(locale, row.animal.species)} ·{' '}
                          <bdi>{row.animal.animalNumber}</bdi>
                        </small>
                      </td>
                      <td>
                        {permissions.includes('vet.owners.read') ? (
                          <Link href={link('animals', { ownerId: row.ownerId })}>
                            {row.owner.fullName}
                          </Link>
                        ) : (
                          row.owner.fullName
                        )}
                      </td>
                      <td>
                        {vetVisitTypesText[row.visitType][index]}
                        {row.priority === 'emergency' && <small>{t('emergency')}</small>}
                      </td>
                      <td>
                        <bdi>{row.time ?? '—'}</bdi>
                        <small>{dateLabel(row.day, locale)}</small>
                        {row.followUpDay && (
                          <small>
                            {t('followUp')} · {dateLabel(row.followUpDay, locale)}
                          </small>
                        )}
                      </td>
                      <td>
                        <span className={'queue-status status-' + row.status}>
                          {vetAppointmentStatusText[row.status][index]}
                        </span>
                      </td>
                      <td>
                        <div className="actions compact">
                          {row.day === currentDay && row.status === 'booked' && (
                            <button className="text-button" onClick={() => act('arrive', row)}>
                              {t('arrive')}
                            </button>
                          )}
                          {row.day === currentDay &&
                            (row.status === 'arrived' || row.status === 'called') && (
                              <button className="text-button" onClick={() => act('call', row)}>
                                {t(row.status === 'called' ? 'recall' : 'call')}
                              </button>
                            )}
                          {row.status === 'booked' && (
                            <button className="text-button" onClick={() => act('edit', row)}>
                              {t('edit')}
                            </button>
                          )}
                          {row.status === 'booked' && row.day <= currentDay && (
                            <button className="text-button" onClick={() => act('no_show', row)}>
                              {t('no_show')}
                            </button>
                          )}
                          {['booked', 'arrived', 'called'].includes(row.status) && (
                            <button className="text-button" onClick={() => act('cancel', row)}>
                              {t('cancel')}
                            </button>
                          )}
                          <button
                            className="icon-button"
                            aria-label={t('ticket')}
                            onClick={() => act('ticket', row)}
                          >
                            <Ticket size={17} />
                          </button>
                        </div>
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
                {t('previous')}
              </button>
              <span>
                {numbers.format(page)} / {numbers.format(result.data.pages)}
              </span>
              <button
                className="ui-button secondary"
                disabled={page >= result.data.pages}
                onClick={() => setPage(page + 1)}
              >
                {t('next')}
              </button>
            </div>
          )}
        </section>
      </div>
      {modal && (
        <WorkbenchDialog
          language={locale}
          title={t(modal.action)}
          busy={busy}
          close={() => setModal(undefined)}
        >
          {modal.action === 'ticket' ? (
            <>
              <style media="print">{'@page { size: auto; margin: 2mm; }'}</style>
              <article className="workbench-print-body booking-ticket">
                {logo && <img src={logo} alt="" style={{ maxHeight: 65, maxWidth: 130 }} />}
                <strong>{clinicName}</strong>
                <b>{t('ticketTitle')}</b>
                <strong className="booking-ticket-number">
                  {numbers.format(modal.row.number)}
                </strong>
                <span>{vetVisitTypesText[modal.row.visitType][index]}</span>
                <span>
                  {dateLabel(modal.row.day, locale)} {modal.row.time ?? ''}
                </span>
                <a
                  className="booking-ticket-qr"
                  aria-label={t('qr')}
                  href={link('queue', { day: modal.row.day, entry: modal.row.id })}
                >
                  <BookingQr
                    label={t('qr')}
                    value={
                      new URL(
                        link('queue', { day: modal.row.day, entry: modal.row.id }),
                        window.location.origin,
                      ).href
                    }
                  />
                </a>
              </article>
              <button
                className="ui-button primary no-print"
                onClick={() => void document.fonts.ready.then(() => window.print())}
              >
                <Printer size={17} /> {t('print')}
              </button>
            </>
          ) : (
            <form className="ui-form" onSubmit={apply}>
              {modal.action === 'edit' && edit ? (
                <BookingDetailsFields
                  locale={locale}
                  doctors={doctors?.data ?? []}
                  mode={mode}
                  value={edit}
                  change={setEdit}
                />
              ) : (
                <p>
                  <strong>{numbers.format(modal.row.number)}</strong> ·{' '}
                  {modal.row.animal.animalName || modal.row.animal.animalNumber}
                </p>
              )}
              {!!error && <p role="alert">{vetError(error, locale)}</p>}
              <div className="actions">
                <button className="ui-button primary" disabled={busy}>
                  {t(modal.action === 'edit' ? 'saveChanges' : 'confirm')}
                </button>
                <button
                  className="ui-button secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => setModal(undefined)}
                >
                  {t('back')}
                </button>
              </div>
            </form>
          )}
        </WorkbenchDialog>
      )}
    </div>
  );
}
