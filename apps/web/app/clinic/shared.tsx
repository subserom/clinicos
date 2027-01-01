'use client';
import { useEffect, useState, type ReactNode, type InputHTMLAttributes } from 'react';
import { baghdadDay } from '../../../../packages/config/src/clinic-time';
export { baghdadDay, addDays } from '../../../../packages/config/src/clinic-time';
export type Api = <T>(
  path: string,
  body?: unknown,
  method?: string,
  signal?: AbortSignal,
) => Promise<T>;
export type Patient = {
  id: string;
  fileNumber: number;
  name: string;
  phone: string;
  birthDate: string | null;
  ageValue?: number | null;
  ageUnit?: string | null;
  ageRecordedOn?: string | null;
  maritalStatus?: string | null;
  occupation?: string | null;
  registrationNotes?: string;
  sex: string;
  address: string;
  createdAt: string;
  totalVisits?: number;
  allergyStatus?: string;
  allergies?: string;
  chronicConditions?: string;
  currentMedications?: string;
  bookings?: { id: string; day: string; number: number; status: string }[];
  visits?: VisitRow[];
  attachments?: Attachment[];
};
export type Attachment = { id: string; filename: string; mime: string; createdAt: string };
export type QueueRow = {
  clinicLogo?: string;
  id: string;
  patientId: string;
  patient: Patient;
  day: string;
  number: number;
  status: string;
  appointmentTime?: string | null;
  visitType?: string;
  bookingNote?: string;
  arrivedAt: string | null;
  calledAt?: string | null;
  visit: { id: string; completedAt: string | null } | null;
};
export type QueueData = {
  day: string;
  rows: QueueRow[];
  current: QueueRow | null;
  next: QueueRow | null;
  nextNumber: number;
  capacity: number;
};
export type FollowUp = {
  id: string;
  patientId: string;
  patient: Patient;
  period: string;
  requestedDay: string | null;
};
export type VisitRow = {
  id: string;
  patient: Patient;
  createdAt: string;
  completedAt: string | null;
  completedDay: string | null;
  reason: string;
  diagnosis: string;
  prescription?: string;
  version: number;
  queue?: { day: string; number: number };
};
export type Material = {
  itemId: string;
  quantity: number;
  unitCost?: number;
  item?: { name: string };
};
export type Draft = {
  reason: string;
  examination: string;
  diagnosis: string;
  plan: string;
  prescription: string;
  followUpPeriod: string;
  followUpDay: string | null;
  materials: Material[];
};
export type Profile = {
  clinicName?: string;
  name?: string;
  branchName?: string;
  doctorName: string;
  specialty: string;
  address: string;
  phone: string;
  logo: string;
  workdays: number[];
  opensAt: string;
  closesAt: string;
  holidays: string[];
  capacity: number;
  latePriority: string;
  waitingAlertMinutes?: number;
  debtAlertDays?: number;
  defaultFee: number;
  services: { name: string; price: number }[];
  printFooter: string;
  version: number;
};
export type Visit = VisitRow &
  Draft & {
    mentalHealth?: boolean;
    medicalForm?: { id: string; template: { builtInKey: string | null } } | null;
    doctorName: string;
    fee?: number;
    discount?: number;
    payments?: Payment[];
    updatedAt: string;
    health: {
      allergyStatus: string;
      allergies: string;
      chronicConditions: string;
      currentMedications: string;
    };
    previousCompletedCount?: number;
    previous: { id: string; completedAt: string; diagnosis: string; plan: string } | null;
    corrections: {
      id: string;
      doctorId: string;
      doctorName: string;
      text: string;
      createdAt: string;
    }[];
    clinic: Profile;
  };
export type Payment = {
  id: string;
  amount: number;
  receivedOn: string;
  method: string;
  createdAt: string;
  organizationId?: string;
  branchId?: string;
  visit?: {
    id: string;
    patient: Patient;
    queue?: Pick<QueueRow, 'id' | 'day' | 'number' | 'appointmentTime'>;
  };
};
export type Expense = {
  id: string;
  description: string;
  category: string;
  amount: number;
  dueOn: string;
  employeeId: string | null;
  month: string | null;
  payments: { id: string; amount: number; paidOn: string }[];
};
export type Stock = {
  id: string;
  name: string;
  quantity: number;
  unitCost: number;
  lowThreshold: number;
  expiresOn: string | null;
};
export type Finance = {
  received: number;
  paid: number;
  net: number;
  patientDebt: number;
  clinicDebt: number;
  payments: Payment[];
  shift?: { method: string; amount: number }[];
  expenses: Expense[];
  visits: (VisitRow & {
    fee: number;
    discount: number;
    payments: { amount: number }[];
    queue: Pick<QueueRow, 'id' | 'day' | 'number' | 'appointmentTime'> & {
      consultationPaymentMethod: string | null;
    };
    materials: Material[];
  })[];
  inventory: Stock[];
  staff: { id: string; name: string }[];
  clinic: Profile;
};
export type Screen =
  | 'overview'
  | 'work'
  | 'patients'
  | 'queue'
  | 'visits'
  | 'accounts'
  | 'reports'
  | 'surgeries'
  | 'notifications'
  | 'settings';
