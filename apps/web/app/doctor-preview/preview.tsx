'use client';
import { SystemIcon } from '../components/ui/system-icon';
import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  Clock3,
  FileText,
  FlaskConical,
  Globe,
  HeartPulse,
  LayoutDashboard,
  LockKeyhole,
  Search,
  Stethoscope,
  Users,
} from 'lucide-react';
import styles from './preview.module.css';

const ar = {
  preview: 'معاينة واجهة الطبيب',
  banner: 'بيانات وهمية فقط · هذه معاينة تصميم تفاعلية، والوظائف الطبية لم تُنفّذ بعد.',
  back: 'رجوع للإدارة',
  doctor: 'الطبيب التجريبي',
  specialty: 'مساحة العمل الطبية',
  overview: 'نظرة عامة',
  schedule: 'مواعيد اليوم',
  patients: 'قائمة الانتظار',
  records: 'ملفات المرضى',
  prescriptions: 'الوصفات',
  lab: 'التحاليل',
  planned: 'قريباً',
  hello: 'يوم منظّم، ورعاية أفضل.',
  intro: 'كل ما يحتاجه الطبيب أثناء يوم العمل، في مساحة واحدة.',
  today: 'جدول تجريبي ليوم واحد',
  appointments: 'مواعيد تجريبية',
  waiting: 'بانتظار الطبيب',
  consulting: 'داخل العيادة',
  completed: 'زيارات مكتملة',
  queue: 'المراجعون اليوم',
  queueSub: 'اختر مراجعاً لتشاهد نموذج ملفه',
  all: 'الجميع',
  waitingFilter: 'الانتظار فقط',
  search: 'ابحث في البيانات التجريبية',
  none: 'لا توجد نتائج مطابقة.',
  inVisit: 'داخل العيادة',
  wait: 'بانتظار الطبيب',
  patient: 'مراجع تجريبي',
  years: 'سنة',
  appointment: 'موعد الزيارة',
  record: 'رقم الملف التجريبي',
  visit: 'ملخص الزيارة',
  history: 'الزيارات السابقة',
  vitals: 'المؤشرات الحيوية',
  complaint: 'سبب الزيارة',
  complaintText: 'مساحة لعرض سبب الزيارة الذي يدوّنه الطبيب لاحقاً.',
  notes: 'الملاحظات السريرية',
  notesText:
    'هنا تظهر لاحقاً ملاحظات الطبيب والفحص والخطة العلاجية. لا تُنشأ أو تُحفظ أي سجلات طبية في هذه المعاينة.',
  historyText: 'سيظهر هنا تسلسل الزيارات والملاحظات المصرّح للطبيب بالاطلاع عليها.',
  emptyHistory: 'لا توجد زيارات سريرية فعلية',
  vitalsText: 'قيم وهمية لتوضيح طريقة العرض فقط.',
  pulse: 'النبض',
  temperature: 'الحرارة',
  oxygen: 'تشبع الأوكسجين',
  quick: 'إجراءات الزيارة',
  newRx: 'كتابة وصفة',
  newLab: 'طلب تحليل',
  followup: 'تحديد متابعة',
  notReady: 'مخطط لها · غير مفعّلة',
  day: 'جدول المواعيد',
  time: 'الوقت',
  name: 'المراجع',
  type: 'نوع الزيارة',
  status: 'الحالة',
  checkup: 'زيارة تجريبية',
  followupType: 'متابعة تجريبية',
  view: 'عرض الملف',
  privacy: 'معاينة مخصّصة للأدمن · لا تمنح صلاحيات طبيب أو وصولاً لسجلات طبية.',
  language: 'English',
  gender: ['ذكر', 'أنثى', 'ذكر'],
  unit: 'نموذج تصميم',
};
const en: typeof ar = {
  preview: 'Doctor workspace preview',
  banner:
    'Synthetic data only · Interactive design preview. Clinical functions are not implemented.',
  back: 'Back to administration',
  doctor: 'Demo practitioner',
  specialty: 'Clinical workspace',
  overview: 'Overview',
  schedule: 'Today’s appointments',
  patients: 'Waiting queue',
  records: 'Patient records',
  prescriptions: 'Prescriptions',
  lab: 'Investigations',
  planned: 'Planned',
  hello: 'An organized day. Better care.',
  intro: 'The clinician’s working day, together in one focused workspace.',
  today: 'One-day sample schedule',
  appointments: 'Sample appointments',
  waiting: 'Waiting for doctor',
  consulting: 'In consultation',
  completed: 'Completed visits',
  queue: 'Today’s queue',
  queueSub: 'Select a synthetic patient to explore their sample profile',
  all: 'Everyone',
  waitingFilter: 'Waiting only',
  search: 'Search synthetic records',
  none: 'No matching results.',
  inVisit: 'In consultation',
  wait: 'Waiting',
  patient: 'Demo patient',
  years: 'years',
  appointment: 'Appointment time',
  record: 'Sample record number',
  visit: 'Visit overview',
  history: 'Previous visits',
  vitals: 'Vital signs',
  complaint: 'Reason for visit',
  complaintText:
    'The reason for the visit will appear here when clinical documentation is implemented.',
  notes: 'Clinical notes',
  notesText:
    'The clinician’s findings, notes and plan will appear here. No medical records are created or saved in this preview.',
  historyText: 'The authorized visit and documentation timeline will appear here.',
  emptyHistory: 'No real clinical visits',
  vitalsText: 'Fictional values for layout demonstration only.',
  pulse: 'Pulse',
  temperature: 'Temperature',
  oxygen: 'Oxygen saturation',
  quick: 'Visit actions',
  newRx: 'Write prescription',
  newLab: 'Order investigation',
  followup: 'Schedule follow-up',
  notReady: 'Planned · disabled',
  day: 'Appointment schedule',
  time: 'Time',
  name: 'Patient',
  type: 'Visit type',
  status: 'Status',
  checkup: 'Sample consultation',
  followupType: 'Sample follow-up',
  view: 'View profile',
  privacy: 'Admin-only preview · This grants no doctor privileges or access to medical records.',
  language: 'العربية',
  gender: ['Male', 'Female', 'Male'],
  unit: 'DESIGN PREVIEW',
};
// Deliberately independent of clinical APIs. Never replace these with real records here.
const samples = [
  { id: '01', age: 36, time: '09:00', status: 'consulting', kind: 'checkup' },
  { id: '02', age: 29, time: '09:30', status: 'waiting', kind: 'followupType' },
  { id: '03', age: 48, time: '10:00', status: 'waiting', kind: 'checkup' },
] as const;

