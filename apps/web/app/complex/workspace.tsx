'use client';
import DestinationDialog from './destination-dialog';
import { scheduleSlots } from '../../../../packages/contracts/src/schedules';
import { useEffect, useMemo, useState } from 'react';
import WorkspaceSidebar from '../components/ui/workspace-sidebar';
import WorkspaceHeading from '../components/ui/workspace-heading';
import {
  Home,
  Monitor,
  Users,
  Stethoscope,
  Layers,
  ShieldCheck,
  Wallet,
  Package,
  History,
  Settings,
  Menu,
  X,
  Plus,
  Search,
  DoorOpen,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  RefreshCw,
  FlaskConical,
  Pill,
  ScanLine,
} from 'lucide-react';
import type { Identity } from '../../../../packages/contracts/src';
import { permissions } from '../../../../packages/contracts/src';
import { ar } from '../../../../packages/localization/src';
import {
  destinationLabels,
  type ComplexData,
  type ComplexDestination,
  type ComplexMember,
  type ComplexEvent,
} from '../../../../packages/contracts/src/complex';
import { baghdadDay } from '../../../../packages/config/src/clinic-time';
import { SystemIcon } from '../components/ui/system-icon';
import ThemeSwitch from '../components/ui/theme';
import PasswordChange from '../components/ui/password-change';
import SettingsTabs from '../components/ui/settings-tabs';
import DataExport from '../components/ui/data-export';
import { EntryDialog, Empty, api, money, date, number } from '../systems/components/shared';
import './workspace.css';
const eventTime = new Intl.DateTimeFormat('ar-IQ', {
  timeZone: 'Asia/Baghdad',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
});
const navigation = [
  ['overview', 'نظرة عامة', Home, 'workspace.view'],
  ['reception', 'الاستقبال المشترك', Users, 'queue.manage'],
  ['waiting', 'شاشة الانتظار', Monitor, 'queue.manage'],
  ['doctors', 'الأطباء والعيادات', Stethoscope, 'workspace.view'],
  ['departments', 'الأقسام', Layers, 'workspace.view'],
  ['team', 'الفريق والصلاحيات', ShieldCheck, 'staff.manage'],
  ['accounts', 'الحسابات', Wallet, 'finance.manage'],
  ['inventory', 'المخزون والمشتريات', Package, 'stock'],
  ['activity', 'سجل النشاط', History, 'audit.view'],
  ['settings', 'إعدادات المجمع', Settings, 'account.settings'],
] as const;
const statuses: Record<string, string> = {
  arrived: 'بانتظار الدخول',
  booked: 'محجوز',
  in_progress: 'قيد المعاينة',
  completed: 'مكتمل',
  ready: 'جاهز',
  stopped: 'متوقف',
  cancelled: 'ملغى',
  registered: 'مسجّل',
  review: 'بانتظار الاعتماد',
  approved: 'جاهز',
  delivered: 'تم التسليم',
  no_show: 'لم يحضر',
};
export default function ComplexWorkspace({
  identity,
  initial,
  initialView,
  organizationId,
  denied = false,
}: {
  identity: Identity;
  initial: ComplexData;
  initialView?: string;
  organizationId: string;
  denied?: boolean;
}) {
  const today = baghdadDay();
  const [data, setData] = useState(initial),
    [view, setView] = useState(
      initialView ??
        (!initial.owner &&
        initial.permissions.includes('queue.manage') &&
        !initial.permissions.includes('staff.manage') &&
        !initial.permissions.includes('clinical.manage')
          ? 'reception'
          : 'overview'),
    ),
    [mobile, setMobile] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [modal, setModal] = useState(''),
    [selected, setSelected] = useState<ComplexDestination | null>(null),
    [member, setMember] = useState<ComplexMember | null>(null),
    [event, setEvent] = useState<ComplexEvent | null>(null),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState(''),
    [state, setState] = useState(''),
    [tab, setTab] = useState(''),
    [from, setFrom] = useState(today.slice(0, 7) + '-01'),
    [to, setTo] = useState(today);
  const can = (p: string) => p === 'account.settings' || data.owner || data.permissions.includes(p),
    stock = can('finance.manage') || can('pharmacy.manage'),
    base = '/api/complex/' + organizationId;
  const available = navigation.filter((n) => (n[3] === 'stock' ? stock : can(n[3])));
  const active = available.some((n) => n[0] === view) ? view : 'overview';
  useEffect(() => {
    setReady(true);
  }, []);
  useEffect(() => {
    const fn = () => setView(new URL(location.href).searchParams.get('view') || 'overview');
    window.addEventListener('popstate', fn);
    return () => window.removeEventListener('popstate', fn);
  }, []);
  const refresh = async () => {
    const fresh = await api(base + '?day=' + (data.queueDay || baghdadDay()));
    setData(fresh);
    if (selected)
      setSelected(fresh.destinations.find((d: ComplexDestination) => d.id === selected.id) || null);
  };
  const go = (v: string, dest = '') => {
    setView(v);
    setTab('');
    setSearch('');
    setFilter(dest);
    setState('');
    setMobile(false);
    history.replaceState(
      null,
      '',
      '/complex?org=' + organizationId + '&view=' + v + (dest ? '&destination=' + dest : ''),
    );
  };
  const close = () => {
    setModal('');
    setNotice('');
  };
  const done = async () => {
    await refresh();
    close();
  };
  const { destinations, branchNames, options } = useMemo(() => {
    const destinations = new Map(data.destinations.map((d) => [d.id, d]));
    const branchNames = new Map<string, string>();
    for (const d of data.destinations) {
      if (!branchNames.has(d.branchId)) branchNames.set(d.branchId, d.name);
    }
    const options = data.destinations
      .filter((d) => d.active)
      .map((d) => ({ value: d.id, label: d.name + (d.room ? ' — ' + d.room : '') }));
    return { destinations, branchNames, options };
  }, [data.destinations]);
  const destName = (id?: string | null) => destinations.get(id ?? '')?.name || 'عام';
  const fileNumbers = useMemo(
    () => new Map(data.people.map((p) => [p.id, p.fileNumber])),
    [data.people],
  );
  const { financial, receipts, expenses, byDestination } = useMemo(() => {
    const financial =
      active === 'accounts'
        ? data.ledger.filter(
            (l) => l.day >= from && l.day <= to && (!filter || l.destinationId === filter),
          )
        : [];
    const byDestination = new Map<string, number>();
    let receipts = 0,
      expenses = 0;
    for (const line of financial) {
      if (line.kind === 'receipt') {
        receipts += line.amount;
        if (line.destinationId)
          byDestination.set(
            line.destinationId,
            (byDestination.get(line.destinationId) ?? 0) + line.amount,
          );
      } else if (line.kind === 'expense') expenses += line.amount;
    }
    return { financial, receipts, expenses, byDestination };
  }, [active, data.ledger, from, to, filter]);
  const openDepartment = (d: ComplexDestination) =>
    d.kind === 'pharmacy'
      ? can('pharmacy.sell') || can('pharmacy.manage')
      : (can('lab.requests') || can('lab.results') || can('lab.approve')) &&
        data.labScopes.includes(d.kind);
  const action = (kind: string, d?: ComplexDestination) => {
    setSelected(d || null);
    setModal(kind);
  };
  const metric = (label: string, value: string | number, Icon = Users, key = label) => (
    <section className="cx-metric" key={key}>
      <div className="cx-icon">
        <Icon size={26} />
      </div>
      <div>
        <p>{label}</p>
        <strong>{typeof value === 'number' ? number(value) : value}</strong>
      </div>
    </section>
  );
  const badge = (s: string) => (
    <span
      className={
        'cx-badge ' +
        (['completed', 'approved', 'delivered', 'ready'].includes(s)
          ? 'good'
          : ['cancelled', 'stopped'].includes(s)
            ? 'bad'
            : 'wait')
      }
    >
      {s === 'ready' ? <CheckCircle2 size={15} /> : <Clock size={15} />} {statuses[s] || s}
    </span>
  );
  const doctors = (rows: ComplexDestination[]) =>
    rows.length ? (
      <div className="cx-doctors">
        {rows.map((d) => (
          <article className="cx-doctor" key={d.id}>
            <header>
              <div className="cx-avatar">
                <Stethoscope size={28} />
              </div>
              <div>
                <h3>{d.name}</h3>
                <p>{d.specialty || 'لم يُحدد الاختصاص'}</p>
              </div>
              {badge(!d.active ? 'stopped' : d.busy ? 'in_progress' : 'ready')}
            </header>
            <div className="cx-row">
              <span>
                <DoorOpen size={16} /> {d.room || 'الغرفة غير محددة'}
              </span>
              <span>
                <Users size={16} /> المنتظرون: {number(d.waiting)}
              </span>
            </div>
            <p>
              <Clock size={15} /> {d.schedule || 'الدوام غير محدد'}
            </p>
            <div className="actions">
              <button
                className="cx-button secondary"
                onClick={() => {
                  setSelected(d);
                  go('doctors');
                }}
              >
                إدارة العيادة
              </button>
              {can('clinical.manage') && (
                <a className="cx-button secondary" href={'/complex/doctor/' + d.id}>
                  مساحة الطبيب <ArrowUpRight size={16} />
                </a>
              )}
            </div>
          </article>
        ))}
      </div>
    ) : (
      <Empty>لا يوجد أطباء بعد. أضف حساب الطبيب، وبعدها عيّن غرفته وعيادته.</Empty>
    );
  const departments = () =>
    data.destinations.filter((d) => d.kind !== 'doctor' && d.active).length ? (
      <div className="cx-departments">
        {data.destinations
          .filter((d) => d.kind !== 'doctor' && d.active)
          .map((d) => (
            <article className="cx-department" key={d.id}>
              <div className="cx-icon">
                {d.kind === 'pharmacy' ? (
                  <Pill />
                ) : d.kind === 'radiology' ? (
                  <ScanLine />
                ) : (
                  <FlaskConical />
                )}
              </div>
              <h3>{d.name}</h3>
              <p>{destinationLabels[d.kind]}</p>
              {badge(d.waiting ? 'registered' : 'ready')}
              <a
                aria-disabled={!openDepartment(d)}
                className="cx-button secondary"
                href={openDepartment(d) ? '/complex/departments/' + d.id : undefined}
              >
                فتح القسم <ArrowUpRight size={17} />
              </a>
              <small>حسب صلاحيات الحساب</small>
            </article>
          ))}
      </div>
    ) : (
      <Empty>فعّل أقسام المجمع من زر «إضافة قسم».</Empty>
    );
  const periods = (
    <div className="cx-period">
      <label>
        من
        <input
          aria-label="بداية الفترة"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
      </label>
      <label>
        إلى
        <input
          aria-label="نهاية الفترة"
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </label>
    </div>
  );
  return (
    <div className="cx-shell unified-workspace" dir="rtl" inert={!ready}>
      <WorkspaceHeading>
        <button
          className="icon-button workspace-drawer-toggle"
          aria-label="فتح قائمة المجمع"
          aria-expanded={mobile}
          onClick={() => setMobile(!mobile)}
        >
          <Menu />
        </button>
        <SystemIcon />
        <div>
          <strong>{data.organization.name}</strong>
          <small>{data.organization.governorate}</small>
        </div>
      </WorkspaceHeading>

      {mobile && (
        <button
          className="workspace-drawer-scrim"
          aria-label="إغلاق قائمة المجمع"
          onClick={() => setMobile(false)}
        />
      )}
      <WorkspaceSidebar
        onClose={() => setMobile(false)}
        className={`cx-sidebar ${mobile ? 'open' : ''}`}
        account={{ name: identity.user.name, logoutDisabled: busy }}
        identity={data.organization.name}
        label="تنقل المجمع"
        brand={
          <a className="workspace-sidebar-brand" href="/complex">
            <SystemIcon />
            <span className="workspace-sidebar-label">ClinicOS+</span>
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
        {available.map(([key, label, Icon]) => (
          <button
            key={key}
            aria-current={active === key ? 'page' : undefined}
            title={label}
            onClick={() => go(key)}
          >
            <Icon size={22} />
            <span className="workspace-sidebar-label">{label}</span>
          </button>
        ))}
      </WorkspaceSidebar>
      <main className="cx-main workspace-content">
        <header className="cx-heading workspace-section-heading">
          <div>
            <h1>{navigation.find((n) => n[0] === active)?.[1]}</h1>
          </div>
          <div className="actions">
            <button
              className="cx-button secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await refresh();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <RefreshCw size={17} />
              تحديث
            </button>
          </div>
        </header>
        {denied && (
          <p className="ui-error" role="alert">
            ما عندك صلاحية لفتح هذه الصفحة.
          </p>
        )}
        {error && (
          <p className="ui-error" role="alert">
            {error}
          </p>
        )}
        {active === 'overview' && (
          <>
            <div className="cx-toolbar cx-overview-actions">
              <div className="actions">
                {can('staff.manage') && (
                  <button className="cx-button secondary" onClick={() => action('member')}>
                    <Plus size={18} />
                    إضافة عضو
                  </button>
                )}
                {can('queue.manage') && (
                  <button className="cx-button" onClick={() => go('reception')}>
                    <Users size={18} />
                    فتح الاستقبال المشترك
                  </button>
                )}
              </div>
            </div>
            <div className="cx-metrics">
              {metric('المراجعون اليوم', data.summary.visitors || 0)}
              {metric('المنتظرون الآن', data.summary.waiting)}
              {metric('الزيارات المكتملة', data.summary.completed, CheckCircle2)}
              {metric(
                'المقبوض اليوم',
                data.summary.received === null ? 'حسب الصلاحية' : money(data.summary.received),
                Wallet,
              )}
              {metric(
                'المصروفات اليوم',
                data.summary.expenses === null ? 'حسب الصلاحية' : money(data.summary.expenses),
                Wallet,
              )}
            </div>
            {!!data.departmentStats?.length && (
              <section className="cx-panel">
                <h2>الأقسام اليوم</h2>
                <div className="cx-metrics">
                  {data.departmentStats.map((d) =>
                    metric(
                      d.name + ' — ' + d.label,
                      d.total,
                      d.kind === 'pharmacy' ? Pill : FlaskConical,
                      d.destinationId,
                    ),
                  )}
                </div>
              </section>
            )}
            <section className="cx-panel">
              <h2>
                <Stethoscope />
                الأطباء والعيادات
              </h2>
              {doctors(data.destinations.filter((d) => d.kind === 'doctor'))}
            </section>
            <div className="cx-columns">
              <section className="cx-panel">
                <h2>
                  <Layers />
                  الأقسام المفعّلة
                </h2>
                {departments()}
              </section>
              <section className="cx-panel">
                <h2>
                  <AlertTriangle />
                  تنبيهات تحتاج متابعة
                </h2>
                <p className="cx-alert">
                  طلبات بانتظار الاعتماد:{' '}
                  {number(data.referrals.filter((r) => r.status === 'review').length)}
                </p>
                {stock && (
                  <p className="cx-alert">
                    أصناف قاربت النفاد:{' '}
                    {number(data.inventory.filter((i) => i.quantity <= i.lowThreshold).length)}
                  </p>
                )}
                {can('finance.manage') && (
                  <p className="cx-alert">مستحقات غير مسددة: {number(data.dues.length)}</p>
                )}
                <p className="cx-help">لا تظهر تفاصيل السجل الطبي إلا للحسابات المخوّلة.</p>
              </section>
            </div>
          </>
        )}
        {active === 'reception' && (
          <>
            <div className="cx-toolbar">
              <SearchField
                value={search}
                set={setSearch}
                label="ابحث بالاسم أو الهاتف أو رقم الملف"
              />
              {can('patients.manage') && data.organizationWide && (
                <button className="cx-button" onClick={() => action('person')}>
                  <Plus size={18} />
                  تسجيل مراجع جديد
                </button>
              )}
              <button
                className="cx-button secondary"
                disabled={!data.people.length || !options.length}
                onClick={() => action('queue')}
              >
                إضافة للدور
              </button>
            </div>
            <div className="cx-columns">
              <section className="cx-panel">
                <h2>ملفات المراجعين</h2>
                <Table
                  headers={['الملف', 'المراجع', 'الهاتف', 'الإجراء']}
                  rows={data.people
                    .filter((p) => (p.name + ' ' + p.phone + ' ' + p.fileNumber).includes(search))
                    .map((p) => [
                      number(p.fileNumber),
                      p.name,
                      p.phone || '—',
                      <button
                        className="cx-button secondary"
                        onClick={() => {
                          setNotice(p.id);
                          setModal('queue');
                        }}
                      >
                        إضافة للدور
                      </button>,
                    ])}
                />
              </section>
              <section className="cx-panel">
                <h2>ملف واحد للمراجع</h2>
                <p>
                  اختار المراجع الموجود قبل إنشاء ملف جديد. الوجهة والغرفة وعدد المنتظرين تظهر قبل
                  تأكيد الإضافة.
                </p>
              </section>
            </div>
            <section className="cx-panel">
              <div className="cx-toolbar">
                <h2>جدول الدور</h2>
                <label>
                  تاريخ دور المجمع
                  <input
                    aria-label="تاريخ دور المجمع"
                    type="date"
                    value={data.queueDay || baghdadDay()}
                    onChange={async (e) => {
                      setError('');
                      try {
                        setData(await api(base + '?day=' + e.target.value));
                      } catch (e) {
                        setError((e as Error).message);
                      }
                    }}
                  />
                </label>
                <select
                  aria-label="فلتر وجهة الدور"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">كل الوجهات</option>
                  {options.map((o) => (
                    <option value={o.value} key={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="فلتر حالة الدور"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                >
                  <option value="">كل الحالات</option>
                  {['arrived', 'booked', 'in_progress', 'completed'].map((s) => (
                    <option value={s} key={s}>
                      {statuses[s]}
                    </option>
                  ))}
                </select>
              </div>
              <Table
                headers={[
                  'رقم الدور',
                  'المراجع',
                  'الوجهة',
                  'الغرفة',
                  'الحالة',
                  'الموعد',
                  'الإجراء',
                ]}
                rows={data.queues
                  .filter(
                    (q) =>
                      (!filter || q.destinationId === filter) && (!state || q.status === state),
                  )
                  .map((q) => [
                    number(q.number),
                    q.person?.name || 'ملف ' + fileNumbers.get(q.personId),
                    destName(q.destinationId),
                    destinations.get(q.destinationId)?.room || '—',
                    badge(q.status),
                    q.appointmentTime || 'تسلسل مباشر',
                    ['booked', 'arrived'].includes(q.status) && (
                      <div className="actions">
                        {q.status === 'booked' && q.day === today && (
                          <button
                            className="cx-button secondary"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setError('');
                              try {
                                await api(base + '/queue/' + q.id, { status: 'arrived' }, 'PATCH');
                                await refresh();
                              } catch (e) {
                                setError((e as Error).message);
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            تأكيد الوصول
                          </button>
                        )}
                        <button
                          className="cx-button secondary"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setError('');
                            try {
                              await api(base + '/queue/' + q.id, { status: 'cancelled' }, 'PATCH');
                              await refresh();
                            } catch (e) {
                              setError((e as Error).message);
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          إلغاء الحجز
                        </button>
                      </div>
                    ),
                  ])}
              />
            </section>
          </>
        )}
        {active === 'doctors' && (
          <>
            <div className="cx-toolbar">
              <SearchField value={search} set={setSearch} label="ابحث باسم الطبيب أو الاختصاص" />
              {can('branches.manage') && data.organizationWide && (
                <button className="cx-button" onClick={() => action('doctor')}>
                  <Plus size={18} />
                  إضافة طبيب
                </button>
              )}
            </div>
            <div className="cx-columns">
              <section>
                {doctors(
                  data.destinations.filter(
                    (d) => d.kind === 'doctor' && (d.name + ' ' + d.specialty).includes(search),
                  ),
                )}
              </section>
              <section className="cx-panel">
                <h2>تفاصيل الطبيب</h2>
                {selected ? (
                  <>
                    <h3>{selected.name}</h3>
                    <p>{selected.specialty || 'لم يُحدد الاختصاص'}</p>
                    <p>الغرفة: {selected.room || 'غير محددة'}</p>
                    <p>الدوام: {selected.schedule || 'غير محدد'}</p>
                    <p>المنتظرون: {number(destinations.get(selected.id)?.waiting || 0)}</p>
                    <div className="cx-stack">
                      {can('queue.manage') && (
                        <button className="cx-button" onClick={() => go('reception', selected.id)}>
                          عرض الدور
                        </button>
                      )}
                      {can('branches.manage') && (
                        <button
                          className="cx-button secondary"
                          onClick={() => action('editDestination', selected)}
                        >
                          تعديل الدوام والغرفة
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <Empty>اختار «إدارة العيادة» لعرض التفاصيل.</Empty>
                )}
              </section>
            </div>
          </>
        )}
        {active === 'departments' && (
          <>
            <div className="cx-toolbar">
              <p>مساحات عمل الأقسام المفعّلة</p>
              {can('branches.manage') && data.organizationWide && (
                <button className="cx-button" onClick={() => action('department')}>
                  <Plus size={18} />
                  إضافة قسم
                </button>
              )}
              {can('clinical.manage') && (
                <button
                  className="cx-button secondary"
                  disabled={!data.people.length}
                  onClick={() => action('referral')}
                >
                  طلب داخلي جديد
                </button>
              )}
            </div>
            <section className="cx-panel">{departments()}</section>
            <section className="cx-panel">
              <h2>الطلبات الداخلية</h2>
              <Table
                headers={['الطلب', 'الملف', 'العيادة المرسلة', 'القسم المستلم', 'الخدمة', 'الحالة']}
                rows={data.referrals.map((r) => [
                  r.id.slice(0, 8),
                  r.person?.name || 'ملف مرتبط',
                  destName(r.fromId),
                  destName(r.toId),
                  r.service,
                  badge(r.status),
                ])}
              />
            </section>
          </>
        )}
        {active === 'team' && (
          <>
            <div className="cx-toolbar">
              <SearchField value={search} set={setSearch} label="ابحث باسم العضو أو اسم المستخدم" />
              <select
                aria-label="تصفية الأدوار"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">كل الأدوار</option>
                {['doctor', 'reception', 'lab', 'pharmacy', 'manager'].map((v) => (
                  <option value={v} key={v}>
                    {roleNames[v]}
                  </option>
                ))}
              </select>
              {data.organizationWide && (
                <button className="cx-button" onClick={() => action('member')}>
                  <Plus size={18} />
                  إضافة عضو
                </button>
              )}
            </div>
            <div className="cx-columns">
              <section className="cx-panel">
                <Table
                  headers={['العضو', 'الدور', 'نطاق العمل', 'الحالة', 'التفاصيل']}
                  rows={data.staff
                    .filter(
                      (m) =>
                        (m.user.name + ' ' + m.user.username).includes(search) &&
                        (!filter || memberRole(m) === filter),
                    )
                    .map((m) => [
                      <>
                        <b>{m.user.name}</b>
                        <small dir="ltr">{m.user.username}</small>
                      </>,
                      roleNames[memberRole(m)],
                      m.organizationWide
                        ? 'جميع مواقع المجمع'
                        : m.branches.map((b) => branchNames.get(b.branchId) || 'موقع').join('، ') ||
                          'بدون موقع',
                      badge(m.active && m.user.active ? 'ready' : 'stopped'),
                      <button className="cx-button secondary" onClick={() => setMember(m)}>
                        عرض
                      </button>,
                    ])}
                />
              </section>
              <section className="cx-panel">
                <h2>صلاحيات العضو</h2>
                {member ? (
                  <>
                    <h3>{member.user.name}</h3>
                    <div className="cx-grants">
                      {member.role.permissions.map((p) => (
                        <span className="cx-badge" key={p}>
                          {ar[p as keyof typeof ar] || p}
                        </span>
                      ))}
                    </div>
                    {can('roles.manage') &&
                      member.role.systemKey !== 'owner' &&
                      member.user.id !== identity.user.id && (
                        <button className="cx-button" onClick={() => setModal('editMember')}>
                          تعديل الصلاحيات
                        </button>
                      )}
                  </>
                ) : (
                  <Empty>اختار عضواً لعرض صلاحياته.</Empty>
                )}
              </section>
            </div>
          </>
        )}
        {active === 'accounts' && (
          <>
            <div className="cx-toolbar">
              {periods}
              <select
                aria-label="القسم المالي"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">كل الأقسام</option>
                {options.map((o) => (
                  <option value={o.value} key={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button
                className="cx-button"
                disabled={!options.length}
                onClick={() => action('ledger')}
              >
                تسجيل دفعة
              </button>
            </div>
            <div className="cx-metrics three">
              {metric('المقبوض', money(receipts), Wallet)}
              {metric('المصروفات', money(expenses), Wallet)}
              {metric('الصافي النقدي', money(receipts - expenses), Wallet)}
            </div>
            <Tabs
              values={['الإيرادات', 'المصروفات', 'المستحقات']}
              value={tab || 'الإيرادات'}
              set={setTab}
            />
            <section className="cx-panel">
              {tab === 'المستحقات' ? (
                <Table
                  headers={['المرجع', 'البيان', 'الإجمالي', 'المدفوع', 'المتبقي']}
                  rows={data.dues.map((d) => [
                    d.reference.slice(0, 8),
                    d.description,
                    money(d.total),
                    money(d.paid),
                    money(d.total - d.paid),
                  ])}
                />
              ) : (
                <Table
                  headers={['التاريخ', 'القسم', 'البيان', 'المبلغ']}
                  rows={financial
                    .filter((l) => l.kind === (tab === 'المصروفات' ? 'expense' : 'receipt'))
                    .map((l) => [
                      date(l.day),
                      destName(l.destinationId),
                      l.description,
                      money(l.amount),
                    ])}
                />
              )}
            </section>
            <section className="cx-panel">
              <h2>توزيع المقبوض حسب القسم</h2>
              {data.destinations.map((d) => (
                <div className="cx-row" key={d.id}>
                  <span>{d.name}</span>
                  <strong>{money(byDestination.get(d.id) ?? 0)}</strong>
                </div>
              ))}
            </section>
            <p className="cx-help">
              الصافي النقدي هو المقبوض ناقص المدفوع فعلياً؛ ليس ربحاً محاسبياً. الدفعة غير المرتبطة
              بزيارة تُسجّل حركة نقدية مستقلة.
            </p>
          </>
        )}
        {active === 'inventory' && (
          <>
            <div className="cx-toolbar">
              <Tabs
                values={['المخزون', 'المشتريات', 'المورّدون']}
                value={tab || 'المخزون'}
                set={setTab}
              />
              <button
                className="cx-button"
                disabled={!options.length}
                onClick={() => action('purchase')}
              >
                تسجيل شراء
              </button>
              <button
                className="cx-button secondary"
                disabled={!data.inventory.length}
                onClick={() => action('transfer')}
              >
                نقل بين الأقسام
              </button>
            </div>
            <section className="cx-panel">
              {tab === 'المشتريات' ? (
                <Table
                  headers={[
                    'التاريخ',
                    'الموقع',
                    'الصنف',
                    'المورد',
                    'قيمة الشراء',
                    'المدفوع عند الشراء',
                  ]}
                  rows={data.events
                    .filter((e) => e.action === 'stock.purchase')
                    .map((e) => {
                      const a = e.after as Record<string, string>;
                      return [
                        date(e.day),
                        destName(e.destinationId),
                        a?.name,
                        a?.supplier || '—',
                        money(Number(a.quantity) * Number(a.unitCost)),
                        money(e.amount),
                      ];
                    })}
                />
              ) : tab === 'المورّدون' ? (
                <Table
                  headers={['اسم المورّد', 'عدد المشتريات']}
                  rows={[
                    ...new Set(
                      data.events
                        .filter((e) => e.action === 'stock.purchase')
                        .map((e) => (e.after as any)?.supplier)
                        .filter(Boolean),
                    ),
                  ].map((s) => [
                    s,
                    data.events.filter((e) => (e.after as any)?.supplier === s).length,
                  ])}
                />
              ) : (
                <Table
                  headers={['الصنف', 'الموقع', 'الكمية', 'الحالة', 'حركة الصنف']}
                  rows={data.inventory.map((i) => [
                    i.name,
                    branchNames.get(i.branchId),
                    number(i.quantity),
                    badge(i.quantity <= i.lowThreshold ? 'مخزون منخفض' : 'ready'),
                    <button
                      className="cx-button secondary"
                      onClick={() => {
                        setNotice(i.id);
                        setModal('movements');
                      }}
                    >
                      عرض الحركة
                    </button>,
                  ])}
                />
              )}
            </section>
            <p className="cx-help">
              هذا مخزون مستلزمات المجمع المرتبط بالمواقع. مخزون الأدوية وتشغيلاتها يبقى داخل
              PharmaOS ولا يُنقل عبر تسوية مستلزمات عامة.
            </p>
          </>
        )}
        {active === 'activity' && (
          <>
            <div className="cx-toolbar">
              <SearchField value={search} set={setSearch} label="ابحث بالإجراء أو المنفّذ" />
              {periods}
              <select
                aria-label="قسم سجل النشاط"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">كل الأقسام</option>
                {options.map((o) => (
                  <option value={o.value} key={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="نوع الإجراء"
                value={state}
                onChange={(e) => setState(e.target.value)}
              >
                <option value="">كل الإجراءات</option>
                {[...new Set(data.events.map((e) => e.action))].map((a) => (
                  <option key={a} value={a}>
                    {actionLabels[a] || a}
                  </option>
                ))}
              </select>
            </div>
            <div className="cx-columns">
              <section className="cx-panel">
                <Table
                  headers={['الوقت', 'المنفّذ', 'الإجراء', 'القسم', 'التفاصيل']}
                  rows={data.events
                    .filter(
                      (e) =>
                        e.day >= from &&
                        e.day <= to &&
                        (!filter || filter === e.destinationId) &&
                        (!state || state === e.action) &&
                        (e.actorName + ' ' + (actionLabels[e.action] || e.action)).includes(search),
                    )
                    .map((e) => [
                      eventTime.format(new Date(e.createdAt)),
                      e.actorName,
                      actionLabels[e.action] || e.action,
                      destName(e.destinationId),
                      <button className="cx-button secondary" onClick={() => setEvent(e)}>
                        عرض
                      </button>,
                    ])}
                />
              </section>
              <section className="cx-panel">
                <h2>تفاصيل الحدث</h2>
                {event ? (
                  <>
                    <h3>{actionLabels[event.action] || event.action}</h3>
                    <p>{event.actorName}</p>
                    <h4>قبل</h4>
                    <EventValues value={event.before} />
                    <h4>بعد</h4>
                    <EventValues value={event.after} />
                    <p className="cx-help">للقراءة فقط</p>
                  </>
                ) : (
                  <Empty>اختار حدثاً لعرض تفاصيله.</Empty>
                )}
              </section>
            </div>
          </>
        )}
        {active === 'waiting' && (
          <section className="cx-panel">
            <h2>شاشة انتظار المجمع</h2>
            <p>
              اختر العرض الشامل أو شاشة خاصة لطبيب. تحتاج شاشة التلفزيون إلى جلسة حساب مخوّل؛ لا
              تُعرض السجلات الطبية.
            </p>
            <a
              className="cx-button"
              href={'/waiting?org=' + organizationId}
              target="_blank"
              rel="noopener noreferrer"
            >
              فتح الشاشة الشاملة
            </a>
            <div className="cx-stack">
              {data.destinations
                .filter((d) => d.kind === 'doctor' && d.active)
                .map((d) => (
                  <a
                    key={d.id}
                    className="cx-button secondary"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={'/waiting?org=' + organizationId + '&branch=' + d.branchId}
                  >
                    شاشة {d.name} — {d.room}
                  </a>
                ))}
            </div>
          </section>
        )}
        {active === 'settings' && (
          <SettingsTabs
            label="تبويبات إعدادات المجمع"
            tabs={[
              ...(can('settings.manage')
                ? [
                    {
                      id: 'profile',
                      label: 'بيانات المجمع',
                      content: (
                        <section className="cx-panel">
                          <h2>بيانات المجمع</h2>
                          <p>{data.organization.name}</p>
                          <button className="cx-button" onClick={() => action('profile')}>
                            تعديل وحفظ الإعدادات
                          </button>
                        </section>
                      ),
                    },
                    {
                      id: 'hours',
                      label: 'الغرف والدوام',
                      content: (
                        <section className="cx-panel">
                          <h2>الغرف والدوام</h2>
                          <p>{data.profile?.rooms || 'لم تُحدد الغرف بعد'}</p>
                          <p>{data.profile?.hours || 'الدوام غير محدد'}</p>
                          <button className="cx-button" onClick={() => action('profile')}>
                            تعديل وحفظ الإعدادات
                          </button>
                          <p className="cx-help">
                            عيّن الغرفة والدوام لكل طبيب من صفحة الأطباء والعيادات.
                          </p>
                        </section>
                      ),
                    },
                    {
                      id: 'queue',
                      label: 'قواعد الدور',
                      content: (
                        <section className="cx-panel">
                          <h2>قواعد الدور</h2>
                          <p>
                            {data.profile?.queueNote ||
                              'تسلسل يومي مستقل لكل وجهة؛ الإضافة تكون بحالة وصل.'}
                          </p>
                          <button className="cx-button" onClick={() => action('profile')}>
                            تعديل وحفظ الإعدادات
                          </button>
                        </section>
                      ),
                    },
                    {
                      id: 'appearance',
                      label: 'المظهر',
                      content: (
                        <section className="cx-panel">
                          <h2>معاينة المظهر</h2>
                          <p>نفس التفضيل المستخدم في الشريط العلوي، ويُحفظ بعد التحديث.</p>
                          <ThemeSwitch label="مظهر المجمع" />
                          <div className="cx-doctor">
                            <h3>بطاقة معاينة</h3>
                            <p>مثال للنص والحقول والبطاقات بالمظهر المختار.</p>
                            <button className="cx-button">إجراء رئيسي</button>
                          </div>
                        </section>
                      ),
                    },
                  ]
                : []),
              {
                id: 'notifications',
                label: 'الإشعارات',
                content: (
                  <section className="cx-panel">
                    <h2>إعدادات الإشعارات</h2>
                    <p>لا توجد إعدادات إشعارات لهذا النظام حالياً.</p>
                  </section>
                ),
              },
              { id: 'contact', label: 'التواصل', content: null },
              { id: 'security', label: 'الحساب والأمان', content: <PasswordChange /> },
              ...(data.owner
                ? [
                    {
                      id: 'export',
                      label: 'تصدير البيانات',
                      content: <DataExport organizationId={organizationId} />,
                    },
                  ]
                : []),
            ]}
          />
        )}
      </main>
      {modal === 'person' && (
        <EntryDialog
          title="تسجيل مراجع جديد"
          fields={[
            { name: 'name', label: 'اسم المراجع' },
            { name: 'phone', label: 'الهاتف', required: false },
          ]}
          onClose={close}
          onSave={async (d, key) => {
            await api(base + '/people', { ...d, requestKey: key });
            await done();
          }}
        />
      )}
      {modal === 'queue' && (
        <QueueDialog
          data={data}
          selectedPerson={notice}
          onClose={close}
          onSave={async (d, key) => {
            await api(base + '/queue', { ...d, requestKey: key });
            await done();
          }}
        />
      )}
      {(modal === 'doctor' || modal === 'department' || modal === 'editDestination') && (
        <DestinationDialog
          modal={modal}
          data={data}
          selected={selected}
          base={base}
          onClose={close}
          onDone={done}
        />
      )}

      {(modal === 'member' || modal === 'editMember') && (
        <MemberDialog
          editing={modal === 'editMember' ? member : null}
          data={data}
          onClose={close}
          onSave={async (d) => {
            await api(
              base + '/team' + (modal === 'editMember' ? '/' + member!.id : ''),
              d,
              modal === 'editMember' ? 'PATCH' : 'POST',
            );
            setMember(null);
            await done();
          }}
        />
      )}
      {modal === 'referral' && (
        <EntryDialog
          title="طلب داخلي جديد"
          fields={[
            {
              name: 'personId',
              label: 'المراجع',
              options: data.people.map((p) => ({
                value: p.id,
                label: p.name + ' — ملف ' + p.fileNumber,
              })),
            },
            {
              name: 'fromId',
              label: 'العيادة المرسلة',
              options: data.destinations
                .filter((d) => d.kind === 'doctor')
                .map((d) => ({ value: d.id, label: d.name })),
            },
            {
              name: 'toId',
              label: 'القسم المستلم',
              options: data.destinations
                .filter((d) => d.kind !== 'doctor' && d.active)
                .map((d) => ({ value: d.id, label: d.name })),
            },
            { name: 'service', label: 'الخدمة المطلوبة' },
          ]}
          onClose={close}
          onSave={async (d, key) => {
            await api(base + '/referrals', { ...d, requestKey: key });
            await done();
          }}
        />
      )}
      {modal === 'ledger' && (
        <EntryDialog
          title="تسجيل دفعة"
          notice="اربط المقبوض بزيارة أو المصروف بشراء مستلزمات لتسديد مستحقه، واختر نفس الموقع. باقي الدفعات حركات مستقلة."
          fields={[
            {
              name: 'kind',
              label: 'نوع الحركة',
              options: [
                { value: 'cash.receipt', label: 'مقبوض' },
                { value: 'cash.expense', label: 'مصروف' },
              ],
            },
            { name: 'destinationId', label: 'الموقع أو القسم', options },
            { name: 'amount', label: 'المبلغ — د.ع', type: 'number', min: 1 },
            { name: 'day', label: 'تاريخ الاستلام', type: 'date', value: baghdadDay() },
            { name: 'description', label: 'البيان' },
            {
              name: 'visitId',
              label: 'ربط بزيارة مستحقة',
              required: false,
              options: [
                { value: '', label: 'حركة نقدية مستقلة' },
                ...data.dues
                  .filter((d) => d.description === 'زيارة')
                  .map((d) => ({
                    value: d.reference,
                    label: d.reference.slice(0, 8) + ' — ' + money(d.total - d.paid),
                  })),
              ],
            },
            {
              name: 'purchaseId',
              label: 'تسديد شراء مستلزمات',
              required: false,
              options: [
                { value: '', label: 'بدون ربط بشراء' },
                ...data.dues
                  .filter((d) => d.description === 'شراء مستلزمات')
                  .map((d) => ({
                    value: d.reference,
                    label: d.reference.slice(0, 8) + ' — ' + money(d.total - d.paid),
                  })),
              ],
            },
          ]}
          onClose={close}
          onSave={async (d, key) => {
            await api(base + '/ledger', {
              ...d,
              amount: Number(d.amount),
              visitId: d.visitId || undefined,
              purchaseId: d.purchaseId || undefined,
              requestKey: key,
            });
            await done();
          }}
        />
      )}
      {(modal === 'purchase' || modal === 'transfer') && (
        <EntryDialog
          title={modal === 'purchase' ? 'تسجيل شراء' : 'نقل بين الأقسام'}
          fields={[
            { name: 'destinationId', label: 'الموقع المصدر', options },
            { name: 'quantity', label: 'الكمية', type: 'number', min: 1 },
            ...(modal === 'purchase'
              ? [
                  { name: 'name', label: 'اسم الصنف' },
                  { name: 'unitCost', label: 'تكلفة الوحدة — د.ع', type: 'number' },
                  { name: 'paid', label: 'المدفوع الآن — د.ع', type: 'number', value: '0', min: 0 },
                  { name: 'supplier', label: 'المورّد', required: false },
                ]
              : [
                  {
                    name: 'itemId',
                    label: 'الصنف',
                    options: data.inventory.map((i) => ({
                      value: i.id,
                      label: i.name + ' — ' + branchNames.get(i.branchId),
                    })),
                  },
                  { name: 'toId', label: 'الموقع المستلم', options },
                ]),
          ]}
          onClose={close}
          onSave={async (d, key) => {
            await api(base + '/stock', {
              ...d,
              kind: modal === 'purchase' ? 'stock.purchase' : 'stock.transfer',
              quantity: Number(d.quantity),
              ...(modal === 'purchase'
                ? { unitCost: Number(d.unitCost), paid: Number(d.paid) }
                : {}),
              requestKey: key,
            });
            await done();
          }}
        />
      )}
      {modal === 'profile' && (
        <EntryDialog
          title="إعدادات المجمع"
          fields={[
            { name: 'name', label: 'اسم المجمع', value: data.organization.name },
            {
              name: 'phone',
              label: 'رقم التواصل',
              value: data.organization.phone,
              required: false,
            },
            {
              name: 'governorate',
              label: 'المحافظة',
              value: data.organization.governorate,
              required: false,
            },
            {
              name: 'rooms',
              label: 'الغرف',
              type: 'textarea',
              value: data.profile?.rooms,
              required: false,
            },
            {
              name: 'hours',
              label: 'الدوام العام',
              type: 'textarea',
              value: data.profile?.hours,
              required: false,
            },
            {
              name: 'queueNote',
              label: 'تعليمات الدور',
              type: 'textarea',
              value: data.profile?.queueNote,
              required: false,
            },
          ]}
          onClose={close}
          onSave={async (d) => {
            await api(base + '/profile', d, 'PATCH');
            await done();
          }}
        />
      )}
      {modal === 'movements' && (
        <EntryDialog
          title="حركة الصنف — للقراءة فقط"
          fields={[]}
          onClose={close}
          onSave={async () => close()}
        >
          <div className="full">
            {data.events
              .filter((e) => e.targetId === notice)
              .map((e) => (
                <p key={e.id}>
                  {date(e.day)} — {actionLabels[e.action] || e.action}
                </p>
              ))}
          </div>
        </EntryDialog>
      )}
    </div>
  );
}
function SearchField({
  value,
  set,
  label,
}: {
  value: string;
  set: (s: string) => void;
  label: string;
}) {
  return (
    <label className="cx-search">
      <Search size={20} />
      <input
        dir="auto"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
function Table({ headers, rows }: { headers: string[]; rows: React.ReactNode[][] }) {
  return rows.length ? (
    <div className="cx-table">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, n) => (
                <td key={n}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty>لا يوجد سجلات مطابقة بعد.</Empty>
  );
}
function Tabs({
  values,
  value,
  set,
}: {
  values: string[];
  value: string;
  set: (s: string) => void;
}) {
  return (
    <div className="cx-tabs" role="tablist">
      {values.map((v) => (
        <button role="tab" aria-selected={value === v} onClick={() => set(v)} key={v}>
          {v}
        </button>
      ))}
    </div>
  );
}
function QueueDialog({
  data,
  selectedPerson,
  onClose,
  onSave,
}: {
  data: ComplexData;
  selectedPerson: string;
  onClose: () => void;
  onSave: (data: Record<string, unknown>, key: string) => Promise<void>;
}) {
  const [bookingDay, setBookingDay] = useState(baghdadDay()),
    [walkIn, setWalkIn] = useState(true),
    [time, setTime] = useState('');
  const [destination, setDestination] = useState(data.destinations.find((d) => d.active)?.id || ''),
    d = data.destinations.find((d) => d.id === destination);
  return (
    <EntryDialog
      title="إضافة للدور"
      fields={[
        {
          name: 'personId',
          label: 'المراجع',
          value: selectedPerson || data.people[0]?.id,
          options: data.people.map((p) => ({
            value: p.id,
            label: p.name + ' — ملف ' + p.fileNumber,
          })),
        },
      ]}
      onClose={onClose}
      onSave={(v, key) =>
        onSave(
          { ...v, day: bookingDay, walkIn, appointmentTime: walkIn ? null : time || null },
          key,
        )
      }
    >
      <label>
        الطبيب أو القسم
        <select
          aria-label="الطبيب أو القسم"
          name="destinationId"
          required
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
        >
          {data.destinations
            .filter((d) => d.active)
            .map((d) => (
              <option value={d.id} key={d.id}>
                {d.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={walkIn}
          onChange={(e) => {
            setWalkIn(e.target.checked);
            if (e.target.checked) setBookingDay(baghdadDay());
          }}
        />
        حضور مباشر الآن
      </label>
      {!walkIn && (
        <>
          <label>
            تاريخ حجز المجمع
            <input
              type="date"
              aria-label="تاريخ حجز المجمع"
              min={baghdadDay()}
              required
              value={bookingDay}
              onChange={(e) => {
                setBookingDay(e.target.value);
                setTime('');
              }}
            />
          </label>
          <label>
            وقت حجز المجمع
            {d?.workSchedule ? (
              <select
                aria-label="وقت حجز المجمع"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
              >
                <option value="">اختر وقتاً</option>
                {scheduleSlots(d.workSchedule, bookingDay).map((t) => (
                  <option value={t} key={t}>
                    {t}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="time"
                aria-label="وقت حجز المجمع"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            )}
          </label>
        </>
      )}
      {d?.workSchedule && (
        <p className="full">
          سعة الموعد {d.workSchedule.capacity} · مدة الموعد {d.workSchedule.slotMinutes} دقيقة؛
          يتحقق الخادم من السعة عند الحفظ.
        </p>
      )}
      <div className="preview-summary full">
        <span>الغرفة: {d?.room || 'غير محددة'}</span>
        <span>المنتظرون: {number(d?.waiting || 0)}</span>
        <span>رقم مستقل لكل وجهة، ويُحدد نهائياً عند الحفظ.</span>
      </div>
    </EntryDialog>
  );
}
const roleNames: Record<string, string> = {
  manager: 'إدارة المجمع',
  doctor: 'طبيب',
  reception: 'استقبال',
  lab: 'مختبر',
  pharmacy: 'صيدلية',
};
function memberRole(m: ComplexMember) {
  return m.role.systemKey === 'owner'
    ? 'manager'
    : m.role.permissions.includes('clinical.manage')
      ? 'doctor'
      : m.role.permissions.includes('lab.results')
        ? 'lab'
        : m.role.permissions.includes('pharmacy.sell')
          ? 'pharmacy'
          : m.role.permissions.includes('queue.manage')
            ? 'reception'
            : 'manager';
}
function MemberDialog({
  editing,
  data,
  onClose,
  onSave,
}: {
  editing: ComplexMember | null;
  data: ComplexData;
  onClose: () => void;
  onSave: (body: unknown) => Promise<void>;
}) {
  const presets: Record<string, string[]> = {
    reception: ['workspace.view', 'patients.manage', 'queue.manage'],
    doctor: [
      'workspace.view',
      'patients.manage',
      'queue.manage',
      'clinical.manage',
      'finance.manage',
    ],
    lab: ['workspace.view', 'lab.requests', 'lab.results'],
    pharmacy: ['workspace.view', 'pharmacy.sell', 'pharmacy.manage'],
    manager: [
      'workspace.view',
      'branches.manage',
      'staff.manage',
      'roles.manage',
      'settings.manage',
      'audit.view',
      'finance.manage',
    ],
  };
  const [grants, setGrants] = useState(editing?.role.permissions || presets.reception);
  return (
    <EntryDialog
      title={editing ? 'تعديل صلاحيات العضو' : 'إضافة عضو'}
      notice="كلمة المرور مؤقتة، ويُطلب تغييرها عند أول دخول. لا تُسجّل كلمة المرور في سجل النشاط."
      fields={
        editing
          ? [
              {
                name: 'active',
                label: 'حالة العضو',
                value: editing.active ? 'true' : 'false',
                options: [
                  { value: 'true', label: 'مفعّل' },
                  { value: 'false', label: 'موقوف' },
                ],
              },
            ]
          : [
              { name: 'name', label: 'اسم العضو' },
              { name: 'username', label: 'اسم المستخدم' },
              { name: 'password', label: 'كلمة مرور مؤقتة', type: 'password' },
            ]
      }
      onClose={onClose}
      onSave={async (d) => {
        const branchIds = data.destinations
            .filter((v) => d['branch_' + v.branchId] === 'on')
            .map((v) => v.branchId),
          labScopes = [
            ...new Set(
              data.destinations
                .filter(
                  (v) =>
                    v.kind !== 'doctor' && v.kind !== 'pharmacy' && d['scope_' + v.kind] === 'on',
                )
                .map((v) => v.kind),
            ),
          ];
        await onSave({
          ...(!editing
            ? { name: d.name, username: d.username, password: d.password }
            : { active: d.active === 'true' }),
          permissions: grants,
          branchIds,
          labScopes,
          organizationWide: d.wide === 'true',
        });
      }}
    >
      <label>
        قالب الدور
        <select
          onChange={(e) =>
            setGrants(
              presets[e.target.value].filter((p) => data.owner || data.permissions.includes(p)),
            )
          }
          defaultValue="reception"
        >
          {Object.entries(roleNames).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label>
        نطاق العمل
        <select name="wide" defaultValue={editing?.organizationWide ? 'true' : 'false'}>
          <option value="false">مواقع محددة</option>
          <option value="true">جميع مواقع المجمع</option>
        </select>
      </label>
      <fieldset className="full">
        <legend>الصلاحيات</legend>
        {permissions
          .filter((p) => data.owner || data.permissions.includes(p))
          .map((p) => (
            <label className="cx-check" key={p}>
              <input
                type="checkbox"
                checked={grants.includes(p)}
                onChange={(e) =>
                  setGrants((v) => (e.target.checked ? [...v, p] : v.filter((k) => k !== p)))
                }
              />
              {ar[p as keyof typeof ar] || p}
            </label>
          ))}
      </fieldset>
      <fieldset className="full">
        <legend>المواقع المصرّح بها</legend>
        {data.destinations.map((v) => (
          <label className="cx-check" key={v.id}>
            <input
              type="checkbox"
              name={'branch_' + v.branchId}
              defaultChecked={editing?.branches.some((b) => b.branchId === v.branchId)}
            />
            {v.name}
          </label>
        ))}
      </fieldset>
      <fieldset className="full">
        <legend>اختصاصات الأقسام المصرّح بها</legend>
        {[
          ...new Set(
            data.destinations
              .filter((v) => v.kind !== 'doctor' && v.kind !== 'pharmacy' && v.active)
              .map((v) => v.kind),
          ),
        ].map((v) => (
          <label className="cx-check" key={v}>
            <input
              type="checkbox"
              name={'scope_' + v}
              defaultChecked={editing?.labScopes.includes(v)}
            />
            {destinationLabels[v]}
          </label>
        ))}
      </fieldset>
    </EntryDialog>
  );
}
const actionLabels: Record<string, string> = {
  'organization.created': 'إنشاء المجمع',
  'client.provisioned': 'تجهيز حساب المجمع',
  'branch.created': 'إضافة موقع',
  'role.created': 'إضافة دور',
  'membership.updated': 'تحديث عضوية',
  'invitation.created': 'إرسال دعوة',
  'invitation.accepted': 'قبول دعوة',
  'settings.updated': 'تحديث الإعدادات',
  'password.changed': 'تغيير كلمة المرور',
  'clinic.settings.updated': 'تحديث إعدادات العيادة',
  'patient.created': 'تسجيل مراجع',
  'patient.updated': 'تحديث بيانات مراجع',
  'patient.health.updated': 'تحديث السجل الصحي',
  'queue.booked': 'حجز دور',
  'visit.started': 'بدء زيارة',
  'visit.draft.saved': 'حفظ مسودة زيارة',
  'visit.completed': 'إكمال زيارة',
  'visit.corrected': 'تصحيح زيارة',
  'visit.discounted': 'تخفيض أجور زيارة',
  'attachment.created': 'إضافة مرفق',
  'attachment.downloaded': 'تنزيل مرفق',
  'payment.received': 'استلام دفعة زيارة',
  'expense.created': 'تسجيل مصروف',
  'expense.paid': 'تسديد مصروف',
  'inventory.purchased': 'شراء مخزون',
  'pharmacy.contact.created': 'تسجيل جهة بالصيدلية',
  'pharmacy.product.created': 'إضافة دواء',
  'pharmacy.purchase.created': 'شراء أدوية',
  'pharmacy.sale.created': 'بيع أدوية',
  'lab.request.created': 'تسجيل طلب مختبر',
  'lab.request.draft': 'حفظ مسودة نتيجة',
  'lab.request.review': 'إرسال نتيجة للاعتماد',
  'lab.request.approved': 'اعتماد نتيجة',
  'lab.request.delivered': 'تسليم نتيجة',
  'system.receipt.created': 'تسجيل دفعة قسم',
  'data.exported': 'تصدير البيانات',
  'complex.person.created': 'تسجيل مراجع',
  'complex.queue.created': 'إضافة للدور',
  'complex.destination.created': 'إضافة عيادة أو قسم',
  'complex.destination.updated': 'تعديل الدوام والغرفة',
  'complex.member.created': 'إضافة عضو',
  'complex.member.updated': 'تعديل صلاحيات عضو',
  'complex.referral.created': 'إرسال طلب داخلي',
  'cash.receipt': 'تسجيل مقبوض',
  'cash.expense': 'تسجيل مصروف',
  'stock.purchase': 'تسجيل شراء',
  'stock.transfer': 'نقل مخزون',
  'complex.profile.updated': 'تحديث بيانات المجمع',
  'complex.visit.paid': 'تسديد مستحق زيارة',
};

function EventValues({ value }: { value: unknown }) {
  const labels: Record<string, string> = {
    name: 'الاسم',
    room: 'الغرفة',
    schedule: 'الدوام',
    specialty: 'الاختصاص',
    active: 'الحالة',
    permissions: 'الصلاحيات',
    phone: 'الهاتف',
    governorate: 'المحافظة',
    quantity: 'الكمية',
    unitCost: 'تكلفة الوحدة',
    paid: 'المدفوع عند الشراء',
    supplier: 'المورّد',
    amount: 'المبلغ',
    day: 'التاريخ',
    description: 'البيان',
    number: 'رقم الدور',
    rooms: 'الغرف',
    hours: 'الدوام العام',
    queueNote: 'تعليمات الدور',
    username: 'اسم المستخدم',
    organizationWide: 'جميع مواقع المجمع',
    labScopes: 'اختصاصات الأقسام',
  };
  if (!value || typeof value !== 'object') return <p>غير متوفر</p>;
  const rows = Object.entries(value).filter(([k]) => labels[k]);
  return rows.length ? (
    <dl>
      {rows.map(([k, v]) => (
        <div className="cx-row" key={k}>
          <dt>{labels[k]}</dt>
          <dd>
            {Array.isArray(v)
              ? v.map((p) => ar[p as keyof typeof ar] || destinationLabels[p] || p).join('، ')
              : typeof v === 'boolean'
                ? v
                  ? 'مفعّل'
                  : 'موقوف'
                : String(v ?? '—')}
          </dd>
        </div>
      ))}
    </dl>
  ) : (
    <p>المرجع محفوظ؛ لا توجد قيم وصفية متاحة.</p>
  );
}
