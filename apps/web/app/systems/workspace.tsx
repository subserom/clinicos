'use client';
import { managementPath } from '../components/systems/workspace-path';
import WorkspaceSidebar from '../components/ui/workspace-sidebar';
import WorkspaceHeading from '../components/ui/workspace-heading';
import DataExport from '../components/ui/data-export';
import ClinicDataManagement from '../clinic/data-management';
import PrescriptionTemplateSettings from '../clinic/prescription-template-settings';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Home,
  ArrowRight,
  ShoppingCart,
  Package,
  Truck,
  Users,
  ChartNoAxesCombined,
  Settings,
  ClipboardList,
  Microscope,
  FileText,
  Wallet,
  Menu,
  X,
  RefreshCw,
} from 'lucide-react';
import type { Identity } from '../../../../packages/contracts/src';
import { labLabels, type labSpecialties } from '../../../../packages/contracts/src/platform';
import type { SpecialistData } from '../../../../packages/contracts/src/specialist';
import type { PharmacyAlert } from '../../../../packages/contracts/src/specialist';
import { SystemIcon } from '../components/ui/system-icon';
import PasswordChange from '../components/ui/password-change';
import SettingsTabs from '../components/ui/settings-tabs';
import Pharmacy from './components/pharmacy';
import PharmacySettings from './components/pharmacy-ops/settings';
import PharmacyTeam from './components/pharmacy-ops/team';
import PharmacyAlerts from './components/pharmacy-ops/alerts';
import { NotificationBell } from '../clinic/notifications';
import PharmacyPrintSettings from './components/pharmacy-print-settings';
import Laboratory from './components/laboratory';
import LabSettings from './components/lab-ops/settings';
import ConnectionSettings from '../components/connections/settings';
import IncomingTransfers from './components/incoming-transfers';
import { api, Empty, number } from './components/shared';
import './workspace.css';
import './pharmacy-workspace.css';
import './pharmacy-controls.css';
import './pharmacy-sales.css';
import './pharmacy-inventory.css';
import './pharmacy-accounts.css';
import './pharmacy-reports.css';
const pharmaNav = [
  ['overview', 'نظرة عامة', Home],
  ['sales', 'البيع', ShoppingCart],
  ['inventory', 'الأدوية والمخزون', Package],
  ['purchases', 'المشتريات والموردون', Truck],
  ['customers', 'العملاء والديون', Users],
  ['reports', 'التقارير', ChartNoAxesCombined],
  ['settings', 'إعدادات الصيدلية', Settings],
] as const;
const labNav = [
  ['overview', 'نظرة عامة', Home],
  ['requests', 'الاستقبال والطلبات', ClipboardList],
  ['specialty', 'مساحة الاختصاص', Microscope],
  ['appointments', 'المواعيد', ClipboardList],
  ['results', 'النتائج والتقارير', FileText],
  ['accounts', 'الحسابات', Wallet],
  ['settings', 'إعدادات المختبر', Settings],
] as const;
export default function SpecialistWorkspace({
  identity,
  system,
  specialty,
  initial,
  initialView,
  routeBase,
  complexReturn,
}: {
  identity: Identity;
  system: 'PharmaOS' | 'LabOS';
  specialty?: (typeof labSpecialties)[number];
  initial: SpecialistData;
  initialView: string;
  routeBase?: string;
  complexReturn?: string;
}) {
  const [data, setData] = useState(initial),
    [view, setView] = useState(initialView),
    [mobile, setMobile] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [operationBusy, setOperationPending] = useState(false),
    [incomingPending, setIncomingPending] = useState(false),
    [pharmacyDraftOpen, setPharmacyDraftOpen] = useState(false),
    [alerts, setAlerts] = useState<PharmacyAlert[]>([]),
    [alertError, setAlertError] = useState('');
  const operationPending = operationBusy || incomingPending;
  const refreshVersion = useRef(0);
  useEffect(() => {
    setReady(true);
  }, []);
  const can = (p: string) => data.owner || data.permissions.includes(p),
    nav = system === 'PharmaOS' ? pharmaNav : labNav;
  const available = nav.filter(
    ([key]) =>
      key === 'overview' ||
      key === 'settings' ||
      (system === 'PharmaOS'
        ? key === 'sales'
          ? can('pharmacy.sell')
          : key === 'customers'
            ? can('pharmacy.sell') || can('finance.manage')
            : key === 'inventory'
              ? can('pharmacy.manage') || can('pharmacy.sell')
              : key === 'purchases'
                ? can('pharmacy.manage')
                : can('finance.manage')
        : key === 'appointments'
          ? can('lab.requests')
          : key === 'requests'
            ? can('lab.requests') || can('lab.results') || can('lab.approve')
            : key === 'accounts'
              ? can('lab.requests') || can('finance.manage')
              : can('lab.results') || can('lab.approve')),
  );
  const base = '/api/specialist/' + system + '/' + data.branch.id;
  const canSeeAlerts = system === 'PharmaOS' && (can('pharmacy.manage') || can('pharmacy.sell'));
  const viewingAlerts = view === 'notifications' && canSeeAlerts;
  const active = available.find(([v]) => v === view)?.[0] || 'overview',
    title = viewingAlerts ? 'الإشعارات' : nav.find(([v]) => v === active)![1];
  const unread = alerts.filter((alert) => !alert.read && !alert.archived).length;
  useEffect(() => {
    if (!canSeeAlerts) return;
    const controller = new AbortController();
    setAlertError('');
    void api(base + '/alerts', undefined, 'GET', controller.signal)
      .then((rows: PharmacyAlert[]) => {
        if (!controller.signal.aborted) setAlerts(rows);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setAlertError(failure.message);
      });
    return () => controller.abort();
  }, [base, canSeeAlerts, data, viewingAlerts]);
  const link = (v: string, branch = data.branch.id, scope = specialty) =>
    (routeBase || '/systems/' + system) +
    '?branch=' +
    branch +
    '&view=' +
    v +
    (scope ? '&specialty=' + scope : '');
  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const version = ++refreshVersion.current;
      const next: SpecialistData = await api(
        base + (specialty ? '?specialty=' + specialty : ''),
        undefined,
        'GET',
        signal,
      );
      if (!signal?.aborted && version === refreshVersion.current) setData(next);
    },
    [base, specialty],
  );
  useEffect(() => {
    if (system !== 'PharmaOS' || operationPending || pharmacyDraftOpen) return;
    const controller = new AbortController();
    let refreshing = false;
    const poll = async () => {
      if (refreshing || document.visibilityState !== 'visible') return;
      refreshing = true;
      try {
        await refresh(AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]));
        if (!controller.signal.aborted) setError('');
      } catch {
        if (!controller.signal.aborted)
          setError('تعذّر تحديث بيانات الصيدلية. ستتم إعادة المحاولة تلقائيًا.');
      } finally {
        refreshing = false;
      }
    };
    const interval = window.setInterval(() => void poll(), 15000);
    const onVisible = () => void poll();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [system, operationPending, pharmacyDraftOpen, refresh]);
  const go = (v: string, params?: Record<string, string>) => {
    if (operationPending) return;
    setView(v);
    setMobile(false);
    const destination = new URL(link(v), window.location.origin);
    for (const [key, value] of Object.entries(params || {}))
      destination.searchParams.set(key, value);
    history.replaceState(null, '', destination);
  };
  useEffect(() => {
    const pop = () => setView(new URL(location.href).searchParams.get('view') || 'overview');
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  const branches = identity.workspaces
    .filter(
      (w) =>
        w.system === system &&
        (system !== 'LabOS' || !specialty || w.labSpecialties?.includes(specialty)),
    )
    .flatMap((w) => w.branches.map((b) => ({ ...b, organizationName: w.name })));
  const branchPicker = (
    <label className="special-branch">
      {system === 'LabOS' && 'الجهة / الموقع'}
      <select
        aria-label="موقع العمل"
        disabled={operationPending}
        value={data.branch.id}
        onChange={(e) => location.assign(link('overview', e.target.value))}
      >
        {branches.map((b) => (
          <option value={b.id} key={b.id}>
            {b.organizationName} — {b.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="special-shell unified-workspace" data-system={system} dir="rtl" inert={!ready}>
      {mobile && (
        <button
          className="workspace-drawer-scrim"
          aria-label="إغلاق قائمة النظام"
          onClick={() => setMobile(false)}
        />
      )}
      <WorkspaceSidebar
        onClose={() => setMobile(false)}
        className={`special-sidebar ${mobile ? 'open' : ''}`}
        account={{ name: identity.user.name, logoutDisabled: busy || operationPending }}
        identity={data.branch.name || data.organization.name}
        label={'تنقل ' + system}
        brand={
          <a className="workspace-sidebar-brand" href="/">
            <SystemIcon />
            <span className="workspace-sidebar-label">{system}</span>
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
            disabled={operationPending}
            aria-current={!viewingAlerts && active === key ? 'page' : undefined}
            title={label}
            onClick={() => go(key)}
          >
            <Icon size={21} />
            <span className="workspace-sidebar-label">{label}</span>
          </button>
        ))}
        {complexReturn && (
          <a href={complexReturn} title="العودة إلى المجمع">
            <ArrowRight size={19} />
            <span className="workspace-sidebar-label">العودة إلى المجمع</span>
          </a>
        )}
      </WorkspaceSidebar>
      <WorkspaceHeading>
        <button
          className="workspace-drawer-toggle icon-button"
          aria-label="فتح قائمة النظام"
          aria-expanded={mobile}
          onClick={() => setMobile(!mobile)}
        >
          {mobile ? <X /> : <Menu />}
        </button>
        {system === 'PharmaOS' ? (
          <div className="workspace-site-heading">
            <strong>{data.organization.name}</strong>
            {branches.length > 1 ? branchPicker : <small>{data.branch.name}</small>}
          </div>
        ) : (
          <>
            <SystemIcon />
            <div>
              <strong>{data.organization.name}</strong>
              <small>
                {[data.branch.address, data.organization.governorate].filter(Boolean).join(' · ') ||
                  data.branch.name}
              </small>
            </div>
          </>
        )}
      </WorkspaceHeading>
      {canSeeAlerts && (
        <WorkspaceHeading bell>
          <NotificationBell
            label={`الإشعارات · ${number(unread)} غير مقروء`}
            unread={unread}
            onClick={() => go('notifications')}
          />
        </WorkspaceHeading>
      )}
      <main className="special-main workspace-content" data-system={system}>
        {system === 'LabOS' && (
          <div className="special-context" aria-label="سياق مساحة العمل">
            {branchPicker}
            <label className="special-branch">
              الاختصاص
              <select
                aria-label="اختصاص مساحة العمل"
                disabled={operationPending}
                value={specialty}
                onChange={(e) =>
                  location.assign(
                    link('overview', data.branch.id, e.target.value as typeof specialty),
                  )
                }
              >
                {data.specialties.map((s) => (
                  <option value={s} key={s}>
                    {labLabels[s as keyof typeof labLabels]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {!(system === 'PharmaOS' && active === 'reports' && !viewingAlerts) && (
          <header
            className={
              system === 'PharmaOS'
                ? 'workspace-section-heading'
                : 'special-header workspace-section-heading'
            }
          >
            <div>
              <h1>{active === 'specialty' && specialty ? labLabels[specialty] : title}</h1>
            </div>
            {system === 'LabOS' && (
              <button
                className="ui-button secondary"
                disabled={busy || operationPending}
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
                <RefreshCw size={18} />
                تحديث
              </button>
            )}
          </header>
        )}
        {!viewingAlerts &&
          !!data.departmentQueue?.length &&
          ['overview', 'requests', 'sales'].includes(active) && (
            <section className="ui-card">
              <h2>دور الاستقبال المشترك</h2>
              {data.departmentQueue.map((q) => (
                <p key={q.id}>
                  الدور {q.number} — رمز الملف {q.personId.slice(0, 8)}
                </p>
              ))}
            </section>
          )}
        {!viewingAlerts &&
        data.incoming?.length &&
        ['overview', 'requests', 'sales'].includes(active) ? (
          <section className="ui-card">
            <h2>الطلبات الداخلية الواردة</h2>
            {data.incoming.map((r) => (
              <p key={r.id}>
                طلب {r.id.slice(0, 8)} — {r.service}{' '}
                {r.labRequestId && <span> — مرتبط بقائمة طلبات الاختصاص</span>}
              </p>
            ))}
          </section>
        ) : null}
        {error && (
          <p className="ui-error" role="alert">
            {error}
          </p>
        )}
        {viewingAlerts ? (
          <>
            {alertError && (
              <p role="alert" className="ui-error">
                {alertError}
              </p>
            )}
            <PharmacyAlerts
              alerts={alerts}
              onChange={async (key, action) => {
                await api(base + '/alerts', { key, action }, 'PATCH');
                setAlerts(await api(base + '/alerts'));
              }}
            />
          </>
        ) : active === 'settings' ? (
          <WorkspaceSettings
            key={base + ':' + (specialty ?? '')}
            data={data}
            identity={identity}
            can={can}
            refresh={refresh}
            system={system}
            specialty={specialty}
            base={base}
            openAlerts={canSeeAlerts ? () => go('notifications') : undefined}
          />
        ) : system === 'PharmaOS' ? (
          <Pharmacy
            onPending={setOperationPending}
            onDraftChange={setPharmacyDraftOpen}
            ready={ready}
            data={data}
            view={active}
            base={base}
            refresh={refresh}
            can={can}
            go={go}
            customerHref={(branch, customer) =>
              link('customers', branch) + '&customer=' + encodeURIComponent(customer)
            }
          />
        ) : (
          <Laboratory
            data={data}
            view={active}
            base={base}
            specialty={specialty!}
            refresh={refresh}
            can={can}
            go={go}
            specialtyLink={(s) => link('overview', data.branch.id, s as typeof specialty)}
          />
        )}
        {!viewingAlerts &&
          ['overview', 'requests', 'sales', 'specialty'].includes(active) &&
          (system === 'PharmaOS'
            ? can('pharmacy.sell')
            : can('lab.requests') || can('lab.results') || can('lab.approve')) && (
            <IncomingTransfers
              base={base}
              system={system}
              specialty={specialty}
              data={data}
              can={can}
              refresh={refresh}
              go={go}
              onPending={setIncomingPending}
            />
          )}
      </main>
    </div>
  );
}
function WorkspaceSettings({
  data,
  identity,
  can,
  refresh,
  system,
  specialty,
  base,
  openAlerts,
}: {
  data: SpecialistData;
  identity: Identity;
  can: (p: string) => boolean;
  refresh: () => Promise<void>;
  system: 'PharmaOS' | 'LabOS';
  specialty?: (typeof labSpecialties)[number];
  base: string;
  openAlerts?: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [success, setSuccess] = useState('');
  const workspace = identity.workspaces.find((w) => w.id === data.organization.id);
  const pharmacy = workspace?.system === 'PharmaOS';
  const detailsLabel = pharmacy ? 'بيانات الصيدلية' : 'بيانات الجهة';
  const canManageOrganization = can('settings.manage') && (!pharmacy || workspace.organizationWide);
  const branchApi = useCallback(
    <T,>(path: string, body?: unknown, method?: string): Promise<T> =>
      api(base + '/' + path, body, method),
    [base],
  );
  return (
    <SettingsTabs
      label={system === 'PharmaOS' ? 'تبويبات إعدادات الصيدلية' : 'تبويبات إعدادات المختبر'}
      tabs={[
        {
          id: 'organization',
          label: detailsLabel,
          content: (
            <div className="control-stack">
              <section className="ui-card">
                <h2>{detailsLabel}</h2>
                <form
                  className="ui-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setError('');
                    setSuccess('');
                    const form = new FormData(e.currentTarget);
                    try {
                      await api(
                        '/api/organizations/' + data.organization.id + '/settings',
                        {
                          name: form.get('name'),
                          timezone: workspace?.timezone || 'Asia/Baghdad',
                          currency: workspace?.currency || 'IQD',
                          locale: workspace?.locale || 'ar',
                        },
                        'PATCH',
                      );
                      await refresh();
                      setSuccess(pharmacy ? 'تم حفظ بيانات الصيدلية.' : 'تم حفظ بيانات الجهة.');
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <label>
                    {pharmacy ? 'اسم الصيدلية' : 'اسم الجهة'}
                    <input
                      dir="auto"
                      name="name"
                      defaultValue={data.organization.name}
                      minLength={2}
                      maxLength={120}
                      required
                      disabled={!canManageOrganization || busy}
                    />
                  </label>
                  <label>
                    الموقع
                    <input value={data.branch.name} readOnly />
                  </label>
                  {pharmacy && data.branch.address && (
                    <label>
                      عنوان الموقع
                      <input dir="auto" value={data.branch.address} readOnly />
                    </label>
                  )}
                  <label>
                    المحافظة
                    <input value={data.organization.governorate || 'غير محددة'} readOnly />
                  </label>
                  <label>
                    رقم التواصل
                    <input value={data.organization.phone || 'غير محدد'} readOnly />
                  </label>
                  <label>
                    العملة
                    <input value="الدينار العراقي (د.ع)" readOnly />
                  </label>
                  <label>
                    التوقيت
                    <input value="بغداد — Asia/Baghdad" readOnly />
                  </label>
                  {canManageOrganization && (
                    <button className="ui-button" disabled={busy}>
                      حفظ التغييرات
                    </button>
                  )}
                </form>
                <p className="special-help">
                  تعديل بيانات الاشتراك والمحافظة ورقم التواصل متاح لمالك المنصّة. اختيار المظهر
                  محفوظ من المبدّل أعلى الواجهة.
                </p>
                {error && (
                  <p className="ui-error" role="alert">
                    {error}
                  </p>
                )}
                {success && (
                  <p className="ui-success" role="status">
                    {success}
                  </p>
                )}
              </section>
              {system === 'PharmaOS' && can('settings.manage') && (
                <>
                  <PharmacySettings base={base} section="logo" refresh={refresh} />
                  <section className="ui-card">
                    <PrescriptionTemplateSettings
                      api={branchApi}
                      disabled={busy}
                      incoming
                      onSaved={refresh}
                    />
                  </section>
                </>
              )}
            </div>
          ),
        },
        ...(system === 'PharmaOS'
          ? [
              {
                id: 'sale-printing',
                label: 'البيع والطباعة',
                content: <PharmacyPrintSettings branchId={data.branch.id} />,
              },
            ]
          : []),
        {
          id: 'permissions',
          label: pharmacy ? 'الفريق والدعوات' : 'الفريق والصلاحيات',
          content: (
            <div className="control-stack">
              {pharmacy && workspace.organizationWide && can('staff.manage') && (
                <PharmacyTeam
                  workspace={workspace}
                  branch={data.branch.id}
                  username={identity.user.username}
                />
              )}
              <section className="ui-card">
                <h2>صلاحيات حسابك</h2>
                <p>
                  {identity.user.name} · {identity.user.username}
                </p>
                <div className="special-permissions">
                  {data.owner ? (
                    <span className="special-badge">
                      {pharmacy ? 'مالك الصيدلية' : 'مالك الجهة — جميع صلاحيات مساحته'}
                    </span>
                  ) : (
                    data.permissions.map((p) => (
                      <span className="special-badge" key={p}>
                        {permissionLabels[p] || p}
                      </span>
                    ))
                  )}
                </div>
                {!!data.specialties.length && (
                  <>
                    <h3>اختصاصات LabOS المصرّح بها لحسابك</h3>
                    <div className="special-permissions">
                      {data.specialties.map((s) => (
                        <span className="special-badge" key={s}>
                          {labLabels[s as keyof typeof labLabels]}
                        </span>
                      ))}
                    </div>
                  </>
                )}
                {workspace?.system === system &&
                  workspace.organizationWide &&
                  (can('staff.manage') ||
                    can('branches.manage') ||
                    can('roles.manage') ||
                    can('audit.view')) && (
                    <a className="ui-button secondary" href={managementPath(workspace.id)}>
                      {pharmacy ? 'إدارة المؤسسة' : 'إدارة الفريق والدعوات'}
                    </a>
                  )}
                {system === 'LabOS' && (
                  <p className="special-notice">
                    تخصيص اختصاصات أعضاء المختبر يتم من لوحة مالك المنصّة. اعتماد التقارير صلاحية
                    مستقلة عن إدخال النتائج.
                  </p>
                )}
              </section>
              {pharmacy && data.owner && (
                <ConnectionSettings
                  org={data.organization.id}
                  branch={data.branch.id}
                  mode="pharmacy"
                />
              )}
            </div>
          ),
        },
        ...(system === 'LabOS' && specialty && can('settings.manage')
          ? [
              {
                id: 'specialty',
                label: 'إعدادات الاختصاص',
                content: <LabSettings base={base} specialty={specialty} />,
              },
            ]
          : []),
        ...(data.owner && !pharmacy
          ? [
              {
                id: 'connections',
                label: 'الربط مع الأنظمة',
                content: (
                  <ConnectionSettings
                    org={data.organization.id}
                    branch={data.branch.id}
                    mode={system === 'PharmaOS' ? 'pharmacy' : 'lab'}
                    specialty={specialty}
                  />
                ),
              },
            ]
          : []),
        ...(data.owner
          ? [
              {
                id: 'export',
                label: system === 'PharmaOS' ? 'إدارة البيانات' : 'تصدير البيانات',
                content:
                  system === 'PharmaOS' ? (
                    <ClinicDataManagement organizationId={data.organization.id} system="PharmaOS" />
                  ) : (
                    <DataExport organizationId={data.organization.id} />
                  ),
              },
            ]
          : []),
        {
          id: 'notifications',
          label: 'الإشعارات',
          content:
            system === 'PharmaOS' && can('settings.manage') ? (
              <PharmacySettings
                base={base}
                section="alerts"
                refresh={refresh}
                openAlerts={openAlerts}
              />
            ) : (
              <section className="ui-card">
                <h2>إعدادات الإشعارات</h2>
                {openAlerts ? (
                  <button type="button" className="ui-button secondary" onClick={openAlerts}>
                    عرض الإشعارات
                  </button>
                ) : (
                  <p>لا توجد إعدادات إشعارات متاحة لهذا الحساب.</p>
                )}
              </section>
            ),
        },
        {
          id: 'contact',
          label: 'التواصل',
          content:
            system === 'PharmaOS' ? (
              can('settings.manage') ? (
                <PharmacySettings base={base} section="communication" />
              ) : (
                <section className="ui-card">
                  <p>إعدادات التواصل متاحة للحساب المخوّل بإدارة إعدادات الصيدلية.</p>
                </section>
              )
            ) : null,
        },
        {
          id: 'security',
          label: pharmacy ? 'الحساب والأمان' : 'حسابي والأمان',
          content: <PasswordChange />,
        },
      ]}
    />
  );
}
const permissionLabels: Record<string, string> = {
  'workspace.view': 'عرض مساحة العمل',
  'pharmacy.sell': 'البيع في الصيدلية',
  'pharmacy.manage': 'المخزون والمشتريات',
  'lab.requests': 'استقبال وطلبات المختبر',
  'lab.results': 'إدخال النتائج',
  'lab.approve': 'اعتماد التقارير',
  'finance.manage': 'الحسابات والتقارير',
  'staff.manage': 'إدارة الفريق',
  'settings.manage': 'إدارة الإعدادات',
  'roles.manage': 'إدارة الأدوار',
  'branches.manage': 'إدارة المواقع',
  'audit.view': 'عرض سجل النشاط',
};
