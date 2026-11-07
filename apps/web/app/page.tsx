'use client';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Activity,
  ArrowUpLeft,
  ArrowUpRight,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { ar, en, type TranslationKey } from '../../../packages/localization/src';
import { permissions, type Identity, type Workspace } from '../../../packages/contracts/src';
import PlatformClients from './components/platform-clients';

const clinicModules = new Set(['patients', 'appointments', 'encounters', 'finance', 'inventory']);

type Page =
  | 'overview'
  | 'branches'
  | 'team'
  | 'roles'
  | 'settings'
  | 'modules'
  | 'platform'
  | 'clients'
  | 'audit'
  | 'invitations';
type Member = {
  id: string;
  active: boolean;
  organizationWide: boolean;
  user: { name: string; username: string };
  role: { name: string; systemKey: string | null };
};
type Role = { id: string; name: string; systemKey: string | null; permissions: string[] };
type EventRow = { id: string; action: string; targetId: string; createdAt: string };
type PlatformRow = {
  id: string;
  name: string;
  createdAt: string;
  _count: { branches: number; memberships: number };
};
class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code?: 'CSRF_ORIGIN',
  ) {
    super('API request failed');
  }
}
async function api<T>(path: string, body?: unknown, method?: string): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: method || (body === undefined ? 'GET' : 'POST'),
    headers:
      body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null);
    const code =
      error && typeof error === 'object' && 'code' in error && error.code === 'CSRF_ORIGIN'
        ? 'CSRF_ORIGIN'
        : undefined;
    throw new ApiError(response.status, code);
  }
  return response.json() as Promise<T>;
}
function Field({
  label,
  name,
  type = 'text',
  required = true,
  defaultValue,
  minLength,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
  minLength?: number;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        name={name}
        type={type}
        required={required}
        minLength={minLength}
        maxLength={type === 'password' ? 12 : name === 'username' ? 64 : 300}
        defaultValue={defaultValue}
        autoComplete={
          type === 'password' ? 'current-password' : name === 'username' ? 'username' : 'off'
        }
      />
    </label>
  );
}
function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children}
    </section>
  );
}