export type Actions = {
  api: Api;
  tick: number;
  run: <T>(work: () => Promise<T>) => Promise<T | undefined>;
  busy: boolean;
  go: (screen: Screen) => void;
  openVisit: (id: string, result?: { resultId: string; noticeId?: string }) => void;
  viewResultInWorkbench?: boolean;
  openPatient?: (id: string) => void;
  book: (patient?: Patient, followUp?: FollowUp) => void;
  can: (permission: string) => boolean;
};
const numberFormat = new Intl.NumberFormat('ar-IQ');
const dateFormat = new Intl.DateTimeFormat('ar-IQ', {
  dateStyle: 'medium',
  timeZone: 'Asia/Baghdad',
});
export const num = (value: number) => numberFormat.format(value);
export const money = (value: number) => `${num(value)} د.ع`;
export const date = (value: string) =>
  dateFormat.format(new Date(value.length === 10 ? value + 'T12:00:00+03:00' : value));
export const statuses: Record<string, string> = {
  booked: 'بانتظار الحضور',
  arrived: 'بانتظار الكشف',
  called: 'تم النداء',
  in_progress: 'قيد الكشف',
  completed: 'مكتمل',
  cancelled: 'ملغي',
  no_show: 'لم يحضر',
};
export const categories: Record<string, string> = {
  rent: 'الإيجار',
  electricity: 'الكهرباء',
  generator: 'المولدة',
  internet: 'الإنترنت',
  maintenance: 'الصيانة والأدوات',
  supplies: 'المستلزمات',
  medicine: 'الأدوية',
  salary: 'الرواتب',
  other: 'أخرى',
};
export function describeError(error: unknown): string {
  const status = (error as { status?: number })?.status;
  const message = error instanceof Error ? error.message : '';
  const messages: Record<string, string> = {
    'احفظ النموذج والوصفة والطلبات المعلقة قبل مغادرة الزيارة.':
      'احفظ النموذج والوصفة والطلبات المعلقة قبل مغادرة الزيارة.',
    'Attachment too large': 'حجم المرفق يتجاوز ٥ ميبيبايت؛ اختر ملفاً أصغر.',
    'Restricted result files are not supported': 'هذا سجل مقيّد؛ احفظ النتيجة النصية بدون ملف.',
    'Invalid scoped attachment': 'الملف لا يخص نفس المريض والعيادة؛ اختر مرفقاً متاحاً من القائمة.',
    'Invalid or stale order transition':
      'حالة الطلب تغيّرت؛ حدّثها وراجع التعديل قبل إعادة المحاولة.',
    'Only current draft orders can be edited':
      'يمكن تعديل مسودة الطلب الحالية فقط؛ حدّث الحالة قبل المحاولة.',
    'Prescription changed; reload':
      'تغيّرت الوصفة في نافذة أخرى؛ احتفظ بتعديلاتك وراجع النسخة المحفوظة.',

    'Invalid medical form schema': 'تعذر حفظ القالب: راجع أسماء الحقول والخيارات والحقول المطلوبة.',
    'احفظ النموذج الطبي قبل مغادرة الزيارة.': 'احفظ النموذج الطبي قبل مغادرة الزيارة.',
    'Invalid medical form answers': 'تحقق من قيم النموذج الطبي والحقول المطلوبة قبل الإكمال.',
    'Form changed, completed or uses legacy compatibility; reload':
      'تغيّر النموذج أو اكتملت الزيارة. احتفظ بتعديلاتك وراجع النسخة المحفوظة قبل إعادة التحميل.',
    'Medical form assignment is not available': 'هذا النموذج غير متاح لحسابك أو اختصاص العيادة.',
    'Clinic is closed': 'العيادة مغلقة بهذا اليوم. اختر يوم دوام آخر.',
    'Daily capacity reached': 'اكتملت سعة هذا اليوم. اختر يوماً آخر.',
    'Complete the current visit first': 'أكمل الكشف الحالي قبل نداء مريض آخر.',
    'Draft changed; reload': 'تغيّرت المسودة بنافذة أخرى. افتح الزيارة مجدداً قبل التعديل.',
    'Settings changed; reload': 'تغيّرت الإعدادات. حدّث الصفحة قبل الحفظ.',
    'Insufficient or expired stock':
      'كمية المواد غير كافية أو صلاحيتها منتهية. لم يتم إنهاء الزيارة أو خصم أي مادة.',
    'Visit is empty': 'اكتب سبب الزيارة أو التشخيص قبل الإنهاء.',
    'Payment exceeds balance or visit is incomplete': 'تحقق من إكمال الزيارة والمبلغ المتبقي.',
    'Payment exceeds expense balance': 'المبلغ أعلى من المتبقي على المصروف.',
    'Purchase already recorded': 'هذا الشراء مسجّل مسبقاً. حدّث القائمة.',
    'Discount exceeds unpaid balance': 'الخصم يتجاوز المبلغ المتاح.',
    'Invalid booking day': 'اختر يوماً متاحاً من اليوم إلى سنة قادمة.',
    'Retry key reused': 'تم استخدام معرّف هذه العملية مسبقاً بمعلومات مختلفة.',
  };
  return (
    messages[message] ||
    (
      {
        400: 'تحقق من الحقول والتواريخ المدخلة.',
        401: 'انتهت الجلسة. ارجع لتسجيل الدخول.',
        403: 'ليست لديك صلاحية لهذا الإجراء.',
        404: 'السجل غير موجود ضمن هذه العيادة.',
        409: 'تعارض مع سجل موجود. حدّث البيانات وحاول مجدداً.',
        429: 'طلبات كثيرة. انتظر قليلاً وحاول مجدداً.',
      } as Record<number, string>
    )[status || 0] ||
    'تعذّر الاتصال أو حفظ العملية. لم يتم تأكيد الحفظ؛ حاول مجدداً.'
  );
}
// Suppress outdated rows immediately while coalescing keystrokes into one lookup.
export function useSearchReady(query: string) {
  const [settled, setSettled] = useState(query);
  useEffect(() => {
    if (!query) {
      setSettled('');
      return;
    }
    const timer = setTimeout(() => setSettled(query), 200);
    return () => clearTimeout(timer);
  }, [query]);
  return !query || settled === query;
}
export function useLoad<T>(api: Api, path: string, tick: number = 0, keepKey = path) {
  const [loaded, setLoaded] = useState<{ path: string; key: string; value: T }>();
  const [error, setError] = useState('');
  useEffect(() => {
    setError('');
    if (!path) return;
    const controller = new AbortController();
    void api<T>(path, undefined, undefined, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setLoaded({ path, key: keepKey, value });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(describeError(e));
      });
    return () => controller.abort();
  }, [api, path, tick, keepKey]);
  return {
    value: loaded?.key === keepKey ? loaded.value : undefined,
    error,
    loading: loaded?.path !== path && !error,
  };
}
export function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        dir={!props.type || props.type === 'text' || props.type === 'search' ? 'auto' : undefined}
        {...props}
      />
    </label>
  );
}
export function Panel({
  title,
  children,
  action,
  tone,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  tone?: 'teal' | 'green' | 'orange' | 'red' | 'gold' | 'blue';
}) {
  return (
    <section className="clinic-card" data-tone={tone}>
      {title && (
        <div className="card-heading">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function ErrorBox({ message }: { message?: string }) {
  return message ? (
    <p className="notice error" role="alert">
      {message}
    </p>
  ) : null;
}
export function Empty() {
  return <p className="clinic-empty">لا توجد سجلات مطابقة بعد.</p>;
}
export function Status({ value }: { value: string }) {
  return <span className={`queue-status status-${value}`}>{statuses[value] || value}</span>;
}
export function Pages({
  page,
  setPage,
  count,
}: {
  page: number;
  setPage: (n: number) => void;
  count: number;
}) {
  return (
    <div className="pagination">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>
        السابق
      </button>
      <span>الصفحة {num(page)}</span>
      <button disabled={count < 50} onClick={() => setPage(page + 1)}>
        التالي
      </button>
    </div>
  );
}
export function Age({ patient }: { patient: Patient }) {
  if (patient.ageValue != null)
    return (
      <span title={patient.ageRecordedOn ? `العمر المسجّل في ${patient.ageRecordedOn}` : undefined}>
        {num(patient.ageValue)} {patient.ageUnit === 'months' ? 'شهر' : 'سنة'}
      </span>
    );
  if (!patient.birthDate) return <>العمر غير مسجّل</>;
  const today = baghdadDay();
  let age = Number(today.slice(0, 4)) - Number(patient.birthDate.slice(0, 4));
  if (today.slice(5) < patient.birthDate.slice(5)) age--;
  return <>{num(age)} سنة</>;
}
