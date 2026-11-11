'use client';
import { useEffect, useRef, useState } from 'react';
import { Plus, MapPin, Building2, X, ArrowLeft } from 'lucide-react';
import { type SiteDirectory } from '../../../../packages/contracts/src/clinic-sites';
import { SystemIcon } from '../components/ui/system-icon';
import './sites.css';
import PortfolioPanel from './portfolio';
type Org = SiteDirectory['organizations'][number];
async function call<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const res = await fetch('/api/clinic-sites' + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: body ? { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (!res.ok)
    throw Error(
      res.status === 409
        ? 'تغيّرت إعدادات المواقع أو الاسم مكرر. حدّث الصفحة وحاول مجدداً.'
        : res.status === 403
          ? 'ما عندك صلاحية لهذا الموقع أو الإجراء.'
          : 'تعذّر الحفظ. راجع الاسم والموقع وحاول مجدداً.',
    );
  return res.json();
}
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: React.ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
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
        <button className="icon-button" type="button" aria-label="إغلاق" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export default function ClinicSelector({ directory }: { directory: SiteDirectory }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [target, setTarget] = useState<Org | null>(null),
    [mode, setMode] = useState('comprehensive'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const sites = directory.organizations.flatMap((org) => org.sites.map((site) => ({ org, site }))),
    owners = directory.organizations.filter((o) => o.canManage);
  return (
    <main inert={!ready} className="clinic-picker" dir="rtl">
      <header>
        <a href="/" className="picker-brand">
          <SystemIcon system="ClinicOS" />
          ClinicOS
        </a>
        <a href="/">العودة للأنظمة</a>
      </header>
      <section className="picker-intro">
        <h1>{sites.length ? 'اختيار العيادة' : 'عياداتك'}</h1>
        {sites.length > 0 && <p>اختار العيادة اللي تريد تشتغل بيها اليوم</p>}
      </section>
      <div className={sites.length > 1 ? 'picker-with-portfolio' : undefined}>
        <section className={'picker-grid' + (!sites.length ? ' empty' : '')} aria-label="العيادات">
          {sites.map(({ org, site }) => (
            <article className="ui-card picker-site" key={site.id}>
              <Building2 aria-hidden="true" />
              <h2>{site.name}</h2>
              <p>
                <MapPin size={17} />
                {site.address || 'الموقع غير محدد'}
              </p>
              <p>
                {(site.visitors === undefined ? site.waiting : site.visitors) === null
                  ? 'العدد غير متاح'
                  : (site.visitors === undefined ? site.waiting : site.visitors) === 0
                    ? 'لا يوجد مراجعين'
                    : new Intl.NumberFormat('ar-IQ').format(
                        (site.visitors === undefined ? site.waiting : site.visitors) || 0,
                      ) + ' مراجع'}
              </p>
              <a className="ui-button" href={'/clinic?org=' + org.id + '&branch=' + site.id}>
                فتح العيادة <ArrowLeft size={17} />
              </a>
            </article>
          ))}
          {owners.length > 0 && (
            <button
              disabled={!ready}
              className="ui-card add-clinic"
              type="button"
              onClick={() => {
                setTarget(owners[0]);
                setMode(owners[0].sites.length ? 'separate' : 'comprehensive');
                setError('');
              }}
            >
              <Plus size={42} />
              <span>إضافة عيادة</span>
            </button>
          )}
        </section>
        {sites.length > 1 && owners.length > 0 && <PortfolioPanel />}
      </div>
      {!sites.length && !owners.length && (
        <p>لا يوجد عيادات مصرّح لك بيها حالياً. تواصل مع مالك العيادة لتحديد صلاحياتك.</p>
      )}
      {target && (
        <Modal title="إضافة عيادة" close={() => !busy && setTarget(null)}>
          <p>تگدر تستخدم نفس اسم العيادة لموقع مختلف؛ الاسم والموقع معاً يميّزان كل عيادة.</p>
          <form
            className="ui-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (pending.current) return;
              pending.current = true;
              setBusy(true);
              setError('');
              const f = new FormData(e.currentTarget);
              try {
                const result = await call<{ id: string; mode: string }>('/' + target.id, {
                  name: f.get('name'),
                  address: f.get('address'),
                  mode,
                  version: target.version,
                });
                location.assign(
                  result.mode === 'comprehensive'
                    ? '/clinic?org=' + target.id + '&branch=' + result.id
                    : '/clinic?choose=1',
                );
              } catch (e) {
                setError((e as Error).message);
                setBusy(false);
                pending.current = false;
              }
            }}
          >
            {owners.length > 1 && (
              <label>
                حساب العيادة
                <select
                  aria-label="حساب العيادة"
                  value={target.id}
                  onChange={(e) => {
                    const next = owners.find((o) => o.id === e.target.value)!;
                    setTarget(next);
                    setMode(next.sites.length ? 'separate' : 'comprehensive');
                  }}
                >
                  {owners.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              اسم العيادة
              <input name="name" minLength={2} maxLength={120} required disabled={busy} />
            </label>
            <label>
              الموقع
              <input name="address" minLength={2} maxLength={300} required disabled={busy} />
            </label>
            <fieldset className="clinic-mode">
              <legend>طريقة إدارة العيادة</legend>
              <label>
                <input
                  type="radio"
                  name="mode"
                  value="comprehensive"
                  checked={mode === 'comprehensive'}
                  disabled={busy || target.sites.length > 0}
                  onChange={() => setMode('comprehensive')}
                />
                <span>
                  <b>عيادة شاملة</b>
                  <small>تدير كل شغلك بمكان واحد، وتگدر تفصل المواقع لاحقاً من الإعدادات</small>
                </span>
              </label>
              <label>
                <input
                  type="radio"
                  name="mode"
                  value="separate"
                  checked={mode === 'separate'}
                  disabled={busy}
                  onChange={() => setMode('separate')}
                />
                <span>
                  <b>عيادات منفصلة</b>
                  <small>مساحة عمل خاصة لكل موقع، وتختار العيادة بعد تسجيل الدخول</small>
                </span>
              </label>
            </fieldset>
            {error && (
              <p role="alert" className="ui-error">
                {error}
              </p>
            )}
            <button className="ui-button" disabled={busy}>
              حفظ العيادة
            </button>
          </form>
        </Modal>
      )}
    </main>
  );
}
export function SiteManagement({ organizationId }: { organizationId: string }) {
  const [org, setOrg] = useState<Org | null>(null),
    [error, setError] = useState(''),
    [split, setSplit] = useState(false),
    [busy, setBusy] = useState(false),
    [others, setOthers] = useState([{ name: '', address: '' }]),
    [grants, setGrants] = useState<Record<string, string[]>>({});
  const pending = useRef(false);
  const load = () =>
    call<SiteDirectory>('').then((data) => {
      const o = data.organizations.find((o) => o.id === organizationId) || null;
      setOrg(o);
      setGrants(Object.fromEntries(o?.staff.map((s) => [s.id, s.branchIds]) || []));
    });
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, [organizationId]);
  return (
    <section className="ui-card site-management">
      <h2>إدارة المواقع</h2>
      {error && (
        <p className="ui-error" role="alert">
          {error}
        </p>
      )}
      {org?.canManage ? (
        <>
          <p>طريقة الإدارة: {org.mode === 'comprehensive' ? 'عيادة شاملة' : 'عيادات منفصلة'}</p>
          {org.mode === 'comprehensive' ? (
            <>
              <p>
                كل السجلات محفوظة حالياً ضمن موقع واحد. الفصل يحافظ على روابط الزيارات والدفعات
                والمرفقات الأصلية.
              </p>
              <button
                className="ui-button"
                type="button"
                onClick={() => {
                  setSplit(true);
                  setError('');
                }}
              >
                فصل العيادات
              </button>
            </>
          ) : (
            <>
              <a className="ui-button secondary" href="/clinic?choose=1">
                اختيار العيادة وإضافة موقع
              </a>
              <h3>صلاحيات الموظفين لكل موقع</h3>
              <form
                className="ui-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (pending.current) return;
                  pending.current = true;
                  setBusy(true);
                  setError('');
                  try {
                    await call(
                      '/' + org.id + '/grants',
                      {
                        version: org.version,
                        grants: org.staff.map((s) => ({
                          memberId: s.id,
                          branchIds: grants[s.id] || [],
                        })),
                      },
                      'PATCH',
                    );
                    await load();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                    pending.current = false;
                  }
                }}
              >
                {org.staff.map((s) => (
                  <fieldset key={s.id}>
                    <legend>
                      {s.name} — {s.username}
                    </legend>
                    {org.sites.map((site) => (
                      <label className="check" key={site.id}>
                        <input
                          type="checkbox"
                          checked={(grants[s.id] || []).includes(site.id)}
                          onChange={(e) =>
                            setGrants((g) => ({
                              ...g,
                              [s.id]: e.target.checked
                                ? [...(g[s.id] || []), site.id]
                                : (g[s.id] || []).filter((id) => id !== site.id),
                            }))
                          }
                        />
                        {site.name}
                      </label>
                    ))}
                  </fieldset>
                ))}
                {org.staff.length ? (
                  <button className="ui-button" disabled={busy}>
                    حفظ صلاحيات المواقع
                  </button>
                ) : (
                  <p>لا يوجد موظفون حالياً.</p>
                )}
              </form>
            </>
          )}
          {split && (
            <Modal title="معاينة فصل العيادات" close={() => !busy && setSplit(false)}>
              <form
                className="ui-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (pending.current) return;
                  pending.current = true;
                  setBusy(true);
                  setError('');
                  const f = new FormData(e.currentTarget);
                  try {
                    await call('/' + org.id + '/split', {
                      keepBranchId: org.sites[0].id,
                      keeper: { name: f.get('keeperName'), address: f.get('keeperAddress') },
                      others,
                      version: org.version,
                      staff: org.staff.map((s) => ({
                        memberId: s.id,
                        sites: f.getAll('staff-' + s.id).map(Number),
                      })),
                    });
                    location.assign('/clinic?choose=1');
                  } catch (e) {
                    setError((e as Error).message);
                    setBusy(false);
                    pending.current = false;
                  }
                }}
              >
                <div className="preview-summary">
                  <b>الافتراضي: الاحتفاظ بكل السجلات الحالية ضمن موقع واحد</b>
                  <p>
                    الموقع أدناه يحتفظ بجميع المرضى والزيارات والدفعات والمرفقات الحالية وبنفس
                    المعرّفات. المواقع الأخرى تبدأ فارغة؛ ما نوزّع التاريخ القديم بالتخمين.
                  </p>
                </div>
                <fieldset>
                  <legend>الموقع الذي يحتفظ بالسجلات الحالية</legend>
                  <label>
                    اسم موقع الاحتفاظ
                    <input
                      name="keeperName"
                      defaultValue={org.sites[0]?.name}
                      minLength={2}
                      maxLength={120}
                      required
                    />
                  </label>
                  <label>
                    موقع الاحتفاظ
                    <input
                      name="keeperAddress"
                      defaultValue={org.sites[0]?.address}
                      minLength={2}
                      maxLength={300}
                      required
                    />
                  </label>
                </fieldset>
                {others.map((site, i) => (
                  <fieldset key={i}>
                    <legend>الموقع الجديد {i + 1}</legend>
                    <label>
                      اسم الموقع الجديد
                      <input
                        value={site.name}
                        minLength={2}
                        maxLength={120}
                        required
                        onChange={(e) =>
                          setOthers((v) =>
                            v.map((s, n) => (n === i ? { ...s, name: e.target.value } : s)),
                          )
                        }
                      />
                    </label>
                    <label>
                      عنوان الموقع الجديد
                      <input
                        value={site.address}
                        minLength={2}
                        maxLength={300}
                        required
                        onChange={(e) =>
                          setOthers((v) =>
                            v.map((s, n) => (n === i ? { ...s, address: e.target.value } : s)),
                          )
                        }
                      />
                    </label>
                    {others.length > 1 && (
                      <button
                        type="button"
                        className="ui-button secondary"
                        onClick={() => setOthers((v) => v.filter((_, n) => n !== i))}
                      >
                        إزالة هذا الموقع من المعاينة
                      </button>
                    )}
                  </fieldset>
                ))}
                <button
                  className="ui-button secondary"
                  type="button"
                  disabled={others.length >= 19}
                  onClick={() => setOthers((v) => [...v, { name: '', address: '' }])}
                >
                  إضافة موقع آخر للمعاينة
                </button>
                <h3>تخصيص مواقع الموظفين</h3>
                {org.staff.map((s) => (
                  <fieldset key={s.id}>
                    <legend>{s.name}</legend>
                    {[
                      org.sites[0].name,
                      ...others.map((o, i) => o.name || 'الموقع الجديد ' + (i + 1)),
                    ].map((name, i) => (
                      <label className="check" key={i}>
                        <input
                          type="checkbox"
                          name={'staff-' + s.id}
                          value={i}
                          defaultChecked={i === 0}
                        />
                        {name}
                      </label>
                    ))}
                  </fieldset>
                ))}
                {error && (
                  <p className="ui-error" role="alert">
                    {error}
                  </p>
                )}
                <button className="ui-button" disabled={busy}>
                  تأكيد الفصل وحفظ المواقع
                </button>
              </form>
            </Modal>
          )}
        </>
      ) : org ? (
        <p>إدارة المواقع متاحة لمالك العيادة فقط.</p>
      ) : (
        <p>جارٍ تحميل إعدادات المواقع…</p>
      )}
    </section>
  );
}