export default function Home() {
  const [locale, setLocale] = useState<'ar' | 'en'>('ar');
  const dictionary = locale === 'ar' ? ar : en;
  const t = (key: TranslationKey) => dictionary[key];
  const roleLabel = (name: string) => (name in en ? t(name as TranslationKey) : name);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [initial, setInitial] = useState(true);
  const [developerEnabled, setDeveloperEnabled] = useState(false);
  const [developerOrigin, setDeveloperOrigin] = useState<string | null>(null);
  const [workspaceId, setWorkspaceId] = useState('');
  const [branch, setBranch] = useState('');
  const [page, setPage] = useState<Page>('overview');
  const [mobile, setMobile] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [mode, setMode] = useState<'login' | 'register' | 'invited'>('login');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [stats, setStats] = useState<{ branches: number; members: number } | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [organizations, setOrganizations] = useState<PlatformRow[]>([]);
  const [listPage, setListPage] = useState(1);
  const [fetching, setFetching] = useState(false);
  const [inviteToken, setInviteToken] = useState('');
  const [inviteScope, setInviteScope] = useState('wide');
  const [newWorkspace, setNewWorkspace] = useState(false);
  const workspace =
    identity?.workspaces.find((w) => w.id === workspaceId) || identity?.workspaces[0];
  const can = (permission: string) =>
    !!workspace?.organizationWide && !!workspace?.permissions.includes(permission);
  const reload = useCallback(async () => {
    const me = await api<Identity>('auth/me');
    setIdentity(me);
    setPage((current) =>
      me.user.platformAdmin && me.workspaces.length === 0
        ? 'platform'
        : current === 'platform' && !me.user.platformAdmin
          ? 'overview'
          : current,
    );
    setWorkspaceId((id) =>
      me.workspaces.some((w) => w.id === id) ? id : me.workspaces[0]?.id || '',
    );
  }, []);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 850px)');
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobile(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    let cancelled = false;
    void api<{ enabled: boolean; configuredOrigin?: string }>('auth/developer-access')
      .then((result) => {
        if (cancelled) return;
        setDeveloperEnabled(result.enabled === true);
        setDeveloperOrigin(
          result.enabled === true && typeof result.configuredOrigin === 'string'
            ? result.configuredOrigin
            : null,
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    void reload()
      .catch(() => {})
      .finally(() => setInitial(false));
    const saved = localStorage.getItem('clinicos_language');
    if (saved === 'en') setLocale('en');
  }, [reload]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('clinicos_language', locale);
  }, [locale]);
  const showError = useCallback(
    (e: unknown) => {
      const key =
        e instanceof ApiError && e.code === 'CSRF_ORIGIN'
          ? 'originMismatch'
          : e instanceof ApiError
            ? e.status === 400
              ? 'invalid'
              : e.status === 403
                ? 'forbidden'
                : e.status === 409
                  ? 'conflict'
                  : e.status === 401
                    ? 'unauthenticated'
                    : 'error'
            : 'error';
      setError((locale === 'ar' ? ar : en)[key]);
      if (e instanceof ApiError && e.status === 401) setIdentity(null);
    },
    [locale],
  );
  useEffect(() => {
    let cancelled = false;
    if (!identity) return;
    setFetching(true);
    const load = async () => {
      const prefix = `organizations/${workspace?.id}`;
      if (page === 'platform') {
        const rows = await api<PlatformRow[]>(`platform/organizations?page=${listPage}`);
        if (!cancelled) setOrganizations(rows);
        return;
      }
      if (!workspace) return;
      if (page === 'overview') {
        const data = await api<{ branches: number; members: number }>(
          `${prefix}/dashboard${branch ? `?branchId=${branch}` : ''}`,
        );
        if (!cancelled) setStats(data);
      }
      if (page === 'team' || page === 'roles') {
        const rows = await api<Role[]>(`${prefix}/roles`);
        if (!cancelled) setRoles(rows);
      }
      if (page === 'team') {
        const rows = await api<Member[]>(`${prefix}/members?page=${listPage}`);
        if (!cancelled) setMembers(rows);
      }
      if (page === 'audit') {
        const rows = await api<EventRow[]>(`${prefix}/audit?page=${listPage}`);
        if (!cancelled) setEvents(rows);
      }
    };
    void load()
      .catch((e) => {
        if (!cancelled) showError(e);
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [identity, workspace?.id, page, branch, listPage, showError]);
  async function perform(action: () => Promise<unknown>, refresh = true) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
      if (refresh) await reload();
      setMessage(t('success'));
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }
  const data = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
  };
  const go = (target: Page) => {
    setPage(target);
    setListPage(1);
    setMobile(false);
    setError('');
    setMessage('');
    setInviteToken('');
  };
  const switchWorkspace = (value: string) => {
    setStats(null);
    setMembers([]);
    setRoles([]);
    setEvents([]);
    setWorkspaceId(value);
    setBranch('');
    setInviteToken('');
    go('overview');
  };
  const prefix = `organizations/${workspace?.id}`;
  const nav = [
    { key: 'overview' as Page, icon: LayoutDashboard },
    { key: 'branches' as Page, icon: Building2 },
    { key: 'team' as Page, icon: Users, permission: 'staff.manage' },
    { key: 'roles' as Page, icon: ShieldCheck, permission: 'roles.manage' },
    { key: 'audit' as Page, icon: ClipboardList, permission: 'audit.view' },
    { key: 'settings' as Page, icon: Settings, permission: 'settings.manage' },
    { key: 'modules' as Page, icon: Activity },
    { key: 'invitations' as Page, icon: Users },
  ];
  const notice = (
    <>
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="notice success" role="status">
          <Check size={18} />
          {message}
        </div>
      )}
    </>
  );
  const languageButton = (
    <button className="language" onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}>
      <Globe size={17} />
      {t('language')}
    </button>
  );
  const Arrow = locale === 'ar' ? ArrowUpLeft : ArrowUpRight;
  const acceptForm = (
    <form
      className="form"
      onSubmit={(e) => {
        const v = data(e);
        void perform(() => api('invitations/accept', { token: v.token }));
        e.currentTarget.reset();
      }}
    >
      <Field label={t('token')} name="token" />
      <button disabled={busy} className="button secondary">
        {t('accept')}
      </button>
    </form>
  );
  if (initial)
    return (
      <main className="loading-screen">
        <Activity size={32} />
        <p>{t('loading')}</p>
      </main>
    );
  if (!identity)
    return (
      <div className="auth-layout">
        <section className="auth-story">
          <div className="brand">
            <span className="brand-icon">
              <Activity />
            </span>
            <b dir="ltr">
              ClinicOS<span>✦</span>
            </b>
          </div>
          <div>
            <span className="eyebrow">{t('foundation')}</span>
            <h1>{t('authTitle')}</h1>
            <p>{t('authDescription')}</p>
            <div className="story-grid">
              <div>
                <Building2 />
                <span>{t('branches')}</span>
              </div>
              <div>
                <Users />
                <span>{t('team')}</span>
              </div>
              <div>
                <ShieldCheck />
                <span>{t('roles')}</span>
              </div>
            </div>
          </div>
          <small>{t('noPatients')}</small>
        </section>
        <main className="auth-form">
          <div className="auth-language">{languageButton}</div>
          <div className="auth-box">
            <span className="eyebrow">CLINICOS WORKSPACE</span>
            <h2>{t(mode)}</h2>
            <p>{mode === 'invited' ? t('invitationSignup') : t('subtitle')}</p>
            <div className="auth-tabs">
              {(['login', 'register', 'invited'] as const).map((v) => (
                <button
                  key={v}
                  className={mode === v ? 'selected' : ''}
                  onClick={() => {
                    setMode(v);
                    setError('');
                  }}
                >
                  {t(v)}
                </button>
              ))}
            </div>
            {notice}
            <form
              className="form"
              onSubmit={(e) => {
                const v = data(e);
                void perform(async () => {
                  if (mode === 'login')
                    await api('auth/login', { username: v.username, password: v.password });
                  else if (mode === 'register') await api('auth/register', v);
                  else {
                    const { token, ...account } = v;
                    await api('auth/signup', account);
                    await api('invitations/accept', { token });
                  }
                });
              }}
            >
              {mode !== 'login' && <Field label={t('name')} name="name" />}
              <Field label={t('username')} name="username" />
              <Field label={t('password')} name="password" type="password" minLength={4} />
              {mode === 'register' && (
                <>
                  <Field label={t('organization')} name="organizationName" />
                  <Field label={t('firstBranch')} name="branchName" />
                </>
              )}
              {mode === 'invited' && <Field label={t('token')} name="token" />}
              <button className="button primary" disabled={busy}>
                {busy ? t('loading') : t(mode)}
                <Arrow size={18} />
              </button>
            </form>
            {process.env.NODE_ENV === 'development' && developerEnabled && (
              <div className="developer-login">
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    // Navigate to the exact trusted Codespaces origin before posting.
                    // Never relax the API's CSRF Origin check.
                    if (developerOrigin && window.location.origin !== developerOrigin) {
                      window.location.assign(developerOrigin);
                      return;
                    }
                    void perform(async () => {
                      await api('auth/developer-login', {});
                      await reload();
                      go('platform');
                    }, false);
                  }}
                >
                  {t('developerLogin')}
                </button>
                <p className="fineprint">{t('developerLoginNotice')}</p>
              </div>
            )}
            <p className="fineprint">{t('passwordNotice')}</p>
          </div>
        </main>
      </div>
    );
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-IQ' : 'en-GB', {
    dateStyle: 'long',
    timeZone: workspace?.timezone || 'Asia/Baghdad',
  }).format(new Date());
  const pageTitle = t(page);
  const denied =
    (page === 'team' && !can('staff.manage')) ||
    (page === 'roles' && !can('roles.manage')) ||
    (page === 'audit' && !can('audit.view')) ||
    (page === 'settings' && !can('settings.manage')) ||
    (['platform', 'clients'].includes(page) && !identity.user.platformAdmin);
  return (
    <div className="app-shell">
      <button
        aria-label={t('cancel')}
        className={`sidebar-scrim ${mobile ? 'visible' : ''}`}
        onClick={() => setMobile(false)}
      />
      <aside
        id="workspace-navigation"
        inert={narrow && !mobile}
        className={`sidebar ${mobile ? 'open' : ''}`}
      >
        <div className="brand">
          <span className="brand-icon">
            <Activity size={24} />
          </span>
          <b dir="ltr">
            ClinicOS<span>✦</span>
          </b>
          <button
            className="icon-button close-menu"
            aria-label={t('cancel')}
            onClick={() => setMobile(false)}
          >
            <X />
          </button>
        </div>
        <div className="workspace-select">
          <span className="workspace-symbol">
            <Building2 size={20} />
          </span>
          <label>
            <small>{t('workspace')}</small>
            <select
              aria-label={t('workspace')}
              value={workspace?.id || ''}
              onChange={(e) => switchWorkspace(e.target.value)}
            >
              {identity.workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <span className="nav-label">{t('operational')}</span>
        <nav>
          {nav
            .filter((n) => !n.permission || can(n.permission))
            .map((n) => (
              <button
                key={n.key}
                onClick={() => go(n.key)}
                className={page === n.key ? 'nav-link active' : 'nav-link'}
              >
                <n.icon size={19} />
                <span>{t(n.key)}</span>
                {n.key === 'modules' && <span className="nav-dot" />}
              </button>
            ))}
        </nav>
        {workspace?.permissions.some((p) =>
          ['patients.manage', 'clinical.manage', 'queue.manage', 'finance.manage'].includes(p),
        ) && (
          <a className="nav-link" href="/clinic">
            <Stethoscope size={19} />
            {t('clinicWorkspace')}
          </a>
        )}
        {identity.user.platformAdmin && (
          <>
            <span className="nav-label">{t('management')}</span>
            <button
              className={page === 'clients' ? 'nav-link active' : 'nav-link'}
              onClick={() => go('clients')}
            >
              <Users size={19} />
              {t('clients')}
            </button>
            <button className="nav-link" onClick={() => go('platform')}>
              <ShieldCheck size={19} />
              {t('platform')}
            </button>
          </>
        )}
        <div className="sidebar-bottom">
          <div className="development">
            <ShieldCheck size={18} />
            <small>{t('noPatients')}</small>
          </div>
          <div className="profile">
            <span className="avatar">{identity.user.name.slice(0, 1)}</span>
            <div>
              <b>{identity.user.name}</b>
              <small>{workspace ? roleLabel(workspace.roleName) : t('workspace')}</small>
            </div>
            <button
              className="icon-button"
              aria-label={t('logout')}
              title={t('logout')}
              onClick={() =>
                void perform(async () => {
                  await api('auth/logout', {});
                  setIdentity(null);
                }, false)
              }
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-toggle"
              aria-label={t('workspace')}
              onClick={() => setMobile(true)}
            >
              <Menu />
            </button>
            <span>{workspace?.name || t('workspace')}</span>
            <ChevronLeft size={14} />
            <strong>{pageTitle}</strong>
          </div>
          <div className="topbar-actions">
            {languageButton}
            <span className="avatar small">{identity.user.name.slice(0, 1)}</span>
          </div>
        </header>
        <main className="content">
          <div className="page-header">
            <div>
              <span className="eyebrow">{t('foundation')}</span>
              <h1>
                {page === 'overview'
                  ? `${t('greeting')}، ${identity.user.name.split(' ')[0]}`
                  : pageTitle}
                <span className="title-dot">.</span>
              </h1>
              <p>{page === 'overview' ? t('subtitle') : t('scopeNote')}</p>
            </div>
            <div className="date-branch">
              {workspace?.permissions.some((p) =>
                ['patients.manage', 'clinical.manage', 'queue.manage', 'finance.manage'].includes(
                  p,
                ),
              ) && (
                <a className="button primary" href="/clinic">
                  {t('clinicWorkspace')}
                </a>
              )}
              <span className="date">{date}</span>
              {workspace && (
                <label className="branch-filter">
                  <Building2 size={17} />
                  <select
                    aria-label={t('branch')}
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  >
                    <option value="">{t('allBranches')}</option>
                    {workspace.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} />
                </label>
              )}
            </div>
          </div>
          {notice}
          {fetching && (
            <p className="loading-line" role="status">
              {t('loading')}
            </p>
          )}
          {denied ? (
            <Panel title={t('noAccess')}>{null}</Panel>
          ) : (
            <>
              {page === 'overview' && (
                <>
                  <div className="section-heading">
                    <h2>{t('today')}</h2>
                    <span className="live-label">
                      <i />
                      {t('live')}
                    </span>
                  </div>
                  <div className="stats-grid">
                    {[
                      {
                        label: t('branchCount'),
                        value: stats ? new Intl.NumberFormat(locale).format(stats.branches) : '—',
                        icon: Building2,
                        color: 'green',
                      },
                      {
                        label: t('activeMembers'),
                        value: stats ? new Intl.NumberFormat(locale).format(stats.members) : '—',
                        icon: Users,
                        color: 'blue',
                      },
                      {
                        label: t('secureAccess'),
                        value: workspace?.organizationWide ? t('organizationWide') : t('limited'),
                        icon: ShieldCheck,
                        color: 'purple',
                      },
                    ].map((card, i) => (
                      <article className={`stat-card ${card.color}`} key={card.label}>
                        <div>
                          <span>{card.label}</span>
                          <card.icon size={20} />
                        </div>
                        <strong className={i === 2 ? 'text-stat' : ''}>{card.value}</strong>
                        <small>
                          {i === 2 ? roleLabel(workspace?.roleName || '') : t('scopeNote')}
                        </small>
                      </article>
                    ))}
                  </div>
                  <section className="welcome-panel">
                    <div className="welcome-copy">
                      <span className="eyebrow">{t('overviewTag')}</span>
                      <h2>{t('gettingStarted')}</h2>
                      <p>{t('gettingDescription')}</p>
                      <button
                        className="button primary"
                        onClick={() => go(can('staff.manage') ? 'team' : 'branches')}
                      >
                        {can('staff.manage') ? t('invite') : t('branches')}
                        <Arrow size={17} />
                      </button>
                    </div>
                    <div className="welcome-art" aria-hidden="true">
                      <div className="art-ring ring-one" />
                      <div className="art-ring ring-two" />
                      <div className="art-center">
                        <Activity size={58} strokeWidth={1.5} />
                      </div>
                      <span className="art-chip chip-one">
                        <ShieldCheck size={23} />
                      </span>
                      <span className="art-chip chip-two">
                        <Building2 size={23} />
                      </span>
                      <span className="art-chip chip-three">
                        <Users size={23} />
                      </span>
                    </div>
                  </section>
                  <div className="section-heading">
                    <h2>{t('quickActions')}</h2>
                  </div>
                  <div className="quick-grid">
                    {[
                      {
                        page: 'branches' as Page,
                        title: t('viewBranches'),
                        label: t('addBranch'),
                        icon: Building2,
                        permission: 'branches.manage',
                      },
                      {
                        page: 'team' as Page,
                        title: t('viewTeam'),
                        label: t('invite'),
                        icon: Users,
                        permission: 'staff.manage',
                      },
                      {
                        page: 'settings' as Page,
                        title: t('viewSettings'),
                        label: t('settings'),
                        icon: Settings,
                        permission: 'settings.manage',
                      },
                    ]
                      .filter((a) => can(a.permission))
                      .map((a) => (
                        <button className="quick-card" key={a.page} onClick={() => go(a.page)}>
                          <span className="quick-icon">
                            <a.icon size={22} />
                          </span>
                          <b>{a.label}</b>
                          <small>{a.title}</small>
                          <Arrow size={18} />
                        </button>
                      ))}
                  </div>
                  <div className="clinical-note">
                    <span className="note-icon">
                      <Stethoscope size={23} />
                    </span>
                    <div>
                      <h3>{t('clinicalTitle')}</h3>
                      <p>{t('clinicalDescription')}</p>
                    </div>
                    <button className="text-button" onClick={() => go('modules')}>
                      {t('roadmap')}
                      <Arrow size={15} />
                    </button>
                  </div>
                </>
              )}
              {page === 'branches' && (
                <div className="two-columns">
                  <Panel title={t('branches')}>
                    <div className="branch-list">
                      {workspace?.branches.length ? (
                        workspace.branches.map((b) => (
                          <article key={b.id}>
                            <span className="branch-card-icon">
                              <Building2 />
                            </span>
                            <div>
                              <h3>{b.name}</h3>
                              <p>{b.address || '—'}</p>
                            </div>
                            <span className="badge">{t('active')}</span>
                          </article>
                        ))
                      ) : (
                        <p>{t('empty')}</p>
                      )}
                    </div>
                  </Panel>
                  {can('branches.manage') && (
                    <Panel title={t('addBranch')}>
                      <form
                        className="form"
                        onSubmit={(e) => {
                          const v = data(e);
                          void perform(() => api(`${prefix}/branches`, v));
                          e.currentTarget.reset();
                        }}
                      >
                        <Field label={t('branchName')} name="name" />
                        <Field label={t('address')} name="address" required={false} />
                        <button disabled={busy} className="button primary">
                          <Plus size={17} />
                          {t('create')}
                        </button>
                      </form>
                    </Panel>
                  )}
                </div>
              )}
              {page === 'team' && (
                <>
                  <Panel title={t('team')}>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>{t('name')}</th>
                            <th>{t('role')}</th>
                            <th>{t('scope')}</th>
                            <th>{t('status')}</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {members.map((m) => (
                            <tr key={m.id}>
                              <td>
                                <b>{m.user.name}</b>
                                <small dir="ltr">{m.user.username}</small>
                              </td>
                              <td>{roleLabel(m.role.name)}</td>
                              <td>{m.organizationWide ? t('organizationWide') : t('limited')}</td>
                              <td>
                                <span className={`badge ${m.active ? '' : 'muted'}`}>
                                  {m.active ? t('active') : t('suspended')}
                                </span>
                              </td>
                              <td>
                                {m.role.systemKey !== 'owner' &&
                                  m.user.username !== identity.user.username && (
                                    <button
                                      className="text-button"
                                      disabled={busy}
                                      onClick={() => {
                                        if (!m.active || confirm(t('confirmSuspend')))
                                          void perform(() =>
                                            api(
                                              `${prefix}/members/${m.id}`,
                                              { active: !m.active },
                                              'PATCH',
                                            ),
                                          );
                                      }}
                                    >
                                      {m.active ? t('suspend') : t('restore')}
                                    </button>
                                  )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Panel>
                  <div className="two-columns">
                    <Panel title={t('invite')} description={t('inviteDescription')}>
                      <form
                        className="form"
                        onSubmit={(e) => {
                          const v = data(e);
                          void perform(async () => {
                            const result = await api<{ token: string }>(`${prefix}/invitations`, {
                              username: v.username,
                              roleId: v.roleId,
                              organizationWide: v.scope === 'wide',
                              branchIds: v.scope === 'wide' ? [] : [v.branchId],
                            });
                            await reload();
                            setInviteToken(result.token);
                          }, false);
                        }}
                      >
                        <Field label={t('username')} name="username" />
                        <label className="field">
                          <span>{t('role')}</span>
                          <select name="roleId" required>
                            {roles
                              .filter(
                                (r) =>
                                  r.systemKey !== 'owner' &&
                                  r.permissions.every((p) => workspace?.permissions.includes(p)),
                              )
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  {roleLabel(r.name)}
                                </option>
                              ))}
                          </select>
                        </label>
                        <label className="field">
                          <span>{t('scope')}</span>
                          <select
                            name="scope"
                            value={inviteScope}
                            onChange={(e) => setInviteScope(e.target.value)}
                          >
                            <option value="wide">{t('organizationWide')}</option>
                            <option value="branch">{t('limited')}</option>
                          </select>
                        </label>
                        {inviteScope === 'branch' && (
                          <label className="field">
                            <span>{t('selectedBranch')}</span>
                            <select name="branchId" required>
                              {workspace?.branches.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                        <button disabled={busy} className="button primary">
                          {t('generate')}
                        </button>
                      </form>
                      {inviteToken && (
                        <div className="token-box" role="status">
                          <p>{t('tokenNotice')}</p>
                          <code dir="ltr">{inviteToken}</code>
                          <button
                            className="text-button"
                            onClick={() =>
                              void navigator.clipboard
                                .writeText(inviteToken)
                                .then(() => setMessage(t('copied')))
                                .catch(() => setError(t('error')))
                            }
                          >
                            {t('copy')}
                          </button>
                        </div>
                      )}
                    </Panel>
                    <Panel title={t('accept')} description={t('acceptDescription')}>
                      {acceptForm}
                    </Panel>
                  </div>
                </>
              )}
              {page === 'roles' && (
                <div className="two-columns">
                  <Panel title={t('roles')}>
                    <div className="role-list">
                      {roles.map((r) => (
                        <article key={r.id}>
                          <h3>{roleLabel(r.name)}</h3>
                          {r.systemKey && <small>{t('protectedRole')}</small>}
                          <div className="permission-chips">
                            {r.permissions.map((p) => (
                              <span key={p}>{t(p as TranslationKey)}</span>
                            ))}
                          </div>
                        </article>
                      ))}
                    </div>
                  </Panel>
                  <Panel title={t('manageRoles')}>
                    <form
                      className="form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const f = new FormData(e.currentTarget);
                        void perform(() =>
                          api(`${prefix}/roles`, {
                            name: f.get('name'),
                            permissions: f.getAll('permissions'),
                          }),
                        );
                        e.currentTarget.reset();
                      }}
                    >
                      <Field label={t('roleName')} name="name" />
                      <fieldset>
                        <legend>{t('permissions')}</legend>
                        {permissions.map((p) => (
                          <label className="checkbox" key={p}>
                            <input type="checkbox" name="permissions" value={p} />
                            {t(p)}
                          </label>
                        ))}
                      </fieldset>
                      <button disabled={busy} className="button primary">
                        {t('create')}
                      </button>
                    </form>
                  </Panel>
                </div>
              )}
              {page === 'settings' && workspace && (
                <div className="two-columns">
                  <Panel title={t('settings')}>
                    <form
                      key={workspace.id}
                      className="form"
                      onSubmit={(e) => {
                        const v = data(e);
                        void perform(() => api(`${prefix}/settings`, v, 'PATCH'));
                      }}
                    >
                      <Field label={t('organization')} name="name" defaultValue={workspace.name} />
                      <Field
                        label={t('timezone')}
                        name="timezone"
                        defaultValue={workspace.timezone}
                      />
                      <label className="field">
                        <span>{t('currency')}</span>
                        <select name="currency" defaultValue={workspace.currency}>
                          {['IQD', 'USD', 'EUR'].map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        <span>{t('defaultLanguage')}</span>
                        <select name="locale" defaultValue={workspace.locale}>
                          <option value="ar">العربية</option>
                          <option value="en">English</option>
                        </select>
                      </label>
                      <button className="button primary" disabled={busy}>
                        {t('save')}
                      </button>
                    </form>
                  </Panel>
                  <Panel title={t('newWorkspace')}>
                    <form
                      className="form"
                      onSubmit={(e) => {
                        const v = data(e);
                        void perform(async () => {
                          const result = await api<Workspace>('organizations', v);
                          await reload();
                          switchWorkspace(result.id);
                        });
                      }}
                    >
                      <Field label={t('organization')} name="name" />
                      <Field label={t('firstBranch')} name="branchName" />
                      <button className="button secondary" disabled={busy}>
                        {t('create')}
                      </button>
                    </form>
                  </Panel>
                </div>
              )}
              {page === 'modules' && (
                <>
                  <div className="module-banner">
                    <ShieldCheck />
                    <div>
                      <h2>{t('implemented')}</h2>
                      <p>
                        {t('branches')} · {t('team')} · {t('roles')} · {t('settings')}
                      </p>
                    </div>
                    <span className="badge">{t('active')}</span>
                  </div>
                  <div className="modules-grid">
                    {(
                      [
                        'patients',
                        'appointments',
                        'encounters',
                        'finance',
                        'lab',
                        'inventory',
                        'documents',
                        'notifications',
                        'portal',
                        'customization',
                      ] as const
                    ).map((key) => (
                      <article
                        className={clinicModules.has(key) ? 'panel' : 'panel planned'}
                        key={key}
                      >
                        <span className="badge muted">
                          {t(clinicModules.has(key) ? 'implemented' : 'comingSoon')}
                        </span>
                        <h3>{t(key)}</h3>
                        <p>
                          {t(
                            clinicModules.has(key)
                              ? 'clinicModuleDescription'
                              : 'plannedDescription',
                          )}
                        </p>
                      </article>
                    ))}
                  </div>
                </>
              )}
              {page === 'invitations' && (
                <Panel title={t('accept')} description={t('acceptDescription')}>
                  {acceptForm}
                </Panel>
              )}
              {page === 'audit' && (
                <Panel title={t('audit')} description={t('auditDescription')}>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>{t('action')}</th>
                          <th>{t('target')}</th>
                          <th>{t('date')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {events.map((e) => (
                          <tr key={e.id}>
                            <td>
                              {e.action in dictionary
                                ? t(e.action as TranslationKey)
                                : t('administrativeEvent')}
                            </td>
                            <td>
                              <code>{e.targetId.slice(0, 8)}</code>
                            </td>
                            <td>
                              {new Intl.DateTimeFormat(locale, {
                                dateStyle: 'short',
                                timeStyle: 'short',
                                timeZone: workspace?.timezone,
                              }).format(new Date(e.createdAt))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {events.length === 0 && <p>{t('empty')}</p>}
                </Panel>
              )}
              {page === 'platform' && (
                <Panel title={t('platform')} description={t('platformDescription')}>
                  <button className="button primary" onClick={() => go('clients')}>
                    {t('clients')}
                  </button>{' '}
                  <a className="button primary" href="/doctor-preview">
                    {t('doctorPreview')}
                  </a>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>{t('organization')}</th>
                          <th>{t('branches')}</th>
                          <th>{t('team')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {organizations.map((o) => (
                          <tr key={o.id}>
                            <td>{o.name}</td>
                            <td>{o._count.branches}</td>
                            <td>{o._count.memberships}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              )}
              {page === 'clients' && identity.user.platformAdmin && (
                <PlatformClients locale={locale} />
              )}
              {['audit', 'team', 'platform'].includes(page) && (
                <div className="pagination">
                  <button disabled={listPage === 1} onClick={() => setListPage((p) => p - 1)}>
                    {t('previous')}
                  </button>
                  <span>
                    {t('page')} {new Intl.NumberFormat(locale).format(listPage)}
                  </span>
                  <button
                    disabled={
                      (page === 'team' ? members : page === 'audit' ? events : organizations)
                        .length < 50
                    }
                    onClick={() => setListPage((p) => p + 1)}
                  >
                    {t('next')}
                  </button>
                </div>
              )}
              {!workspace && !['platform', 'clients'].includes(page) && (
                <Panel title={t('accept')} description={t('acceptDescription')}>
                  {acceptForm}
                  <button className="text-button" onClick={() => setNewWorkspace((v) => !v)}>
                    {t('newWorkspace')}
                  </button>
                  {newWorkspace && (
                    <form
                      className="form"
                      onSubmit={(e) => {
                        const v = data(e);
                        void perform(() => api('organizations', v));
                      }}
                    >
                      <Field label={t('organization')} name="name" />
                      <Field label={t('firstBranch')} name="branchName" />
                      <button disabled={busy} className="button primary">
                        {t('create')}
                      </button>
                    </form>
                  )}
                </Panel>
              )}
            </>
          )}
          <footer className="footer">
            <span dir="ltr">
              ClinicOS <span>·</span> 0.1
            </span>
            <span>
              <ShieldCheck size={14} />
              {t('scopeNote')}
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
