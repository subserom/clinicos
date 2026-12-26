'use client';
import SpecialtyOptions from '../components/ui/specialty-options';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Home, Building2, Users, CreditCard, History, Settings, Plus, X, Menu } from 'lucide-react';
import {
  systems,
  labLabels,
  periodEnd,
  periodSchema,
  defaultConfig,
} from '../../../../packages/contracts/src/platform';
import { ar } from '../../../../packages/localization/src';
import { vetText } from '../../../../packages/localization/src/vet';
import { vetClinicTypes, vetPermissions, vetSystem } from '../../../../packages/contracts/src/vet';
import { permissions } from '../../../../packages/contracts/src';
import { baghdadDay } from '../../../../packages/config/src/clinic-time';
import { SystemIcon } from '../components/ui/system-icon';
import PasswordChange from '../components/ui/password-change';
import DataExport from '../components/ui/data-export';
import WorkspaceSidebar from '../components/ui/workspace-sidebar';
import WorkspaceHeading from '../components/ui/workspace-heading';
type Entity = {
  id: string;
  name: string;
  system: string;
  phone: string;
  governorate: string;
  accessEnabled: boolean;
  labSpecialties: string[];
  specialty: string;
  state: string;
  ownerAccount: { id: string; name: string; username: string } | null;
  periods: Period[];
  receipts: Receipt[];
  suggestedStart: string;
};
type Period = {
  id: string;
  planName: string;
  kind: string;
  trial: boolean;
  startsOn: string;
  endsOn: string | null;
  price: number;
  paid: number;
  remaining: number;
};
type Receipt = { id: string; periodId: string; amount: number; receivedOn: string; method: string };
type Account = {
  id: string;
  userId: string;
  labScopes: string[];
  user: { id: string; name: string; username: string; active: boolean; lastLoginAt: string | null };
  organization: { id: string; name: string; system: string; labSpecialties: string[] };
  role: { permissions: string[] };
};
type Event = {
  organizationName?: string;
  id: string;
  actorName: string;
  organizationId: string | null;
  action: string;
  before: unknown;
  after: unknown;
  createdAt: string;
};
type Config = typeof defaultConfig;
const amounts = new Intl.NumberFormat('ar-IQ', { maximumFractionDigits: 0 });
const calendar = new Intl.DateTimeFormat('ar-IQ', {
  timeZone: 'Asia/Baghdad',
  dateStyle: 'medium',
});
const timestamp = new Intl.DateTimeFormat('ar-IQ', {
  timeZone: 'Asia/Baghdad',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const money = (v: number) => amounts.format(v) + ' د.ع';
const date = (v: string | null) =>
  v
    ? (v.length > 10 ? timestamp : calendar).format(
        new Date(v.length === 10 ? v + 'T12:00:00Z' : v),
      )
    : 'بدون انتهاء';
const states: Record<string, string> = {
  active: 'نشط',
  trial: 'تجربة',
  expired: 'منتهي',
  none: 'بدون اشتراك',
  scheduled: 'مجدول',
};
const actions: Record<string, string> = {
  'entity.created': 'إضافة جهة',
  'entity.updated': 'تعديل بيانات جهة',
  'access.updated': 'تغيير الوصول',
  'subscription.created': 'إنشاء اشتراك',
  'subscription.renewed': 'تجديد الاشتراك',
  'subscription.closed': 'إنهاء الفترة المجانية المفتوحة عند التجديد',
  'payment.recorded': 'تسجيل دفعة',
  'permissions.updated': 'تعديل حساب وصلاحيات',
  'account.created': 'إنشاء حساب مسؤول',
  'password.reset': 'إعادة تعيين كلمة المرور',
  'password.changed': 'تغيير كلمة المرور',
  'sessions.revoked': 'إنهاء الجلسات',
  'platform.data.exported': 'تصدير بيانات المنصة',
  'settings.updated': 'تعديل الإعدادات',
};
const tabs = [
  ['overview', 'نظرة عامة', Home],
  ['entities', 'الجهات المشتركة', Building2],
  ['accounts', 'الحسابات والصلاحيات', Users],
  ['billing', 'الاشتراكات والتحصيل', CreditCard],
  ['events', 'سجل النشاط', History],
  ['settings', 'الإعدادات', Settings],
] as const;
async function api<T = any>(
  path: string,
  body?: unknown,
  method?: string,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch('/api/platform/' + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: body ? { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
      : AbortSignal.timeout(20000),
  });
  if (!res.ok)
    throw Error(
      res.status === 409
        ? 'تعارض: تحقق من التواريخ أو المبلغ أو حدّث البيانات.'
        : res.status === 400
          ? 'تحقق من الحقول والتواريخ والصلاحيات المدخلة.'
          : res.status === 401
            ? 'انتهت الجلسة؛ سجّل دخولك من جديد.'
            : res.status === 403
              ? 'لا تملك صلاحية تنفيذ هذا الإجراء.'
              : 'تعذّر إكمال العملية. حاول مجدداً.',
    );
  return res.json();
}
function Button({
  children,
  onClick,
  secondary = false,
  danger = false,
  disabled = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  secondary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={'ui-button' + (secondary ? ' secondary' : '') + (danger ? ' danger' : '')}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function Badge({ value }: { value: string }) {
  return (
    <span
      className={
        'badge ' +
        (['expired', 'stopped'].includes(value)
          ? 'danger'
          : ['trial', 'scheduled', 'none'].includes(value)
            ? 'warning'
            : '')
      }
    >
      {value === 'stopped' ? 'موقوف' : states[value] || value}
    </span>
  );
}
function Field({
  label,
  name,
  type = 'text',
  value,
  required = true,
  min,
  max,
  onChange,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number;
  required?: boolean;
  min?: number;
  max?: number;
  onChange?: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        dir={type === 'text' || type === 'search' ? 'auto' : undefined}
        defaultValue={value}
        required={required}
        min={min}
        max={max}
        minLength={type === 'password' ? 4 : undefined}
        maxLength={type === 'password' ? 12 : undefined}
        autoComplete={type === 'password' ? 'new-password' : undefined}
        onChange={(e) => onChange?.(e.target.value)}
      />
    </label>
  );
}
function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="ui-dialog"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon-button" aria-label="إغلاق" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
function LabChecks({
  allowed = Object.keys(labLabels),
  selected = [],
}: {
  allowed?: string[];
  selected?: string[];
}) {
  return (
    <fieldset>
      <legend>اختصاصات LabOS</legend>
      {Object.entries(labLabels)
        .filter(([key]) => allowed.includes(key))
        .map(([key, label]) => (
          <label className="check" key={key}>
            <input type="checkbox" name="lab" value={key} defaultChecked={selected.includes(key)} />
            {label}
          </label>
        ))}
    </fieldset>
  );
}
function PeriodFields({
  config,
  system,
  start,
}: {
  config: Config;
  system: string;
  start: string;
}) {
  const plan = config.plans.find((p) => p.system === system) || config.plans[0];
  const [kind, setKind] = useState('monthly'),
    [startsOn, setStart] = useState(start),
    [endsOn, setEnd] = useState(''),
    [days, setDays] = useState(config.trialDays),
    [price, setPrice] = useState(plan.monthly),
    [paid, setPaid] = useState(0),
    [trial, setTrial] = useState(false),
    [planName, setPlan] = useState(plan.name);
  useEffect(() => {
    const p = config.plans.find((p) => p.system === system) || config.plans[0];
    setPlan(p.name);
    setPrice(kind === 'free' ? 0 : p[kind as 'monthly'] || 0);
  }, [system]);
  const parsed = periodSchema.safeParse({
    kind,
    startsOn,
    endsOn: kind === 'free' ? endsOn || null : undefined,
    days,
    price,
    paid,
    trial,
    planName,
    requestKey: '00000000-0000-4000-8000-000000000000',
  });
  const end = parsed.success ? periodEnd(parsed.data) : null;
  return (
    <>
      <div className="form-grid">
        <label>
          الباقة
          <select
            name="planName"
            value={planName}
            onChange={(e) => {
              setPlan(e.target.value);
              const p = config.plans.find((p) => p.system === system && p.name === e.target.value);
              if (p) setPrice(kind === 'free' ? 0 : p[kind as 'monthly'] || 0);
            }}
          >
            {config.plans
              .filter((p) => p.system === system)
              .map((p) => (
                <option key={p.name}>{p.name}</option>
              ))}
          </select>
        </label>
        <label>
          نوع الفترة
          <select
            name="kind"
            value={kind}
            onChange={(e) => {
              const k = e.target.value;
              setKind(k);
              setPrice(
                k === 'free'
                  ? 0
                  : (config.plans.find((p) => p.name === planName && p.system === system) as any)?.[
                      k
                    ] || 0,
              );
              if (k === 'free') setPaid(0);
            }}
          >
            <option value="free">مجاني</option>
            <option value="weekly">أسبوعي</option>
            <option value="monthly">شهري</option>
            <option value="yearly">سنوي</option>
            <option value="custom">مدة مخصّصة</option>
          </select>
        </label>
        <label>
          تاريخ البدء
          <input
            type="date"
            name="startsOn"
            value={startsOn}
            onChange={(e) => setStart(e.target.value)}
            required
          />
        </label>
        {kind === 'free' ? (
          <label>
            تاريخ الانتهاء — اختياري
            <input
              type="date"
              name="endsOn"
              value={endsOn}
              min={startsOn}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        ) : (
          <label>
            تاريخ الانتهاء
            <input type="date" value={end || ''} readOnly aria-label="تاريخ الانتهاء المحسوب" />
          </label>
        )}
        {kind === 'custom' && (
          <label>
            عدد الأيام
            <input
              name="days"
              type="number"
              min="1"
              max="3660"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              required
            />
          </label>
        )}
        <label>
          السعر النهائي لهذه الفترة — د.ع
          <input
            name="price"
            type="number"
            min="0"
            max="2000000000"
            value={price}
            readOnly={kind === 'free'}
            onChange={(e) => setPrice(Number(e.target.value))}
            required
          />
        </label>
        <label>
          المدفوع الآن — د.ع
          <input
            name="paid"
            type="number"
            min="0"
            max={price}
            value={paid}
            readOnly={kind === 'free'}
            onChange={(e) => setPaid(Number(e.target.value))}
            required
          />
        </label>
        <label>
          طريقة الدفع
          <select aria-label="طريقة الدفع" name="method">
            {config.methods.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <Field label="تاريخ استلام الدفعة" name="receivedOn" type="date" value={baghdadDay()} />
      </div>
      <label className="check">
        <input
          type="checkbox"
          name="trial"
          checked={trial}
          onChange={(e) => {
            setTrial(e.target.checked);
            if (e.target.checked) {
              setKind('custom');
              setDays(config.trialDays);
              setPrice(0);
              setPaid(0);
            }
          }}
        />
        فترة تجربة مستقلة — المدة الافتراضية {config.trialDays} أيام
      </label>
      <div className="preview-summary" aria-label="ملخص الاشتراك">
        <b>مراجعة قبل الحفظ</b>
        <span>
          البدء: {date(startsOn)} | الانتهاء:{' '}
          {kind === 'free' && !endsOn ? 'بدون انتهاء' : end ? date(end) : 'راجع التواريخ'}
        </span>
        <span>
          السعر: {money(price)} | المدفوع: {money(paid)} | المتبقي: {money(price - paid)}
        </span>
        {!parsed.success && <span className="ui-error">راجع المبلغ أو الأيام والتواريخ</span>}
      </div>
    </>
  );
}
function periodData(f: FormData, key: string) {
  return {
    planName: String(f.get('planName')),
    kind: String(f.get('kind')),
    trial: f.has('trial'),
    startsOn: String(f.get('startsOn')),
    ...(f.get('kind') === 'free' ? { endsOn: f.get('endsOn') || null } : {}),
    ...(f.get('kind') === 'custom' ? { days: Number(f.get('days')) } : {}),
    price: Number(f.get('price')),
    paid: Number(f.get('paid')),
    receivedOn: String(f.get('receivedOn')),
    method: String(f.get('method')),
    requestKey: key,
  };
}
export default function Owner({ name }: { name: string }) {
  const [tab, setTab] = useState('overview'),
    [mobile, setMobile] = useState(false),
    [settingsTab, setSettingsTab] = useState('platform'),
    [entities, setEntities] = useState<Entity[]>([]),
    [total, setTotal] = useState(0),
    [accounts, setAccounts] = useState<Account[]>([]),
    [events, setEvents] = useState<Event[]>([]),
    [overview, setOverview] = useState<any>(null),
    [config, setConfig] = useState<Config>(defaultConfig),
    [sessions, setSessions] = useState<any[]>([]),
    [search, setSearch] = useState(''),
    [system, setSystem] = useState(''),
    [status, setStatus] = useState(''),
    [actionFilter, setAction] = useState(''),
    [from, setFrom] = useState(''),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState(''),
    [selectedAccount, setSelectedAccount] = useState(''),
    [selectedEvent, setSelectedEvent] = useState<Event | null>(null),
    [modal, setModal] = useState(''),
    [formSystem, setFormSystem] = useState('ClinicOS'),
    [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [busy, setBusy] = useState(false),
    [secret, setSecret] = useState('');
  const [receiptPeriod, setReceiptPeriod] = useState(''),
    [accountOrg, setAccountOrg] = useState('');
  const pending = useRef(false),
    requestKey = useRef('');
  const entity = entities.find((v) => v.id === selected) || entities[0],
    account = accounts.find((v) => v.id === selectedAccount) || accounts[0];
  const accountSystem =
    modal === 'permissions'
      ? account?.organization.system
      : entities.find((v) => v.id === (accountOrg || entities[0]?.id))?.system;
  const accountPermissions =
    accountSystem === vetSystem ? vetPermissions : permissions.filter((p) => !p.startsWith('vet.'));
  // Only list data depends on search. Keep the other reads independent of typing.
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const read = <T,>(path: string, apply: (value: T) => void) => {
      void api<T>(path, undefined, undefined, signal)
        .then((value) => {
          if (!signal.aborted) apply(value);
        })
        .catch((error) => {
          if (!signal.aborted) setError(error.message);
        });
    };
    if (tab !== 'events' && tab !== 'accounts') read<Config>('config', setConfig);
    if (tab === 'overview' || tab === 'billing') read('overview', setOverview);
    if (tab === 'settings') read<any[]>('sessions', setSessions);
    if (tab === 'events' || tab === 'accounts')
      read<{ items: Entity[] }>('entities', (result) => setEntities(result.items));
    return () => controller.abort();
  }, [tab, revision]);

  useEffect(() => {
    if (tab === 'overview' || tab === 'settings') return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      const q = new URLSearchParams({ search, page: String(page) });
      if (tab === 'events') {
        if (system) q.set('organizationId', system);
        if (actionFilter) q.set('action', actionFilter);
        if (from) q.set('from', from);
        const result = await api<Event[]>('events?' + q, undefined, undefined, signal);
        if (!signal.aborted) setEvents(result);
        return;
      }
      if (system) q.set('system', system);
      if (status) q.set(tab === 'accounts' ? 'active' : 'status', status);
      if (tab === 'accounts') {
        const result = await api<Account[]>('accounts?' + q, undefined, undefined, signal);
        if (!signal.aborted) setAccounts(result);
        return;
      }
      const result = await api<{ items: Entity[]; total: number }>(
        'entities?' + q,
        undefined,
        undefined,
        signal,
      );
      if (!signal.aborted) {
        setEntities(result.items);
        setTotal(result.total);
      }
    };
    const timer = setTimeout(
      () => {
        void load().catch((error) => {
          if (!signal.aborted) setError(error.message);
        });
      },
      search ? 200 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [tab, search, system, status, page, actionFilter, from, revision]);
  const run = async (action: () => Promise<unknown>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await action();
      setRevision((value) => value + 1);
      setSuccess('تم الحفظ بنجاح.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر إكمال العملية');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const open = (type: string) => {
    requestKey.current = crypto.randomUUID();
    setError('');
    setModal(type);
    setFormSystem(entity?.system || 'ClinicOS');
  };
  const nav = (value: string) => {
    setMobile(false);
    setTab(value);
    setPage(1);
    setSearch('');
    setStatus('');
    setSystem('');
    setError('');
  };
  const close = () => setModal('');
  return (
    <div className="admin-shell unified-workspace">
      {mobile && (
        <button
          className="workspace-drawer-scrim"
          aria-label="إغلاق قائمة المنصّة"
          onClick={() => setMobile(false)}
        />
      )}
      <WorkspaceSidebar
        onClose={() => setMobile(false)}
        className={`admin-side ${mobile ? 'open' : ''}`}
        account={{
          name,
          onSettings: () => {
            nav('settings');
            setSettingsTab('security');
          },
          logoutDisabled: busy,
        }}
        identity="إدارة المنصّة"
        label="إدارة المنصة"
        brand={
          <a className="workspace-sidebar-brand" href="/owner">
            <SystemIcon />
            <span className="workspace-sidebar-label">ClinicOS</span>
          </a>
        }
        close={
          mobile && (
            <button
              className="icon-button workspace-drawer-close"
              aria-label="إغلاق التنقل"
              onClick={() => setMobile(false)}
            >
              <X />
            </button>
          )
        }
      >
        {tabs.map(([key, label, Icon]) => (
          <button
            key={key}
            className={tab === key ? 'selected' : ''}
            aria-current={tab === key ? 'page' : undefined}
            onClick={() => nav(key)}
          >
            <Icon size={19} />
            <span className="workspace-sidebar-label">{label}</span>
          </button>
        ))}
      </WorkspaceSidebar>
      <WorkspaceHeading>
        <button
          className="icon-button workspace-drawer-toggle"
          aria-label="فتح قائمة المنصّة"
          aria-expanded={mobile}
          onClick={() => setMobile((value) => !value)}
        >
          <Menu />
        </button>
        <div>
          <strong>إدارة المنصّة</strong>
        </div>
      </WorkspaceHeading>
      <main className="admin-main workspace-content">
        <div className="toolbar workspace-section-heading">
          <h1>{tabs.find((v) => v[0] === tab)?.[1]}</h1>
        </div>
        {error && (
          <p role="alert" className="ui-error">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="ui-success">
            {success}
          </p>
        )}
        {tab === 'overview' && overview && (
          <>
            <div className="toolbar">
              <p>
                إدارة الأنظمة والاشتراكات — توقيت بغداد{' '}
                <a href="/doctor-preview">معاينة واجهة الطبيب</a>
              </p>
              <Button onClick={() => open('entity')}>
                <Plus size={18} />
                إضافة جهة
              </Button>
            </div>
            <div className="stats-grid">
              {systems.map((v) => (
                <section className="ui-card" key={v}>
                  <SystemIcon />
                  <h2 dir="ltr">{v}</h2>
                  <b className="stat-value">{overview.counts[v]}</b>
                  <p>جهات نشطة</p>
                </section>
              ))}
            </div>
            <div className="stats-grid">
              <section className="ui-card">
                <h2>تجارب جارية</h2>
                <b className="stat-value">{overview.trials}</b>
              </section>
              <section className="ui-card">
                <h2>قريبة الانتهاء</h2>
                <b className="stat-value">{overview.expiring}</b>
              </section>
              <section className="ui-card">
                <h2>المقبوض هذا الشهر</h2>
                <b className="stat-value">{money(overview.collected)}</b>
                <Button secondary onClick={() => nav('billing')}>
                  عرض التحصيل
                </Button>
              </section>
            </div>
            <section className="ui-card">
              <h2>اشتراكات تحتاج متابعة</h2>
              <EntityTable
                rows={overview.followUp}
                selected={selected}
                choose={(id) => {
                  setSelected(id);
                  nav('billing');
                }}
              />
            </section>
          </>
        )}
        {['entities', 'billing'].includes(tab) && (
          <>
            <div className="filters">
              <input
                dir="auto"
                aria-label="البحث باسم الجهة أو الهاتف"
                placeholder="ابحث باسم الجهة أو الهاتف"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
              <select
                aria-label="فلتر النظام"
                value={system}
                onChange={(e) => {
                  setSystem(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">كل الأنظمة</option>
                {systems.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              <select
                aria-label="حالة الاشتراك"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">كل الاشتراكات</option>
                {Object.entries(states).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <Button onClick={() => open('entity')}>
                <Plus size={18} />
                إضافة جهة
              </Button>
            </div>
            {tab === 'billing' && overview && (
              <div className="stats-grid">
                <section className="ui-card">
                  <p>المقبوض هذا الشهر</p>
                  <b className="stat-value">{money(overview.collected)}</b>
                </section>
                <section className="ui-card">
                  <p>المتبقي في الجهات المعروضة</p>
                  <b className="stat-value">
                    {money(entities.flatMap((e) => e.periods).reduce((a, p) => a + p.remaining, 0))}
                  </b>
                </section>
                <section className="ui-card">
                  <p>تنتهي قريباً</p>
                  <b className="stat-value">{overview.expiring}</b>
                </section>
              </div>
            )}
            <div className="admin-columns">
              <section className="ui-card">
                <EntityTable rows={entities} selected={entity?.id} choose={setSelected} />
                <Pager page={page} setPage={setPage} more={page * 50 < total} />
              </section>
              <section className="ui-card">
                {entity ? (
                  <>
                    <h2 id="owner-entity-profile" tabIndex={-1}>
                      ملف الجهة
                    </h2>
                    <h2>
                      <SystemIcon />
                      {entity.name}
                    </h2>
                    <div className="details-list">
                      {[
                        ['النظام', entity.system],
                        ['المحافظة', entity.governorate || '—'],
                        ['الهاتف', entity.phone || '—'],
                        ['المسؤول', entity.ownerAccount?.username || '—'],
                        [
                          'آخر دفعة',
                          entity.receipts[0] ? date(entity.receipts[0].receivedOn) : '—',
                        ],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <span>{k}</span>
                          <b>{v}</b>
                        </div>
                      ))}
                    </div>
                    <div className="actions">
                      <Badge value={entity.state} />
                      <Badge value={entity.accessEnabled ? 'الوصول مفعّل' : 'stopped'} />
                    </div>
                    <div className="actions">
                      <Button onClick={() => open('editEntity')} secondary>
                        تعديل البيانات
                      </Button>
                      <Button onClick={() => open('period')}>إدارة / تجديد الاشتراك</Button>
                      <Button
                        onClick={() =>
                          void run(() =>
                            api(
                              'entities/' + entity.id,
                              { accessEnabled: !entity.accessEnabled },
                              'PATCH',
                            ),
                          )
                        }
                        secondary
                        disabled={busy}
                      >
                        {entity.accessEnabled ? 'إيقاف الوصول' : 'تفعيل الوصول'}
                      </Button>
                    </div>
                    <h2>الفترات والدفعات</h2>
                    {entity.periods.map((period) => (
                      <div className="preview-summary" key={period.id}>
                        <b>
                          {period.planName} — {period.kind} {period.trial ? '(تجربة)' : ''}
                        </b>
                        <span>
                          {date(period.startsOn)} ← {date(period.endsOn)}
                        </span>
                        <span>
                          السعر: {money(period.price)} | المدفوع: {money(period.paid)} | المتبقي:{' '}
                          {money(period.remaining)}
                        </span>
                        {period.remaining > 0 && (
                          <Button
                            onClick={() => {
                              open('receipt');
                              setSelectedEvent(null);
                              setReceiptPeriod(period.id);
                            }}
                            secondary
                          >
                            تسجيل دفعة
                          </Button>
                        )}
                      </div>
                    ))}
                    {entity.receipts.map((r) => (
                      <p key={r.id}>
                        {date(r.receivedOn)} — {money(r.amount)} — {r.method}
                      </p>
                    ))}
                  </>
                ) : (
                  <p>لا توجد جهات مطابقة.</p>
                )}
              </section>
            </div>
          </>
        )}
        {tab === 'accounts' && (
          <>
            <div className="filters">
              <input
                dir="auto"
                aria-label="البحث بالحساب"
                placeholder="اسم المستخدم أو الاسم"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="فلتر النظام"
                value={system}
                onChange={(e) => setSystem(e.target.value)}
              >
                <option value="">كل الأنظمة</option>
                {systems.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              <select
                aria-label="حالة الحساب"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">كل الحسابات</option>
                <option value="true">مفعّل</option>
                <option value="false">موقوف</option>
              </select>
              <Button onClick={() => open('account')}>إضافة حساب مسؤول</Button>
            </div>
            <div className="admin-columns">
              <section className="ui-card table-wrap">
                <table className="ui-table">
                  <thead>
                    <tr>
                      {['الاسم', 'اسم المستخدم', 'الجهة', 'النظام', 'الحالة', 'آخر دخول'].map(
                        (v) => (
                          <th key={v}>{v}</th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.map((a) => (
                      <tr
                        key={a.id}
                        className={a.id === account?.id ? 'chosen' : ''}
                        onClick={() => setSelectedAccount(a.id)}
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && setSelectedAccount(a.id)}
                      >
                        <td>{a.user.name}</td>
                        <td dir="ltr">{a.user.username}</td>
                        <td>{a.organization.name}</td>
                        <td dir="ltr">{a.organization.system}</td>
                        <td>
                          <Badge value={a.user.active ? 'مفعّل' : 'stopped'} />
                        </td>
                        <td>{a.user.lastLoginAt ? date(a.user.lastLoginAt) : 'لم يدخل بعد'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pager page={page} setPage={setPage} more={accounts.length === 50} />
              </section>
              <section className="ui-card">
                {account ? (
                  <>
                    <h2>تفاصيل الحساب</h2>
                    <p>
                      {account.user.username} — {account.organization.name}
                    </p>
                    <div className="actions">
                      <Badge value={account.user.active ? 'مفعّل' : 'stopped'} />
                    </div>
                    <h3>الصلاحيات</h3>
                    {account.role.permissions.map((v) => (
                      <p key={v}>{ar[v as keyof typeof ar] || v}</p>
                    ))}
                    {account.organization.system === 'LabOS' &&
                      account.labScopes.map((v) => (
                        <p key={v}>{labLabels[v as keyof typeof labLabels]}</p>
                      ))}
                    <div className="actions">
                      <Button secondary onClick={() => open('permissions')}>
                        تعديل الصلاحيات
                      </Button>
                      <Button
                        secondary
                        onClick={() =>
                          void run(async () => {
                            const data = await api('accounts/' + account.user.id + '/reset', {});
                            setSecret(data.temporaryPassword);
                          })
                        }
                      >
                        إعادة تعيين كلمة المرور
                      </Button>
                      <Button
                        danger={account.user.active}
                        onClick={() =>
                          void run(() =>
                            api(
                              'accounts/' + account.id,
                              { active: !account.user.active },
                              'PATCH',
                            ),
                          )
                        }
                      >
                        {account.user.active ? 'إيقاف الحساب' : 'إعادة تفعيل الحساب'}
                      </Button>
                    </div>
                  </>
                ) : (
                  <p>لا توجد حسابات.</p>
                )}
              </section>
            </div>
          </>
        )}
        {tab === 'events' && (
          <>
            <div className="filters">
              <input
                dir="auto"
                aria-label="البحث بسجل النشاط"
                placeholder="ابحث باسم المنفذ أو الإجراء"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="فلتر الإجراء"
                value={actionFilter}
                onChange={(e) => setAction(e.target.value)}
              >
                <option value="">كل الإجراءات</option>
                {Object.entries(actions).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="فلتر الجهة"
                value={system}
                onChange={(e) => setSystem(e.target.value)}
              >
                <option value="">كل الجهات</option>
                {entities.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              <label>
                من تاريخ
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
            </div>
            <div className="admin-columns">
              <section className="ui-card table-wrap">
                <table className="ui-table">
                  <thead>
                    <tr>
                      <th>التاريخ والوقت</th>
                      <th>المنفذ</th>
                      <th>الإجراء</th>
                      <th>الجهة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((v) => (
                      <tr
                        key={v.id}
                        onClick={() => setSelectedEvent(v)}
                        tabIndex={0}
                        onKeyDown={(e) => e.key === 'Enter' && setSelectedEvent(v)}
                      >
                        <td>{date(v.createdAt)}</td>
                        <td>{v.actorName}</td>
                        <td>{actions[v.action] || v.action}</td>
                        <td>
                          {v.organizationName ||
                            entities.find((e) => e.id === v.organizationId)?.name ||
                            v.organizationId ||
                            'المنصة'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pager page={page} setPage={setPage} more={events.length === 50} />
              </section>
              <section className="ui-card">
                <h2>تفاصيل الحدث</h2>
                {selectedEvent ? (
                  <>
                    <h3>{actions[selectedEvent.action] || selectedEvent.action}</h3>
                    <p>
                      {selectedEvent.actorName} — {date(selectedEvent.createdAt)}
                    </p>
                    <h3>قبل</h3>
                    <AuditValues value={selectedEvent.before} />
                    <h3>بعد</h3>
                    <AuditValues value={selectedEvent.after} />
                    <Badge value="للقراءة فقط" />
                  </>
                ) : (
                  <p>اختر حدثاً لعرض التفاصيل.</p>
                )}
              </section>
            </div>
          </>
        )}
        {tab === 'settings' && (
          <>
            <div className="tabs" role="tablist">
              {[
                ['platform', 'بيانات المنصّة'],
                ['plans', 'الباقات والأسعار'],
                ['rules', 'قواعد الاشتراك'],
                ['methods', 'طرق الدفع'],
                ['security', 'حسابي والأمان'],
                ['export', 'تصدير البيانات'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={settingsTab === key}
                  onClick={() => setSettingsTab(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            {settingsTab === 'export' ? (
              <DataExport platform />
            ) : settingsTab === 'security' ? (
              <div className="admin-columns">
                <PasswordChange />
                <section className="ui-card">
                  <h2>الجلسات المفتوحة</h2>
                  {sessions.map((v, i) => (
                    <div className="preview-summary" key={i}>
                      <b>{v.current ? 'هذا الجهاز — الجلسة الحالية' : 'جلسة أخرى'}</b>
                      <p>بدأت {date(v.createdAt)}</p>
                      <p>تنتهي {date(v.expiresAt)}</p>
                    </div>
                  ))}
                  <Button
                    secondary
                    onClick={() => void run(() => api('sessions/revoke-others', {}))}
                  >
                    تسجيل الخروج من الأجهزة الأخرى
                  </Button>
                </section>
              </div>
            ) : (
              <section className="ui-card">
                <form
                  key={settingsTab + config.version}
                  className="ui-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const data = { ...config };
                    if (settingsTab === 'platform') {
                      data.name = String(f.get('name'));
                      data.phone = String(f.get('phone'));
                    }
                    if (settingsTab === 'rules') {
                      data.trialDays = Number(f.get('trialDays'));
                      data.expiryWarningDays = Number(f.get('expiryWarningDays'));
                    }
                    if (settingsTab === 'methods')
                      data.methods = String(f.get('methods'))
                        .split('\n')
                        .map((v) => v.trim())
                        .filter(Boolean);
                    if (settingsTab === 'plans')
                      data.plans = config.plans.map((p, i) => ({
                        ...p,
                        name: String(f.get('name-' + i)),
                        weekly: Number(f.get('weekly-' + i)),
                        monthly: Number(f.get('monthly-' + i)),
                        yearly: Number(f.get('yearly-' + i)),
                        custom: Number(f.get('custom-' + i)),
                      }));
                    void run(() => api('config', data, 'PATCH'));
                  }}
                >
                  {settingsTab === 'platform' && (
                    <>
                      <Field label="اسم المنصّة" name="name" value={config.name} />
                      <Field
                        label="رقم التواصل"
                        name="phone"
                        value={config.phone}
                        required={false}
                      />
                    </>
                  )}
                  {settingsTab === 'rules' && (
                    <>
                      <Field
                        label="مدة التجربة الافتراضية بالأيام"
                        name="trialDays"
                        type="number"
                        value={config.trialDays}
                        min={1}
                        max={365}
                      />
                      <Field
                        label="تنبيه قرب انتهاء الاشتراك بالأيام"
                        name="expiryWarningDays"
                        type="number"
                        value={config.expiryWarningDays}
                        min={1}
                        max={90}
                      />
                    </>
                  )}
                  {settingsTab === 'methods' && (
                    <label>
                      طرق الدفع — طريقة بكل سطر
                      <textarea
                        dir="auto"
                        name="methods"
                        rows={1}
                        defaultValue={config.methods.join('\n')}
                        required
                      />
                    </label>
                  )}
                  {settingsTab === 'plans' && (
                    <Button
                      secondary
                      onClick={() =>
                        setConfig({
                          ...config,
                          plans: [
                            ...config.plans,
                            {
                              name: 'باقة جديدة',
                              system: 'ClinicOS',
                              weekly: 0,
                              monthly: 0,
                              yearly: 0,
                              custom: 0,
                            },
                          ],
                        })
                      }
                    >
                      إضافة باقة
                    </Button>
                  )}
                  {settingsTab === 'plans' &&
                    config.plans.map((p, i) => (
                      <fieldset key={i}>
                        <legend>{p.system}</legend>
                        <Field label="اسم الباقة" name={'name-' + i} value={p.name} />
                        {[
                          ['weekly', 'أسبوعي'],
                          ['monthly', 'شهري'],
                          ['yearly', 'سنوي'],
                          ['custom', 'مخصّص'],
                        ].map(([key, label]) => (
                          <Field
                            key={key}
                            label={label + ' — د.ع'}
                            name={key + '-' + i}
                            type="number"
                            min={0}
                            value={(p as any)[key]}
                          />
                        ))}
                      </fieldset>
                    ))}
                  <button className="ui-button" disabled={busy}>
                    حفظ الإعدادات
                  </button>
                </form>
              </section>
            )}
          </>
        )}
        {modal && (
          <Dialog
            title={
              modal === 'entity'
                ? 'إضافة جهة'
                : modal === 'editEntity'
                  ? 'تعديل بيانات الجهة'
                  : modal === 'period'
                    ? 'إنشاء / تجديد الاشتراك'
                    : modal === 'receipt'
                      ? 'تسجيل دفعة'
                      : modal === 'account'
                        ? 'إضافة حساب مسؤول'
                        : 'تعديل الصلاحيات'
            }
            close={close}
          >
            <form
              className="ui-form"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void run(async () => {
                  if (modal === 'entity') {
                    const data = await api('entities', {
                      system: formSystem,
                      name: f.get('name'),
                      governorate: f.get('governorate'),
                      phone: f.get('phone'),
                      accountName: f.get('accountName'),
                      username: f.get('username'),
                      ...(f.get('password') ? { password: f.get('password') } : {}),
                      ...(formSystem === 'ClinicOS' ? { specialty: f.get('specialty') } : {}),
                      ...(formSystem === vetSystem
                        ? {
                            vet: {
                              city: f.get('city'),
                              address: f.get('address'),
                              whatsapp: f.get('whatsapp'),
                              clinicType: f.get('clinicType'),
                            },
                          }
                        : {}),
                      labSpecialties: formSystem === 'LabOS' ? f.getAll('lab') : [],
                      period: periodData(f, requestKey.current),
                    });
                    if (data.temporaryPassword) setSecret(data.temporaryPassword);
                    setSelected(data.id);
                  }
                  if (modal === 'editEntity' && entity)
                    await api(
                      'entities/' + entity.id,
                      {
                        name: f.get('name'),
                        phone: f.get('phone'),
                        governorate: f.get('governorate'),
                        ...(entity.system === 'ClinicOS' ? { specialty: f.get('specialty') } : {}),
                        ...(entity.system === 'LabOS' ? { labSpecialties: f.getAll('lab') } : {}),
                      },
                      'PATCH',
                    );
                  if (modal === 'period' && entity)
                    await api(
                      'entities/' + entity.id + '/periods',
                      periodData(f, requestKey.current),
                    );
                  if (modal === 'receipt' && entity)
                    await api('entities/' + entity.id + '/receipts', {
                      periodId: f.get('periodId'),
                      amount: Number(f.get('amount')),
                      receivedOn: f.get('receivedOn'),
                      method: f.get('method'),
                      requestKey: requestKey.current,
                    });
                  if (modal === 'account') {
                    const org = entities.find((v) => v.id === f.get('organizationId'));
                    const data = await api('accounts', {
                      organizationId: org?.id,
                      name: f.get('name'),
                      username: f.get('username'),
                      ...(f.get('password') ? { password: f.get('password') } : {}),
                      permissions: f.getAll('permission'),
                      labScopes: org?.system === 'LabOS' ? f.getAll('lab') : [],
                    });
                    if (data.temporaryPassword) setSecret(data.temporaryPassword);
                  }
                  if (modal === 'permissions' && account)
                    await api(
                      'accounts/' + account.id,
                      {
                        name: f.get('accountName'),
                        permissions: f.getAll('permission'),
                        labScopes: account.organization.system === 'LabOS' ? f.getAll('lab') : [],
                      },
                      'PATCH',
                    );
                  close();
                });
              }}
            >
              {modal === 'entity' && (
                <>
                  <label>
                    النظام
                    <select
                      aria-label="النظام"
                      value={formSystem}
                      onChange={(e) => setFormSystem(e.target.value)}
                    >
                      {systems.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <div className="form-grid">
                    <Field
                      label={formSystem === vetSystem ? vetText.ar.clinic : 'اسم الجهة'}
                      name="name"
                    />
                    <Field label="المحافظة" name="governorate" />
                    <Field
                      label={formSystem === vetSystem ? vetText.ar.phone : 'رقم التواصل'}
                      name="phone"
                    />
                    <Field
                      label={formSystem === vetSystem ? vetText.ar.doctor : 'اسم المسؤول الأول'}
                      name="accountName"
                    />
                    <Field label="اسم مستخدم المسؤول الأول" name="username" />
                    <Field
                      label="كلمة مرور — اتركها فارغة لتوليد مؤقتة"
                      name="password"
                      type="password"
                      required={false}
                    />
                    {formSystem === vetSystem && (
                      <>
                        <Field label={vetText.ar.city} name="city" />
                        <Field label={vetText.ar.address} name="address" />
                        <Field label={vetText.ar.whatsapp} name="whatsapp" />
                        <label>
                          {vetText.ar.type}
                          <select name="clinicType" defaultValue="general">
                            {vetClinicTypes.map((type) => (
                              <option key={type} value={type}>
                                {vetText.ar.types[type]}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                  </div>
                  {formSystem === 'ClinicOS' && <SpecialtyOptions name="specialty" />}
                  {formSystem === 'LabOS' && <LabChecks />}
                  <h2>{formSystem === vetSystem ? vetText.ar.subscription : 'الاشتراك الأول'}</h2>
                  <PeriodFields config={config} system={formSystem} start={baghdadDay()} />
                </>
              )}
              {modal === 'editEntity' && entity && (
                <>
                  <Field label="اسم الجهة" name="name" value={entity.name} />
                  <Field
                    label="المحافظة"
                    name="governorate"
                    value={entity.governorate}
                    required={false}
                  />
                  <Field label="رقم التواصل" name="phone" value={entity.phone} required={false} />
                  {entity.system === 'ClinicOS' && (
                    <SpecialtyOptions name="specialty" defaultValue={entity.specialty} />
                  )}
                  {entity.system === 'LabOS' && <LabChecks selected={entity.labSpecialties} />}
                </>
              )}
              {modal === 'period' && entity && (
                <>
                  <p>
                    التجديد مستقل عن الدفعات وعن إيقاف الوصول اليدوي. عند تجديد فترة مجانية مفتوحة،
                    تُنهى قبل بدء الفترة الجديدة مع الاحتفاظ بسجلها.
                  </p>
                  <PeriodFields
                    config={config}
                    system={entity.system}
                    start={entity.suggestedStart}
                  />
                </>
              )}
              {modal === 'receipt' && entity && (
                <>
                  <label>
                    الفترة
                    <select aria-label="الفترة" name="periodId" defaultValue={receiptPeriod}>
                      {entity.periods
                        .filter((v) => v.remaining > 0)
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.planName} — {date(v.startsOn)} — المتبقي {money(v.remaining)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <Field label="المبلغ — د.ع" name="amount" type="number" min={1} />
                  <Field
                    label="تاريخ الاستلام"
                    name="receivedOn"
                    type="date"
                    value={baghdadDay()}
                  />
                  <label>
                    طريقة الدفع
                    <select aria-label="طريقة الدفع" name="method">
                      {config.methods.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              {modal === 'account' && (
                <>
                  <label>
                    الجهة
                    <select
                      name="organizationId"
                      value={accountOrg || entities[0]?.id || ''}
                      onChange={(e) => setAccountOrg(e.target.value)}
                    >
                      {entities.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} — {v.system}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Field label="الاسم" name="name" />
                  <Field label="اسم المستخدم" name="username" />
                  <Field
                    label="كلمة مرور — اختيارية"
                    name="password"
                    type="password"
                    required={false}
                  />
                  {entities.find((v) => v.id === (accountOrg || entities[0]?.id))?.system ===
                    'LabOS' && (
                    <LabChecks
                      allowed={
                        entities.find((v) => v.id === (accountOrg || entities[0]?.id))
                          ?.labSpecialties
                      }
                    />
                  )}
                </>
              )}
              {modal === 'permissions' && account && (
                <Field label="اسم الحساب" name="accountName" value={account.user.name} />
              )}
              {['account', 'permissions'].includes(modal) && (
                <fieldset key={accountSystem}>
                  <legend>صلاحيات الجهة</legend>
                  {accountPermissions.map((v) => (
                    <label className="check" key={v}>
                      <input
                        type="checkbox"
                        name="permission"
                        value={v}
                        defaultChecked={
                          modal === 'permissions'
                            ? account?.role.permissions.includes(v)
                            : v === 'workspace.view' || v === 'vet.access'
                        }
                      />
                      {ar[v as keyof typeof ar] || v}
                    </label>
                  ))}
                </fieldset>
              )}
              {modal === 'permissions' && account?.organization.system === 'LabOS' && (
                <LabChecks
                  allowed={account.organization.labSpecialties}
                  selected={account.labScopes}
                />
              )}
              {error && (
                <p className="ui-error" role="alert">
                  {error}
                </p>
              )}
              <div className="actions">
                <button className="ui-button" disabled={busy}>
                  حفظ
                </button>
                <Button secondary onClick={close}>
                  إلغاء
                </Button>
              </div>
            </form>
          </Dialog>
        )}
        {secret && (
          <Dialog title="كلمة المرور المؤقتة — تظهر مرة واحدة" close={() => setSecret('')}>
            <p>انسخها وشاركها مع صاحب الحساب بشكل خاص. سيُطلب تغييرها عند أول دخول.</p>
            <output dir="ltr" className="stat-value">
              {secret}
            </output>
            <Button onClick={() => setSecret('')}>تم النسخ — إغلاق</Button>
          </Dialog>
        )}
      </main>
    </div>
  );
}
function EntityTable({
  rows,
  selected,
  choose,
}: {
  rows: Entity[];
  selected?: string;
  choose: (id: string) => void;
}) {
  const selectEntity = (id: string) => {
    choose(id);
    if (matchMedia('(max-width: 650px)').matches)
      requestAnimationFrame(() => document.getElementById('owner-entity-profile')?.focus());
  };
  return (
    <div className="table-wrap owner-entity-table">
      <table className="ui-table">
        <thead>
          <tr>
            {['الجهة', 'النظام', 'حالة الاشتراك', 'الوصول', 'تاريخ الانتهاء'].map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr
              key={e.id}
              className={e.id === selected ? 'chosen' : ''}
              onClick={() => choose(e.id)}
              tabIndex={0}
              onKeyDown={(v) => v.key === 'Enter' && choose(e.id)}
            >
              <td>
                <button
                  className="text-button"
                  aria-current={e.id === selected ? 'true' : undefined}
                  onClick={(event) => {
                    event.stopPropagation();
                    selectEntity(e.id);
                  }}
                >
                  {e.name}
                </button>
              </td>
              <td>
                <SystemIcon />
                {e.system}
              </td>
              <td>
                <Badge value={e.state} />
              </td>
              <td>
                <Badge value={e.accessEnabled ? 'مفعّل' : 'stopped'} />
              </td>
              <td>{e.periods[0] ? date(e.periods[0].endsOn) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="owner-entity-cards" aria-label="الجهات المشتركة">
        {rows.map((entity) => (
          <li key={entity.id}>
            <button
              type="button"
              className="text-button"
              aria-current={entity.id === selected ? 'true' : undefined}
              onClick={() => selectEntity(entity.id)}
            >
              {entity.name}
            </button>
            <bdi>{entity.system}</bdi>
            <div className="actions">
              <Badge value={entity.state} />
              <Badge value={entity.accessEnabled ? 'مفعّل' : 'stopped'} />
            </div>
            <small>
              {entity.periods[0]
                ? `ينتهي في ${date(entity.periods[0].endsOn)}`
                : 'لا يوجد اشتراك حالي'}
            </small>
          </li>
        ))}
      </ul>
      {!rows.length && <p>لا توجد سجلات مطابقة.</p>}
    </div>
  );
}
function Pager({
  page,
  setPage,
  more,
}: {
  page: number;
  setPage: (v: number) => void;
  more: boolean;
}) {
  return (
    <div className="actions">
      <Button secondary disabled={page <= 1} onClick={() => setPage(page - 1)}>
        السابق
      </Button>
      <span>{page}</span>
      <Button secondary disabled={!more} onClick={() => setPage(page + 1)}>
        التالي
      </Button>
    </div>
  );
}

function AuditValues({ value }: { value: unknown }) {
  const labels: Record<string, string> = {
    name: 'الاسم',
    phone: 'الهاتف',
    governorate: 'المحافظة',
    accessEnabled: 'الوصول',
    labSpecialties: 'اختصاصات الجهة',
    labScopes: 'اختصاصات الحساب',
    permissions: 'الصلاحيات',
    active: 'حالة الحساب',
    system: 'النظام',
    username: 'اسم المستخدم',
    price: 'السعر',
    amount: 'المبلغ',
    receivedOn: 'تاريخ الاستلام',
    method: 'طريقة الدفع',
    startsOn: 'تاريخ البدء',
    endsOn: 'تاريخ الانتهاء',
    kind: 'نوع الفترة',
    trial: 'تجربة',
    planName: 'الباقة',
    sessionsRevoked: 'إنهاء الجلسات',
    otherSessions: 'الجلسات الأخرى',
    trialDays: 'مدة التجربة',
    expiryWarningDays: 'أيام التنبيه',
    methods: 'طرق الدفع',
    plans: 'الباقات',
  };
  if (!value || typeof value !== 'object') return <p>—</p>;
  return (
    <div className="details-list">
      {Object.entries(value)
        .filter(([key]) => key in labels)
        .map(([key, v]) => (
          <div key={key}>
            <span>{labels[key]}</span>
            <b>
              {typeof v === 'boolean'
                ? v
                  ? 'نعم'
                  : 'لا'
                : Array.isArray(v)
                  ? v
                      .map((item) =>
                        typeof item === 'object'
                          ? item.name
                          : labLabels[item as keyof typeof labLabels] ||
                            ar[item as keyof typeof ar] ||
                            String(item),
                      )
                      .join('، ')
                  : ['price', 'amount'].includes(key)
                    ? money(Number(v))
                    : key.endsWith('On')
                      ? date(v as string | null)
                      : String(v ?? '—')}
            </b>
          </div>
        ))}
    </div>
  );
}
