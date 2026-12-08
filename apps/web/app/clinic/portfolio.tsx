'use client';

import { useEffect, useState } from 'react';
import {
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  Users,
  Wallet,
  Menu,
  X,
  CircleUser,
  ChevronDown,
} from 'lucide-react';
import { SystemIcon } from '../components/ui/system-icon';
import WorkspaceSidebar from '../components/ui/workspace-sidebar';
import WorkspaceHeading from '../components/ui/workspace-heading';
import PasswordChange from '../components/ui/password-change';
import type { Identity } from '../../../../packages/contracts/src';
import type { ClinicSection, SiteDirectory } from '../../../../packages/contracts/src/clinic-sites';
import { ErrorBox } from './shared';
import PortfolioSection from './portfolio-section';
import { NotificationBell } from './notifications';
import { clinicApi, clinicLink, siteLabel, type Translate } from './portfolio-api';
import './clinic.css';
import './portfolio.css';

const menu = [
  { id: 'sites', ar: 'اختيار العيادة', en: 'Choose a clinic', icon: Building2 },
  { id: 'schedule', ar: 'المواعيد والتسلسل', en: 'Appointments and queue', icon: CalendarDays },
  { id: 'accounts', ar: 'الحسابات', en: 'Accounts', icon: Wallet },
  { id: 'reports', ar: 'التقارير', en: 'Reports', icon: ChartNoAxesCombined },
  { id: 'team', ar: 'الفريق والصلاحيات', en: 'Team and permissions', icon: Users },
] as const;

export default function ClinicPortfolio({
  directory,
  user,
}: {
  directory: SiteDirectory;
  user: Identity['user'];
}) {
  const [language, setLanguage] = useState<'ar' | 'en'>('ar');
  const [ready, setReady] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [section, setSection] = useState<ClinicSection | 'security'>('sites');
  const [last, setLast] = useState('');
  const [logoutError, setLogoutError] = useState(false);
  useEffect(() => {
    setLanguage(localStorage.getItem('clinicos_language') === 'en' ? 'en' : 'ar');
    setLast(localStorage.getItem('clinicos:last-site:' + user.id) || '');
    setReady(true);
  }, [user.id]);
  useEffect(() => {
    if (ready) {
      document.documentElement.lang = language;
      document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
      localStorage.setItem('clinicos_language', language);
    }
  }, [language, ready]);
  const t: Translate = (ar, en) => (language === 'ar' ? ar : en);
  const titles = menu.find((item) => item.id === section);
  const notificationSites = directory.organizations.flatMap((org) =>
    org.permissions?.some((p) => ['clinical.manage', 'queue.manage', 'finance.manage'].includes(p))
      ? org.sites.map((site) => ({ ...site, org: org.id, organizationName: org.name }))
      : [],
  );
  return (
    <div
      inert={!ready}
      className="clinic-shell clinic-portfolio unified-workspace"
      dir={language === 'ar' ? 'rtl' : 'ltr'}
    >
      {mobile && (
        <button
          className="workspace-drawer-scrim"
          aria-label={t('إغلاق القائمة', 'Close menu')}
          onClick={() => setMobile(false)}
        />
      )}
      <WorkspaceSidebar
        onClose={() => setMobile(false)}
        className={`clinic-sidebar ${mobile ? 'is-open' : ''}`}
        identity={t('إدارة العيادات', 'Clinic management')}
        label={t('العيادات', 'Clinics')}
        brand={
          <a className="clinic-brand workspace-sidebar-brand" href="/">
            <SystemIcon system="ClinicOS" />
            ClinicOS
          </a>
        }
        close={
          mobile && (
            <button
              className="icon-button workspace-drawer-close"
              aria-label={t('إغلاق التنقل', 'Close navigation')}
              onClick={() => setMobile(false)}
            >
              <X />
            </button>
          )
        }
      >
        {menu.map(({ id, ar, en, icon: Icon }) => (
          <button
            key={id}
            className={section === id ? 'active' : ''}
            aria-current={section === id ? 'page' : undefined}
            onClick={() => {
              setSection(id);
              setMobile(false);
              window.scrollTo(0, 0);
            }}
          >
            <Icon size={19} />
            {t(ar, en)}
          </button>
        ))}
        <details className="portfolio-menu portfolio-account">
          <summary title={user.name}>
            <CircleUser size={18} />
            <bdi>{user.name}</bdi>
            <ChevronDown size={16} />
          </summary>
          <div className="clinic-card">
            <button
              className="text-button"
              onClick={(event) => {
                event.currentTarget.closest('details')?.removeAttribute('open');
                setSection('security');
                setMobile(false);
                window.scrollTo(0, 0);
              }}
            >
              {t('إعدادات الحساب', 'Account settings')}
            </button>
            <button
              className="text-button"
              onClick={(event) => {
                event.currentTarget.closest('details')?.removeAttribute('open');
                setLanguage(language === 'ar' ? 'en' : 'ar');
                setMobile(false);
              }}
            >
              {t('English', 'العربية')}
            </button>
            <button
              className="text-button"
              onClick={async () => {
                try {
                  await clinicApi('auth/logout', {});
                  location.assign('/login');
                } catch {
                  setLogoutError(true);
                }
              }}
            >
              {t('تسجيل الخروج', 'Sign out')}
            </button>
          </div>
        </details>
      </WorkspaceSidebar>
      <div className="clinic-main">
        <WorkspaceHeading>
          <button
            className="icon-button clinic-menu workspace-drawer-toggle"
            aria-label={t('فتح القائمة', 'Open menu')}
            aria-expanded={mobile}
            onClick={() => setMobile((value) => !value)}
          >
            {mobile ? <X /> : <Menu />}
          </button>
        </WorkspaceHeading>
        {notificationSites.length > 0 && (
          <WorkspaceHeading bell>
            <details
              className="portfolio-menu portfolio-notifications"
              dir={language === 'ar' ? 'rtl' : 'ltr'}
            >
              <NotificationBell label={t('الإشعارات', 'Notifications')} />
              <div className="clinic-card">
                {notificationSites.map((site) => (
                  <a
                    className="text-button"
                    key={site.id}
                    href={clinicLink(site, { view: 'notifications' })}
                  >
                    {siteLabel(site)}
                  </a>
                ))}
              </div>
            </details>
          </WorkspaceHeading>
        )}
        <main className="clinic-content workspace-content">
          <div className="clinic-title clinic-title-compact workspace-section-heading">
            <div>
              <h1>{titles ? t(titles.ar, titles.en) : t('إعدادات الحساب', 'Account settings')}</h1>
            </div>
          </div>
          <ErrorBox
            message={logoutError ? t('تعذّر تسجيل الخروج.', 'Sign-out failed.') : undefined}
          />
          {section === 'security' ? (
            <PasswordChange locale={language} />
          ) : (
            <PortfolioSection
              key={section}
              section={section}
              directory={directory}
              last={last}
              t={t}
              language={language}
            />
          )}
        </main>
      </div>
    </div>
  );
}
