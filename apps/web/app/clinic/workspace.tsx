'use client';
import WorkspaceHeading from '../components/ui/workspace-heading';
import { SystemIcon } from '../components/ui/system-icon';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Monitor,
  Users,
  ListOrdered,
  Wallet,
  ChartNoAxesCombined,
  Settings,
  LogOut,
  Menu,
  X,
  ArrowRight,
} from 'lucide-react';
import type { Identity } from '../../../../packages/contracts/src';
import {
  type Actions,
  type Screen,
  type Patient,
  type FollowUp,
  type Visit,
  type Api,
  useLoad,
  Panel,
  Field,
  ErrorBox,
  describeError,
  num,
} from './shared';
import PatientsPanel from './patients';
import QueuePanel from './queue';
import VisitEditor from './visit-editor';
import AccountsPanel from './accounts';
import ClinicSettings from './settings';
import PasswordChange from '../components/ui/password-change';
import Overview from './overview';
import ReportsPanel from './reports/panel';
import NotificationsPanel, { NotificationEntry } from './notifications';
import './clinic.css';

const sections = [
  { id: 'overview', name: 'نظرة عامة', icon: LayoutDashboard, permission: 'clinical.manage' },
  { id: 'work', name: 'مساحة العمل', icon: Monitor, permission: 'clinical.manage' },
  { id: 'patients', name: 'المرضى', icon: Users, permission: 'patients.manage' },
  { id: 'queue', name: 'جدول المراجعين', icon: ListOrdered, permission: 'queue.manage' },
  { id: 'accounts', name: 'الحسابات', icon: Wallet, permission: 'finance.manage' },
  { id: 'reports', name: 'التقارير', icon: ChartNoAxesCombined, permission: 'reports.access' },
  { id: 'settings', name: 'الإعدادات', icon: Settings, permission: 'account.settings' },
] as const;
export default function ClinicWorkspace({
  identity,
  selectedSite,
  complexReturn,
  initialScreen,
}: {
  identity: Identity;
  complexReturn?: string;
  initialScreen?: string;
  selectedSite?: {
    organizationId: string;
    branchId: string;
    mode: string | null;
    name: string;
    address: string;
  };
}) {
  const [ready, setReady] = useState(false);
  const initial =
    identity.workspaces.find((w) => w.id === selectedSite?.organizationId) ||
    identity.workspaces.find((w) => w.permissions.includes('clinical.manage')) ||
    identity.workspaces.find((w) =>
      w.permissions.some((p) => ['patients.manage', 'queue.manage', 'finance.manage'].includes(p)),
    )!;
  const [org, setOrg] = useState(initial.id),
    [branch, setBranch] = useState(selectedSite?.branchId || initial.branches[0]?.id || '');
  const workspace = identity.workspaces.find((w) => w.id === org)!;
  const can = useCallback(
    (p: string) =>
      p === 'account.settings' ||
      (p === 'reports.access'
        ? workspace.system === 'ClinicOS' &&
          workspace.permissions.some((v) => ['clinical.manage', 'finance.manage'].includes(v))
        : p === 'notifications.access'
          ? workspace.system === 'ClinicOS' &&
            (workspace.permissions.includes('clinical.manage') ||
              (workspace.permissions.includes('queue.manage') &&
                workspace.permissions.includes('orders.dispatch')))
          : workspace.permissions.includes(p)),
    [workspace],
  );
  const [screen, setScreen] = useState<Screen>(
      (initialScreen === 'visits' && can('clinical.manage')
        ? 'visits'
        : sections.find((s) => s.id === initialScreen && can(s.permission))?.id) ||
        sections.find((s) => can(s.permission))!.id,
    ),
    [tick, setTick] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [mobile, setMobile] = useState(false),
    [visitId, setVisitId] = useState(''),
    [patientId, setPatientId] = useState('');
  const [booking, setBooking] = useState<{ patient?: Patient; followUp?: FollowUp } | null>(null);
  const flush = useRef<null | (() => Promise<unknown>)>(null);
  useEffect(() => {
    document.documentElement.dir = 'rtl';
    document.documentElement.lang = 'ar';
    setReady(true);
    const poll = setInterval(() => setTick((v) => v + 1), 15000);
    return () => {
      clearInterval(poll);
    };
  }, []);
  const prefix = `/api/organizations/${org}/clinic/${branch}`;
  const api = useCallback<Api>(
    async (path, body, method) => {
      const res = await fetch(`${prefix}/${path}`, {
        method: method || (body === undefined ? 'GET' : 'POST'),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
        headers:
          body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw Object.assign(new Error(typeof data.message === 'string' ? data.message : ''), {
          status: res.status,
        });
      }
      return res.json();
    },
    [prefix],
  );
  const run = useCallback(async <T,>(work: () => Promise<T>) => {
    setBusy(true);
    setError('');
    try {
      const value = await work();
      setTick((v) => v + 1);
      return value;
    } catch (e) {
      setError(describeError(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  const navigate = (next: Screen) => {
    void run(async () => {
      await flush.current?.();
      setScreen(next);
      setMobile(false);
    });
  };
  const openVisit = (id: string) => {
    void run(async () => {
      await flush.current?.();
      setVisitId(id);
      setScreen('work');
      setMobile(false);
    });
  };
  const actions: Actions = {
    api,
    tick,
    run,
    busy,
    go: navigate,
    openVisit,
    openPatient: (id) => {
      setPatientId(id);
      navigate('patients');
    },
    book: (patient, followUp) => {
      setBooking({ patient, followUp });
      navigate('queue');
    },
    can,
  };
  const registerFlush = useCallback((value: (() => Promise<unknown>) | null) => {
    flush.current = value;
  }, []);
  return (
    <div inert={!ready} className="clinic-shell" dir="rtl">
      {mobile && (
        <button
          className="clinic-scrim"
          aria-label="إغلاق القائمة"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={`clinic-sidebar ${mobile ? 'is-open' : ''}`}>
        <a className="clinic-brand" href="/">
          <SystemIcon system={workspace.system || 'ClinicOS'} />
          {workspace.system || 'ClinicOS'}
        </a>
        <div className="clinic-identity">
          <span>{can('clinical.manage') ? 'مساحة الطبيب' : 'مساحة السكرتير'}</span>
          <b>{identity.user.name}</b>
        </div>
        <nav>
          {sections
            .filter((s) => can(s.permission))
            .map((s) => (
              <button
                disabled={!ready}
                key={s.id}
                className={(screen === 'visits' ? 'work' : screen) === s.id ? 'active' : ''}
                onClick={() => navigate(s.id)}
              >
                <s.icon size={19} />
                {s.name}
              </button>
            ))}
        </nav>
        {can('queue.manage') && (
          <a
            className="clinic-back"
            target="_blank"
            rel="noopener noreferrer"
            href={'/waiting?org=' + org + '&branch=' + branch}
          >
            <Monitor size={20} /> شاشة الانتظار
          </a>
        )}
        {selectedSite?.mode === 'separate' && (
          <a
            className="clinic-back"
            aria-label={complexReturn ? 'العودة للمجمع' : 'اختيار عيادة أخرى'}
            title={complexReturn ? 'العودة للمجمع' : 'اختيار عيادة أخرى'}
            href={complexReturn || '/clinic?choose=1'}
            onClick={(e) => {
              if (flush.current) {
                e.preventDefault();
                void run(async () => {
                  await flush.current?.();
                  location.assign(complexReturn || '/clinic?choose=1');
                });
              }
            }}
          >
            {complexReturn ? (
              'العودة للمجمع'
            ) : (
              <>
                <ArrowRight size={20} />
                <span className="sr-only">اختيار عيادة أخرى</span>
              </>
            )}
          </a>
        )}
        <button
          className="clinic-logout"
          onClick={() =>
            void run(async () => {
              await flush.current?.();
              const response = await fetch('/api/auth/logout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
                body: '{}',
              });
              if (!response.ok) throw Object.assign(new Error(), { status: response.status });
              location.href = '/login';
            })
          }
        >
          <LogOut size={18} />
          تسجيل الخروج
        </button>
      </aside>
      <div className="clinic-main">
        <WorkspaceHeading>
          {branch && can('notifications.access') && (
            <NotificationEntry api={api} tick={tick} open={() => navigate('notifications')} />
          )}
          <button
            disabled={!ready}
            className="icon-button clinic-menu"
            aria-label="فتح القائمة"
            onClick={() => setMobile((v) => !v)}
          >
            {mobile ? <X /> : <Menu />}
          </button>
          {selectedSite ? (
            <div className="clinic-site-heading">
              <strong>{selectedSite.name}</strong>
              <small>
                {selectedSite.address || workspace.branches.find((b) => b.id === branch)?.address}
              </small>
            </div>
          ) : (
            <div className="clinic-selectors">
              <label>
                المؤسسة
                <select
                  aria-label="المؤسسة"
                  value={org}
                  onChange={(e) => {
                    const id = e.target.value;
                    void run(async () => {
                      await flush.current?.();
                      const next = identity.workspaces.find((w) => w.id === id)!;
                      setOrg(id);
                      setBranch(next.branches[0]?.id || '');
                      setVisitId('');
                      setScreen(sections.find((s) => next.permissions.includes(s.permission))!.id);
                    });
                  }}
                >
                  {identity.workspaces
                    .filter((w) =>
                      w.permissions.some((p) =>
                        [
                          'patients.manage',
                          'clinical.manage',
                          'finance.manage',
                          'queue.manage',
                        ].includes(p),
                      ),
                    )
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                العيادة / الفرع
                <select
                  aria-label="العيادة / الفرع"
                  value={branch}
                  onChange={(e) => {
                    const value = e.target.value;
                    void run(async () => {
                      await flush.current?.();
                      setBranch(value);
                      setVisitId('');
                    });
                  }}
                >
                  {workspace.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </WorkspaceHeading>
        <main className="clinic-content">
          <div className="clinic-title">
            <div>
              <p>
                {workspace.system || 'ClinicOS'} / {selectedSite?.name || workspace.name}
              </p>
              <h1>
                {screen === 'notifications'
                  ? 'الإشعارات'
                  : sections.find((s) => s.id === (screen === 'visits' ? 'work' : screen))?.name}
              </h1>
            </div>
          </div>
          <ErrorBox message={error} />
          {!branch ? (
            <Panel title="لا يوجد فرع متاح">راجع مسؤول المؤسسة لإضافة فرع أو منحك الوصول.</Panel>
          ) : (
            <div key={`${org}:${branch}`}>
              {screen === 'overview' && can('clinical.manage') && (
                <Overview {...actions} clinicOS={workspace.system === 'ClinicOS'} />
              )}
              {screen === 'patients' && can('patients.manage') && (
                <PatientsPanel key={patientId || 'all'} {...actions} initialPatientId={patientId} />
              )}
              {screen === 'queue' && can('queue.manage') && (
                <QueuePanel
                  {...actions}
                  enableDocuments={workspace.system === 'ClinicOS'}
                  selection={booking}
                  clearSelection={() => setBooking(null)}
                />
              )}
              {['work', 'visits'].includes(screen) && can('clinical.manage') && (
                <div className="clinic-actions">
                  <button
                    className="button secondary"
                    onClick={() => navigate(screen === 'visits' ? 'work' : 'visits')}
                  >
                    {screen === 'visits' ? 'العودة لمساحة العمل' : 'سجل الزيارات'}
                  </button>
                </div>
              )}
              {screen === 'work' && can('clinical.manage') && (
                <VisitEditor
                  {...actions}
                  enableDocuments={workspace.system === 'ClinicOS'}
                  visitId={visitId}
                  setVisitId={setVisitId}
                  registerFlush={registerFlush}
                />
              )}
              {screen === 'visits' && can('clinical.manage') && <VisitsPanel {...actions} />}
              {screen === 'accounts' && can('finance.manage') && (
                <AccountsPanel {...actions} clinicOS={workspace.system === 'ClinicOS'} />
              )}
              {screen === 'reports' && can('reports.access') && <ReportsPanel {...actions} />}
              {screen === 'notifications' && can('notifications.access') && (
                <NotificationsPanel {...actions} />
              )}
              {screen === 'settings' &&
                (can('settings.manage') || (can('clinical.manage') && can('forms.view')) ? (
                  <ClinicSettings
                    {...actions}
                    organizationId={org}
                    owner={workspace.roleKey === 'owner'}
                    clinicOS={workspace.system !== 'ClinicOS+'}
                  />
                ) : (
                  <Panel title="الحساب والأمان">
                    <PasswordChange />
                  </Panel>
                ))}
            </div>
          )}
          <footer className="clinic-footer">
            نسخة تطويرية · استخدم بيانات وهمية فقط · توقيت بغداد · العملة د.ع
          </footer>
        </main>
      </div>
    </div>
  );
}
function VisitsPanel(a: Actions) {
  const [q, setQ] = useState(''),
    [day, setDay] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1);
  const { value, error } = useLoad<Visit[]>(
    a.api,
    `visits?q=${encodeURIComponent(q)}${day ? `&day=${day}` : ''}${status ? `&status=${status}` : ''}&page=${page}`,
    a.tick,
  );
  return (
    <Panel title="سجل الزيارات">
      <div className="clinic-filters">
        <Field
          label="بحث بالاسم أو رقم الملف"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <Field
          label="تاريخ الزيارة"
          type="date"
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
            setPage(1);
          }}
        />
        <label className="field">
          <span>الحالة</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">الكل</option>
            <option value="draft">مسودة</option>
            <option value="completed">مكتملة</option>
          </select>
        </label>
      </div>
      <ErrorBox message={error} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>المريض / الملف</th>
              <th>تاريخ الكشف</th>
              <th>الحالة</th>
              <th>الإجراء</th>
            </tr>
          </thead>
          <tbody>
            {value?.map((v) => (
              <tr key={v.id}>
                <td>
                  {v.patient.name}
                  <small>ملف {num(v.patient.fileNumber)}</small>
                </td>
                <td>
                  {new Intl.DateTimeFormat('ar-IQ', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Baghdad',
                  }).format(new Date(v.completedAt || v.createdAt))}
                </td>
                <td>{v.completedAt ? 'مكتملة' : 'مسودة'}</td>
                <td>
                  <button className="button secondary" onClick={() => a.openVisit(v.id)}>
                    {v.completedAt ? 'تفاصيل الزيارة' : 'إكمال المسودة'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!value?.length && <p className="clinic-empty">لا توجد زيارات مطابقة.</p>}
      <PagesLocal page={page} setPage={setPage} count={value?.length || 0} />
    </Panel>
  );
}
function PagesLocal({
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
      <span>{num(page)}</span>
      <button disabled={count < 50} onClick={() => setPage(page + 1)}>
        التالي
      </button>
    </div>
  );
}
