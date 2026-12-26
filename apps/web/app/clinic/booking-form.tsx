'use client';
import { useEffect, useRef, useState } from 'react';
import { CalendarPlus, UserPlus, Users } from 'lucide-react';
import { bookingPhoneDigits } from '../../../../packages/contracts/src/clinic';
import type { BookingTicketAction } from './booking-ticket';
import RegistrationFields, { registrationValues } from './registration';
import {
  type Actions,
  type Patient,
  type FollowUp,
  type QueueRow,
  Panel,
  Field,
  ErrorBox,
  useLoad,
  useSearchReady,
  baghdadDay,
  addDays,
  num,
} from './shared';
export type BookingSelection = { patient?: Patient; followUp?: FollowUp };
type BookingPatient = Pick<Patient, 'id' | 'name' | 'fileNumber'>;
export default function BookingForm({
  actions: a,
  clinicOS,
  selection,
  done,
  lastBooking,
  openTicket,
  hours,
}: {
  actions: Actions;
  clinicOS: boolean;
  selection?: BookingSelection | null;
  done: (booking?: QueueRow) => void;
  lastBooking?: QueueRow;
  openTicket: (action: BookingTicketAction) => void;
  hours?: { opensAt: string; closesAt: string };
}) {
  const [mode, setMode] = useState<'existing' | 'new'>(
      clinicOS && !selection?.patient && a.can('patients.manage') ? 'new' : 'existing',
    ),
    [query, setQuery] = useState(''),
    [chosen, setChosen] = useState<BookingPatient | undefined>(selection?.patient),
    [bookingMode, setBookingMode] = useState<'scheduled' | 'queue'>(
      clinicOS ? 'queue' : 'scheduled',
    ),
    [arrived, setArrived] = useState(false),
    [notice, setNotice] = useState('');
  const pending = useRef(false),
    request = useRef<{ signature: string; key: string } | null>(null);
  const [phone, setPhone] = useState('');
  const [settledPhone, setSettledPhone] = useState('');
  const digits = bookingPhoneDigits(phone);
  useEffect(() => {
    if (mode !== 'new' || !/^\d{7,15}$/.test(digits)) return;
    const timer = setTimeout(() => setSettledPhone(digits), 350);
    return () => clearTimeout(timer);
  }, [digits, mode]);
  const matching = mode === 'new' && /^\d{7,15}$/.test(digits) && settledPhone === digits;
  const phoneMatches = useLoad<BookingPatient[]>(
    a.api,
    matching ? 'patient-search?phone=' + digits : '',
    a.tick,
  );
  const scheduled = bookingMode === 'scheduled';
  const searchReady = useSearchReady(query);
  const { value: patients, error } = useLoad<Patient[]>(
    a.api,
    mode !== 'existing' || !searchReady
      ? ''
      : a.can('patients.manage')
        ? `patients?q=${encodeURIComponent(query)}`
        : 'patient-search?q=' + encodeURIComponent(query),
  );
  return (
    <Panel title="إضافة مريض وحجز" action={<CalendarPlus size={22} />}>
      <form
        className="form reception-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (pending.current) return;
          const form = e.currentTarget,
            f = new FormData(form);
          if (mode === 'existing' && !chosen) {
            setNotice('اختر مريضاً مسجّلاً أولاً.');
            return;
          }
          const fee = f.get('consultationFee');
          const payload = {
            ...(mode === 'new' ? { patient: registrationValues(f) } : { patientId: chosen!.id }),
            ...(fee !== null && fee !== ''
              ? { consultation: { fee: Number(fee), method: f.get('consultationPaymentMethod') } }
              : {}),
            booking: {
              day: String(f.get('day')),
              walkIn: !clinicOS && bookingMode === 'queue' && arrived,
              appointmentTime: scheduled ? String(f.get('appointmentTime')) : null,
              visitType: String(f.get('visitType')),
              bookingNote: String(f.get('bookingNote') || ''),
              ...(selection?.followUp && mode === 'existing' && chosen?.id === selection.patient?.id
                ? { followUpId: selection.followUp.id }
                : {}),
            },
          };
          const signature = JSON.stringify(payload);
          if (request.current?.signature !== signature)
            request.current = { signature, key: crypto.randomUUID() };
          pending.current = true;
          setNotice('');
          void a
            .run(async () => {
              const saved = await a.api<QueueRow>('reception-bookings', {
                ...payload,
                requestKey: request.current!.key,
              });
              form.reset();
              request.current = null;
              setChosen(undefined);
              setQuery('');
              setPhone('');
              setSettledPhone('');
              setArrived(false);
              done(saved);
              setNotice(`تم تأكيد الحجز · ${saved.patient.name} · رقم الدور ${num(saved.number)}`);
            })
            .finally(() => {
              pending.current = false;
            });
        }}
      >
        <div className="reception-tabs" role="group" aria-label="نوع المريض">
          {a.can('patients.manage') && (
            <button
              type="button"
              aria-pressed={mode === 'new'}
              onClick={() => {
                setMode('new');
                setNotice('');
              }}
            >
              <UserPlus size={17} /> مريض جديد
            </button>
          )}
          <button
            type="button"
            aria-pressed={mode === 'existing'}
            onClick={() => {
              setMode('existing');
              setPhone('');
              setSettledPhone('');
              setNotice('');
            }}
          >
            <Users size={17} /> مريض مسجّل
          </button>
        </div>
        <ErrorBox message={error} />
        {mode === 'new' ? (
          <>
            <h3>بيانات المريض</h3>
            <small>الاسم ورقم الهاتف مطلوبان؛ بقية البيانات اختيارية.</small>
            <RegistrationFields
              onPhoneChange={setPhone}
              phoneFeedback={
                matching &&
                (phoneMatches.error ? (
                  <ErrorBox message="تعذّر البحث عن ملفات بهذا الرقم." />
                ) : (
                  !!phoneMatches.value?.length && (
                    <section className="reception-phone-matches" aria-label="ملفات بنفس رقم الهاتف">
                      <p role="status">
                        توجد ملفات مسجّلة بنفس رقم الهاتف. يمكنك اختيار ملف أو متابعة تسجيل مريض
                        جديد.
                      </p>
                      <ul>
                        {phoneMatches.value.map((patient) => (
                          <li className="reception-selection" key={patient.id}>
                            <span>
                              {patient.name} · ملف {num(patient.fileNumber)}
                            </span>
                            <button
                              type="button"
                              className="button secondary"
                              disabled={a.busy}
                              aria-label={`استخدام هذا الملف — ${patient.name}، ملف ${num(patient.fileNumber)}`}
                              onClick={() => {
                                setChosen(patient);
                                setMode('existing');
                                setQuery('');
                                setPhone('');
                                setSettledPhone('');
                                setNotice('');
                              }}
                            >
                              استخدام هذا الملف
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                ))
              }
            />
          </>
        ) : (
          <>
            <Field
              label="ابحث بالاسم أو الهاتف أو رقم الملف"
              value={query}
              maxLength={120}
              onChange={(e) => setQuery(e.target.value)}
            />
            <label className="field">
              <span>المريض المسجّل</span>
              <select
                aria-label="المريض المسجّل"
                required
                value={chosen?.id || ''}
                onChange={(e) => setChosen(patients?.find((p) => p.id === e.target.value))}
              >
                <option value="">اختر المريض</option>
                {chosen && !patients?.some((p) => p.id === chosen.id) && (
                  <option value={chosen.id}>
                    {chosen.name} · ملف {num(chosen.fileNumber)}
                  </option>
                )}
                {patients?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · ملف {num(p.fileNumber)} · {p.phone}
                  </option>
                ))}
              </select>
            </label>
            {chosen && (
              <p className="reception-selection">
                {chosen.name} · ملف {num(chosen.fileNumber)}
                {a.can('patients.manage') && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => a.openPatient?.(chosen.id)}
                  >
                    فتح الملف
                  </button>
                )}
              </p>
            )}
          </>
        )}
        <h3>تفاصيل الحجز</h3>
        <div className="reception-tabs" role="group" aria-label="طريقة الحجز">
          <button
            type="button"
            aria-pressed={bookingMode === 'queue'}
            onClick={() => setBookingMode('queue')}
          >
            دور بالتسلسل
          </button>
          <button
            type="button"
            aria-pressed={bookingMode === 'scheduled'}
            onClick={() => {
              setBookingMode('scheduled');
              setArrived(false);
            }}
          >
            موعد محدد
          </button>
        </div>
        <div className="clinic-form-grid">
          <Field
            label="تاريخ الموعد"
            name="day"
            type="date"
            required
            min={baghdadDay()}
            max={addDays(baghdadDay(), 365)}
            defaultValue={
              selection?.followUp?.requestedDay && selection.followUp.requestedDay >= baghdadDay()
                ? selection.followUp.requestedDay
                : baghdadDay()
            }
          />
          {(clinicOS || scheduled) && (
            <div className="reception-reserved" aria-hidden={scheduled ? undefined : true}>
              <Field
                key={bookingMode}
                label="وقت الموعد"
                name="appointmentTime"
                type="time"
                required={scheduled}
                disabled={!scheduled}
                min={hours?.opensAt}
                max={hours?.closesAt}
              />
            </div>
          )}
          <label className="field">
            <span>نوع الزيارة</span>
            <select
              aria-label="نوع الزيارة"
              name="visitType"
              defaultValue={selection?.followUp ? 'follow_up' : 'initial'}
            >
              <option value="initial">كشف أول</option>
              <option value="follow_up">مراجعة</option>
            </select>
          </label>
          <Field label="ملاحظة الحجز (اختياري)" name="bookingNote" maxLength={1000} />
        </div>
        {!clinicOS && bookingMode === 'queue' && (
          <>
            <small>رقم الدور يُخصّص تلقائياً لكل عيادة ولكل يوم، ولا يعني تسجيل الحضور.</small>
            <label className="clinic-check">
              <input
                type="checkbox"
                checked={arrived}
                onChange={(e) => setArrived(e.target.checked)}
              />{' '}
              حضور مباشر الآن (لليوم الحالي فقط)
            </label>
          </>
        )}
        {(clinicOS || scheduled) && (
          <small className="reception-reserved" aria-hidden={scheduled ? undefined : true}>
            أوقات العمل: {hours?.opensAt || '—'} – {hours?.closesAt || '—'} · الموعد لا يسجّل الحضور
            تلقائياً.
          </small>
        )}
        {selection?.followUp && <p>طلب المتابعة: {selection.followUp.period}</p>}
        {clinicOS && (
          <>
            <div className="clinic-form-grid">
              <Field
                label="سعر الكشفية (د.ع)"
                name="consultationFee"
                type="number"
                min={0}
                max={1_000_000_000}
                step={1}
                placeholder="سعر العيادة الافتراضي"
              />
              <label className="field">
                <span>طريقة الدفع</span>
                <select name="consultationPaymentMethod" defaultValue="cash">
                  <option value="cash">كاش</option>
                  <option value="card">بطاقة</option>
                </select>
              </label>
            </div>
            <small>عند إدخال السعر، تُحفظ طريقة الدفع مع الحجز. يُسجَّل المقبوض من الحسابات.</small>
          </>
        )}
        <div className="reception-footer">
          <div className="clinic-actions">
            <button className="button primary" disabled={a.busy}>
              {mode === 'new' ? 'حفظ المريض وتأكيد الحجز' : 'تأكيد الحجز'}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={a.busy}
              onClick={(e) => {
                e.currentTarget.form?.reset();
                formReset();
              }}
            >
              إلغاء
            </button>
          </div>
          {clinicOS && (
            <div className="clinic-actions" role="group" aria-label="تذكرة الحجز الأخير">
              <button
                type="button"
                className="button secondary"
                disabled={!lastBooking || a.busy}
                onClick={() => openTicket('preview')}
              >
                معاينة
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={!lastBooking || a.busy}
                onClick={() => openTicket('print')}
              >
                طباعة
              </button>
            </div>
          )}
        </div>
        {notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
        {clinicOS && (
          <small className="reception-ticket-note">
            {lastBooking
              ? `تذكرة الدور ${num(lastBooking.number)} · ${lastBooking.patient.name}`
              : 'تتوفر التذكرة بعد تأكيد الحجز.'}
          </small>
        )}
      </form>
    </Panel>
  );
  function formReset() {
    setChosen(undefined);
    setQuery('');
    setPhone('');
    setSettledPhone('');
    setNotice('');
    request.current = null;
    done();
  }
}
