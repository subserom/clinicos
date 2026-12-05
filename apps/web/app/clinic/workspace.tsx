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
import DoctorWorkbench from './doctor-workbench';
import type { ResultSelection } from './workbench-orders';
import AccountsPanel from './accounts';
import ClinicSettings from './settings';
import PasswordChange from '../components/ui/password-change';
import Overview from './overview';
import VisitsPanel from './visit-list';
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
  initialDay,
  initialEntry,
  initialKind,
  portfolioAvailable,
}: {
  identity: Identity;
  complexReturn?: string;
  initialScreen?: string;
  initialDay?: string;
  initialEntry?: string;
  initialKind?: 'receipt' | 'expense_payment';
  portfolioAvailable?: boolean;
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
  const compactTitle = !workspace.system || workspace.system === 'ClinicOS';
  const clinicName =
    selectedSite?.organizationId === org && selectedSite.branchId === branch
      ? selectedSite.name
      : workspace.branches.find((site) => site.id === branch)?.name || workspace.name;
  const can = useCallback(
    (p: string) =>
      p === 'account.settings' ||
      (p === 'reports.access'
        ? workspace.system === 'ClinicOS' &&
          workspace.permissions.some((v) => ['clinical.manage', 'finance.manage'].includes(v))
        : p === 'notifications.access'
          ? ['ClinicOS', 'ClinicOS+'].includes(workspace.system || '') &&
            workspace.permissions.some((p) =>
              ['clinical.manage', 'queue.manage', 'finance.manage'].includes(p),
            )
          : workspace.permissions.includes(p)),
    [workspace],
  );
  const [screen, setScreen] = useState<Screen>(
      (initialScreen === 'notifications' && can('notifications.access')
        ? 'notifications'
        : initialScreen === 'visits' && can('clinical.manage')
          ? 'visits'
          : sections.find((s) => s.id === initialScreen && can(s.permission))?.id) ||
        (workspace.system === 'ClinicOS' && can('clinical.manage') ? 'work' : undefined) ||
        (workspace.system === 'ClinicOS' && can('queue.manage') ? 'queue' : undefined) ||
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
    // Screens share one route; a previous editor's scroll must not hide the new title.
    window.scrollTo(0, 0);
  }, [screen, org, branch]);
  useEffect(() => {
    document.documentElement.dir = 'rtl';
    document.documentElement.lang = 'ar';
    setReady(true);
    const poll = setInterval(() => setTick((v) => v + 1), 15000);
    return () => {
      clearInterval(poll);
    };
  }, []);
  useEffect(() => {
    if (selectedSite && workspace.system === 'ClinicOS')
      localStorage.setItem('clinicos:last-site:' + identity.user.id, selectedSite.branchId);
  }, [selectedSite, workspace.system, identity.user.id]);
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
  const [requestedResult, setRequestedResult] = useState<ResultSelection>();
  const consumeResult = useCallback(() => setRequestedResult(undefined), []);
  const openVisit: Actions['openVisit'] = (id, result) => {
    void run(async () => {
      await flush.current?.();
      setVisitId(id);
      setRequestedResult(result ? { visitId: id, ...result } : undefined);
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
    viewResultInWorkbench: workspace.system === 'ClinicOS',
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
  const switchClinic = (portfolioAvailable || selectedSite?.mode === 'separate') && (
    <a
      className={compactTitle ? 'clinic-nav-action' : 'clinic-back'}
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
      {(compactTitle || !complexReturn) && <ArrowRight size={19} aria-hidden="true" />}
      <span>{complexReturn ? 'العودة للمجمع' : 'اختيار عيادة أخرى'}</span>
    </a>
  );
  const logout = (
    <button
      className={compactTitle ? undefined : 'clinic-logout'}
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
      <LogOut size={compactTitle ? 19 : 18} aria-hidden="true" />
      تسجيل الخروج
    </button>
  );
  return (
    <div inert={!ready} className="clinic-shell" dir="rtl">
      {mobile && (
        <button
          className="clinic-scrim"
          aria-hidden="true"
          tabIndex={-1}
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        className={`clinic-sidebar${compactTitle ? ' clinic-sidebar-compact' : ''}${mobile ? ' is-open' : ''}`}
      >
        <header className="clinic-sidebar-heading">
          {mobile && (
            <button
              className="icon-button clinic-menu"
              aria-label="إغلاق القائمة"
              onClick={() => setMobile(false)}
            >
              <X />
            </button>
          )}
          <a className="clinic-brand" href="/">
            <SystemIcon system={workspace.system || 'ClinicOS'} />
            {workspace.system || 'ClinicOS'}
          </a>
          {compactTitle ? (
            <b className="clinic-sidebar-name" title={clinicName}>
              {clinicName}
            </b>
          ) : (
            <div className="clinic-identity">
              <span>{can('clinical.manage') ? 'مساحة الطبيب' : 'مساحة السكرتير'}</span>
              <b>{identity.user.name}</b>
            </div>
          )}
        </header>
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
          {compactTitle && switchClinic}
          {compactTitle && logout}
        </nav>
        {!compactTitle && can('queue.manage') && screen !== 'queue' && (
          <a
            className="clinic-back"
            target="_blank"
            rel="noopener noreferrer"
            href={'/waiting?org=' + org + '&branch=' + branch}
          >
            <Monitor size={20} /> شاشة الانتظار
          </a>
        )}
        {!compactTitle && switchClinic}
        {!compactTitle && logout}
      </aside>
      <div className="clinic-main">
        {branch && can('notifications.access') && (
          <WorkspaceHeading bell>
            <NotificationEntry api={api} tick={tick} open={() => navigate('notifications')} />
          </WorkspaceHeading>
        )}
        <WorkspaceHeading>
          <button
            disabled={!ready}
            className="icon-button clinic-menu"
            aria-label="فتح القائمة"
            aria-expanded={mobile}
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
          <div className={compactTitle ? 'clinic-title clinic-title-compact' : 'clinic-title'}>
            <div>
              {!compactTitle && (
                <p>
                  {workspace.system} / {selectedSite?.name || workspace.name}
                </p>
              )}
              <h1>
                {screen === 'notifications'
                  ? 'الإشعارات'
                  : sections.find((s) => s.id === (screen === 'visits' ? 'work' : screen))?.name}
              </h1>
            </div>
            {['work', 'visits'].includes(screen) && can('clinical.manage') && (
              <button
                className="button secondary"
                onClick={() => navigate(screen === 'visits' ? 'work' : 'visits')}
              >
                {screen === 'visits' ? 'العودة إلى مساحة العمل' : 'سجل الزيارات'}
              </button>
            )}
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
                  enableDocuments={['ClinicOS', 'ClinicOS+'].includes(workspace.system || '')}
                  initialDay={initialScreen === 'queue' ? initialDay : undefined}
                  initialEntry={initialScreen === 'queue' ? initialEntry : undefined}
                  parallelVisits={workspace.system === 'ClinicOS'}
                  waitingUrl={`/waiting?org=${org}&branch=${branch}`}
                  selection={booking}
                  clearSelection={() => setBooking(null)}
                />
              )}
              {screen === 'work' && can('clinical.manage') && workspace.system === 'ClinicOS' && (
                <DoctorWorkbench
                  key={`${org}:${branch}`}
                  {...actions}
                  visitId={visitId}
                  setVisitId={setVisitId}
                  registerFlush={registerFlush}
                  requestedResult={requestedResult}
                  consumeResult={consumeResult}
                />
              )}
              {screen === 'work' && can('clinical.manage') && workspace.system !== 'ClinicOS' && (
                <VisitEditor
                  {...actions}
                  enableDocuments={['ClinicOS', 'ClinicOS+'].includes(workspace.system || '')}
                  visitId={visitId}
                  setVisitId={setVisitId}
                  registerFlush={registerFlush}
                />
              )}
              {screen === 'visits' && can('clinical.manage') && <VisitsPanel {...actions} />}
              {screen === 'accounts' && can('finance.manage') && (
                <AccountsPanel
                  {...actions}
                  clinicOS={workspace.system === 'ClinicOS'}
                  initialEntry={initialScreen === 'accounts' ? initialEntry : undefined}
                  initialKind={initialScreen === 'accounts' ? initialKind : undefined}
                  initialDay={initialScreen === 'accounts' ? initialDay : undefined}
                />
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
                    branchId={branch}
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
