'use client';
import { SystemIcon } from '../components/ui/system-icon';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  LayoutDashboard,
  Monitor,
  Users,
  ListOrdered,
  Stethoscope,
  Wallet,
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
  type QueueRow,
  type Api,
  baghdadDay,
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
import ClinicSettings, { SecurityForm } from './settings';
import Overview from './overview';
import './clinic.css';

const sections = [
  { id: 'overview', name: 'نظرة عامة', icon: LayoutDashboard, permission: 'clinical.manage' },
  { id: 'work', name: 'مساحة العمل', icon: Monitor, permission: 'clinical.manage' },
  { id: 'patients', name: 'المرضى', icon: Users, permission: 'patients.manage' },
  { id: 'queue', name: 'جدول الدور', icon: ListOrdered, permission: 'queue.manage' },
  { id: 'visits', name: 'الزيارات', icon: Stethoscope, permission: 'clinical.manage' },
  { id: 'accounts', name: 'الحسابات', icon: Wallet, permission: 'finance.manage' },
  { id: 'settings', name: 'الإعدادات', icon: Settings, permission: 'settings.manage' },
] as const;
export default function ClinicWorkspace({
  identity,
  selectedSite,
}: {
  identity: Identity;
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
  const can = useCallback((p: string) => workspace.permissions.includes(p), [workspace]);
  const [screen, setScreen] = useState<Screen>(sections.find((s) => can(s.permission))!.id),
    [tick, setTick] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [mobile, setMobile] = useState(false),
    [now, setNow] = useState<Date | null>(null),
    [visitId, setVisitId] = useState('');
  const [security, setSecurity] = useState(false);
  const [booking, setBooking] = useState<{ patient?: Patient; followUp?: FollowUp } | null>(null);
  const flush = useRef<null | (() => Promise<unknown>)>(null);
  useEffect(() => {
    document.documentElement.dir = 'rtl';
    document.documentElement.lang = 'ar';
    setReady(true);
    setNow(new Date());
    const clock = setInterval(() => setNow(new Date()), 60000),
      poll = setInterval(() => setTick((v) => v + 1), 15000);
    return () => {
      clearInterval(clock);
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
    book: (patient, followUp) => setBooking({ patient, followUp }),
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
          <b>{selectedSite?.name || workspace.name}</b>
          <small>{identity.user.name}</small>
        </div>
        <nav>
          {sections
            .filter((s) => can(s.permission))
            .map((s) => (
              <button
                disabled={!ready}
                key={s.id}
                className={screen === s.id ? 'active' : ''}
                onClick={() => navigate(s.id)}
              >
                <s.icon size={19} />
                {s.name}
              </button>
            ))}
        </nav>
        {workspace.system === 'ClinicOS+' && (
          <a
            className="clinic-back"
            href="/workspace"
            onClick={(e) => {
              if (flush.current) {
                e.preventDefault();
                void run(async () => {
                  await flush.current?.();
                  location.href = '/workspace';
                });
              }
            }}
          >
            <ArrowRight size={18} />
            إدارة المؤسسة والعملاء
          </a>
        )}
        {selectedSite?.mode === 'separate' && (
          <a
            className="clinic-back"
            href="/clinic?choose=1"
            onClick={(e) => {
              if (flush.current) {
                e.preventDefault();
                void run(async () => {
                  await flush.current?.();
                  location.assign('/clinic?choose=1');
                });
              }
            }}
          >
            اختيار عيادة أخرى
          </a>
        )}
        <button
          disabled={!ready || busy}
          className="clinic-logout"
          onClick={() =>
            void run(async () => {
              await flush.current?.();
              setSecurity(true);
            })
          }
        >
          <Settings size={18} />
          الحساب والأمان
        </button>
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
        <header className="clinic-topbar">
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
              <small>{selectedSite.address}</small>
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
          <time className="clinic-clock">
            {now
              ? new Intl.DateTimeFormat('ar-IQ', {
                  weekday: 'long',
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Asia/Baghdad',
                }).format(now)
              : 'توقيت بغداد'}
          </time>
        </header>
        <main className="clinic-content">
          <div className="clinic-title">
            <div>
              <p>
                {workspace.system || 'ClinicOS'} / {selectedSite?.name || workspace.name}
              </p>
              <h1>{sections.find((s) => s.id === screen)?.name}</h1>
            </div>
            {can('queue.manage') && (
              <button className="button primary" disabled={busy} onClick={() => setBooking({})}>
                حجز دور
              </button>
            )}
          </div>
          <ErrorBox message={error} />
          {!branch ? (
            <Panel title="لا يوجد فرع متاح">راجع مسؤول المؤسسة لإضافة فرع أو منحك الوصول.</Panel>
          ) : (
            <div key={`${org}:${branch}`}>
              {screen === 'overview' && can('clinical.manage') && <Overview {...actions} />}
              {screen === 'patients' && can('patients.manage') && <PatientsPanel {...actions} />}
              {screen === 'queue' && can('queue.manage') && <QueuePanel {...actions} />}
              {screen === 'work' && can('clinical.manage') && (
                <VisitEditor
                  {...actions}
                  visitId={visitId}
                  setVisitId={setVisitId}
                  registerFlush={registerFlush}
                />
              )}
              {screen === 'visits' && can('clinical.manage') && <VisitsPanel {...actions} />}
              {screen === 'accounts' && can('finance.manage') && <AccountsPanel {...actions} />}
              {screen === 'settings' && can('settings.manage') && (
                <ClinicSettings
                  {...actions}
                  organizationId={org}
                  clinicOS={workspace.system !== 'ClinicOS+'}
                />
              )}
            </div>
          )}
          <footer className="clinic-footer">
            نسخة تطويرية · استخدم بيانات وهمية فقط · توقيت بغداد · العملة د.ع
          </footer>
        </main>
      </div>
      {security && (
        <div className="clinic-dialog-backdrop">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="الحساب والأمان"
            className="clinic-dialog"
          >
            <div className="card-heading">
              <h2>الحساب والأمان</h2>
              <button
                className="icon-button"
                aria-label="إغلاق الأمان"
                onClick={() => setSecurity(false)}
              >
                <X />
              </button>
            </div>
            <SecurityForm />
          </section>
        </div>
      )}
      {booking && <BookingDialog {...actions} booking={booking} close={() => setBooking(null)} />}
    </div>
  );
}
function BookingDialog({
  booking,
  close,
  ...a
}: Actions & { booking: { patient?: Patient; followUp?: FollowUp }; close: () => void }) {
  const [q, setQ] = useState(''),
    [id, setId] = useState(booking.patient?.id || '');
  const { value: patients, error } = useLoad<Patient[]>(
    a.api,
    `patients?q=${encodeURIComponent(q)}`,
  );
  return (
    <div className="clinic-dialog-backdrop">
      <section role="dialog" aria-modal="true" aria-label="حجز دور" className="clinic-dialog">
        <div className="card-heading">
          <h2>حجز دور</h2>
          <button aria-label="إغلاق" className="icon-button" disabled={a.busy} onClick={close}>
            <X />
          </button>
        </div>
        <p>الحجز حسب اليوم ورقم الدور، وليس ساعة محددة.</p>
        <ErrorBox message={error} />
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void a.run(async () => {
              await a.api('queue', {
                patientId: id,
                day: String(f.get('day')),
                walkIn: f.get('walkIn') === 'on',
                ...(booking.followUp ? { followUpId: booking.followUp.id } : {}),
              });
              close();
              a.go('queue');
            });
          }}
        >
          {booking.patient ? (
            <p>
              <b>{booking.patient.name}</b> · ملف {num(booking.patient.fileNumber)}
            </p>
          ) : (
            <>
              <Field label="ابحث عن المريض" value={q} onChange={(e) => setQ(e.target.value)} />
              <label className="field">
                <span>المريض</span>
                <select
                  aria-label="المريض"
                  required
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                >
                  <option value="">اختر المريض المسجّل</option>
                  {patients?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.fileNumber} · {p.phone}
                    </option>
                  ))}
                </select>
              </label>
              <small>لتسجيل مريض جديد، افتح صفحة المرضى أولاً.</small>
            </>
          )}
          <Field
            label="يوم الحجز"
            name="day"
            type="date"
            required
            min={baghdadDay()}
            defaultValue={
              booking.followUp?.requestedDay && booking.followUp.requestedDay >= baghdadDay()
                ? booking.followUp.requestedDay
                : baghdadDay()
            }
          />
          <label className="clinic-check">
            <input type="checkbox" name="walkIn" />
            حضور مباشر الآن (تسجيل الوصول)
          </label>
          {booking.followUp && <p>طلب المتابعة: {booking.followUp.period}</p>}
          <button disabled={a.busy} className="button primary">
            تأكيد حجز الدور
          </button>
        </form>
      </section>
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