export default function DoctorPreview() {
  const [locale, setLocale] = useState<'ar' | 'en'>('ar');
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState('01');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'visit' | 'history' | 'vitals'>('visit');
  const t = locale === 'ar' ? ar : en;
  const Back = locale === 'ar' ? ArrowRight : ArrowLeft;
  useEffect(() => {
    setReady(true);
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  }, [locale]);
  const patient = samples.find((p) => p.id === selected)!;
  const rows = samples.filter(
    (p) =>
      (filter === 'all' || p.status === 'waiting') &&
      `${t.patient} ${p.id}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-IQ' : 'en-GB', {
    dateStyle: 'full',
    timeZone: 'Asia/Baghdad',
  }).format(new Date());
  function select(id: string) {
    setSelected(id);
    setTab('visit');
  }
  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar}>
        <a href="/" className={styles.brand}>
          <SystemIcon />
          <b dir="ltr">ClinicOS</b>
        </a>
        <div className={styles.doctor}>
          <div className={styles.avatar}>
            <Stethoscope size={26} />
          </div>
          <b>{t.doctor}</b>
          <small>{t.specialty}</small>
          <span className={styles.previewTag}>{t.unit}</span>
        </div>
        <nav aria-label={t.specialty}>
          <a href="#doctor-overview" className={styles.active}>
            <LayoutDashboard size={19} />
            {t.overview}
          </a>
          <a href="#sample-schedule">
            <CalendarDays size={19} />
            {t.schedule}
            <span>3</span>
          </a>
          <a href="#sample-queue">
            <Users size={19} />
            {t.patients}
          </a>
          {[
            { title: t.records, icon: FileText },
            { title: t.prescriptions, icon: Stethoscope },
            { title: t.lab, icon: FlaskConical },
          ].map((item) => (
            <div className={styles.disabledNav} key={item.title}>
              <item.icon size={19} />
              {item.title}
              <small>{t.planned}</small>
            </div>
          ))}
        </nav>
        <div className={styles.sideFoot}>
          <LockKeyhole size={17} />
          <p>{t.privacy}</p>
        </div>
        <a className={styles.back} href="/workspace">
          <Back size={17} />
          {t.back}
        </a>
      </aside>
      <div className={styles.workspace}>
        <header className={styles.header}>
          <span>
            <Stethoscope size={18} />
            {t.preview}
          </span>
          <button disabled={!ready} onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}>
            <Globe size={16} />
            {t.language}
          </button>
        </header>
        <div className={styles.banner}>
          <span>●</span>
          {t.banner}
        </div>
        <main id="doctor-overview" className={styles.main}>
          <section className={styles.heading}>
            <div>
              <span className={styles.eyebrow}>{t.specialty}</span>
              <h1>{t.hello}</h1>
              <p>{t.intro}</p>
            </div>
            <div className={styles.date}>
              <CalendarDays size={18} />
              <div>
                <b>{date}</b>
                <small>{t.today}</small>
              </div>
            </div>
          </section>
          <section className={styles.stats} aria-label={t.overview}>
            {[
              { label: t.appointments, value: samples.length, icon: CalendarDays, color: 'green' },
              {
                label: t.waiting,
                value: samples.filter((p) => p.status === 'waiting').length,
                icon: Clock3,
                color: 'amber',
              },
              {
                label: t.consulting,
                value: samples.filter((p) => p.status === 'consulting').length,
                icon: Stethoscope,
                color: 'blue',
              },
              { label: t.completed, value: 0, icon: Check, color: 'purple' },
            ].map((s) => (
              <article key={s.label}>
                <span className={`${styles.statIcon} ${styles[s.color]}`}>
                  <s.icon size={20} />
                </span>
                <div>
                  <small>{s.label}</small>
                  <strong>{new Intl.NumberFormat(locale).format(s.value)}</strong>
                </div>
              </article>
            ))}
          </section>
          <div className={styles.clinicalGrid}>
            <section id="sample-queue" className={styles.queue}>
              <div className={styles.sectionHead}>
                <h2>{t.queue}</h2>
                <span className={styles.count}>3</span>
              </div>
              <p>{t.queueSub}</p>
              <label className={styles.search}>
                <Search size={17} />
                <input
                  dir="auto"
                  disabled={!ready}
                  aria-label={t.search}
                  placeholder={t.search}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <div className={styles.filters}>
                {['all', 'waiting'].map((f) => (
                  <button
                    key={f}
                    disabled={!ready}
                    aria-pressed={filter === f}
                    className={filter === f ? styles.selectedFilter : ''}
                    onClick={() => setFilter(f)}
                  >
                    {f === 'all' ? t.all : t.waitingFilter}
                  </button>
                ))}
              </div>
              <div className={styles.queueList}>
                {rows.map((p, i) => (
                  <button
                    className={selected === p.id ? styles.selectedPatient : ''}
                    key={p.id}
                    disabled={!ready}
                    aria-pressed={selected === p.id}
                    onClick={() => select(p.id)}
                  >
                    <span className={styles.patientAvatar}>{p.id}</span>
                    <span className={styles.queueText}>
                      <b>
                        {t.patient} {p.id}
                      </b>
                      <small>
                        {p.age} {t.years} · {t.gender[Number(p.id) - 1]}
                      </small>
                      <span
                        className={p.status === 'consulting' ? styles.consulting : styles.waiting}
                      >
                        {p.status === 'consulting' ? t.inVisit : t.wait}
                      </span>
                    </span>
                    <span className={styles.queueTime} dir="ltr">
                      {p.time}
                    </span>
                  </button>
                ))}
              </div>
              {!rows.length && (
                <p className={styles.empty} role="status">
                  {t.none}
                </p>
              )}
            </section>
            <section className={styles.profile} aria-label={t.visit}>
              <div className={styles.patientHead}>
                <div className={styles.largeAvatar}>{patient.id}</div>
                <div>
                  <span className={styles.eyebrow}>{t.unit}</span>
                  <h2>
                    {t.patient} {patient.id}
                  </h2>
                  <p>
                    {patient.age} {t.years} · {t.gender[Number(patient.id) - 1]}
                  </p>
                </div>
                <span
                  className={patient.status === 'consulting' ? styles.consulting : styles.waiting}
                >
                  {patient.status === 'consulting' ? t.inVisit : t.wait}
                </span>
              </div>
              <div className={styles.patientMeta}>
                <div>
                  <small>{t.record}</small>
                  <b dir="ltr">DEMO-{patient.id}</b>
                </div>
                <div>
                  <small>{t.appointment}</small>
                  <b dir="ltr">{patient.time}</b>
                </div>
                <div>
                  <small>{t.type}</small>
                  <b>{t[patient.kind]}</b>
                </div>
              </div>
              <div role="tablist" aria-label={t.visit} className={styles.tabs}>
                {(['visit', 'history', 'vitals'] as const).map((v) => (
                  <button
                    key={v}
                    id={`tab-${v}`}
                    disabled={!ready}
                    role="tab"
                    aria-selected={tab === v}
                    aria-controls="doctor-panel"
                    onClick={() => setTab(v)}
                  >
                    {t[v]}
                  </button>
                ))}
              </div>
              <div
                id="doctor-panel"
                role="tabpanel"
                aria-labelledby={`tab-${tab}`}
                className={styles.tabPanel}
              >
                {tab === 'visit' && (
                  <>
                    <div className={styles.complaint}>
                      <h3>
                        <FileText size={17} />
                        {t.complaint}
                      </h3>
                      <p>{t.complaintText}</p>
                    </div>
                    <div className={styles.notes}>
                      <span className={styles.eyebrow}>{t.planned}</span>
                      <h3>{t.notes}</h3>
                      <p>{t.notesText}</p>
                      <div className={styles.noteLines} aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </div>
                    </div>
                  </>
                )}
                {tab === 'history' && (
                  <div className={styles.emptyPanel}>
                    <Clock3 size={33} />
                    <h3>{t.emptyHistory}</h3>
                    <p>{t.historyText}</p>
                  </div>
                )}
                {tab === 'vitals' && (
                  <>
                    <p>{t.vitalsText}</p>
                    <div className={styles.vitals}>
                      {[
                        { label: t.pulse, value: '74', unit: 'bpm' },
                        { label: t.temperature, value: '36.8', unit: '°C' },
                        { label: t.oxygen, value: '98', unit: '%' },
                      ].map((v) => (
                        <div key={v.label}>
                          <HeartPulse size={18} />
                          <small>{v.label}</small>
                          <b dir="ltr">
                            {v.value} <span>{v.unit}</span>
                          </b>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
              <div className={styles.actions}>
                <div>
                  <h3>{t.quick}</h3>
                  <small>{t.notReady}</small>
                </div>
                {[
                  { label: t.newRx, icon: FileText },
                  { label: t.newLab, icon: FlaskConical },
                  { label: t.followup, icon: CalendarDays },
                ].map((a) => (
                  <button disabled title={t.notReady} key={a.label}>
                    <a.icon size={16} />
                    {a.label}
                  </button>
                ))}
              </div>
            </section>
          </div>
          <section id="sample-schedule" className={styles.schedule}>
            <div className={styles.sectionHead}>
              <h2>{t.day}</h2>
              <small>{t.unit}</small>
            </div>
            <div className={styles.tableScroll}>
              <table>
                <thead>
                  <tr>
                    <th>{t.time}</th>
                    <th>{t.name}</th>
                    <th>{t.type}</th>
                    <th>{t.status}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {samples.map((p) => (
                    <tr key={p.id}>
                      <td dir="ltr">{p.time}</td>
                      <td>
                        <b>
                          {t.patient} {p.id}
                        </b>
                      </td>
                      <td>{t[p.kind]}</td>
                      <td>
                        <span
                          className={p.status === 'consulting' ? styles.consulting : styles.waiting}
                        >
                          {p.status === 'consulting' ? t.inVisit : t.wait}
                        </span>
                      </td>
                      <td>
                        <button
                          disabled={!ready}
                          onClick={() => {
                            select(p.id);
                            document
                              .getElementById('sample-queue')
                              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }}
                        >
                          {t.view}
                          <ChevronLeft size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <footer className={styles.footer}>
            <b dir="ltr">
              <SystemIcon />
              ClinicOS
            </b>
            <span>{t.privacy}</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
