'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Tractor,
  BarChart3,
  CalendarDays,
  ClipboardPlus,
  Home,
  Menu,
  Monitor,
  PawPrint,
  Package,
  Settings,
  Syringe,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Identity } from '../../../../packages/contracts/src';
import type {
  VetClinic,
  VetClinicOption,
  VetClinicSettings,
} from '../../../../packages/contracts/src/vet';
import { vetText, type VetLanguage } from '../../../../packages/localization/src/vet';
import WorkspaceHeading from '../components/ui/workspace-heading';
import { managementPath } from '../components/systems/workspace-path';
import WorkspaceSidebar from '../components/ui/workspace-sidebar';
import { SystemIcon } from '../components/ui/system-icon';
import { VetClinicFields, vetApi, vetError } from './clinic-fields';
import VetReports, { VetOverviewMetrics } from './reports';
import { farmClinicTypes } from '../../../../packages/contracts/src/vet-farms';
import { VetExamBell } from './exams';
import '../clinic/clinic.css';
import '../systems/workspace.css';
import '../clinic/workbench.css';
import './records/records.css';
import './workspace.css';

// Keep infrequently used clinical, administrative and billing forms out of initial navigation.
const VetTeam = dynamic(() => import('./team'));
const VetRecords = dynamic(() => import('./records'));
const VetTemplateSettingsPanel = dynamic(() => import('./visit-template-settings'));
const VetQueue = dynamic(() => import('./queue'));
const VetWaitingRoom = dynamic(() => import('./queue').then((module) => module.VetWaitingRoom));
const VetWorkbench = dynamic(() => import('./workbench'));
const VetPrevention = dynamic(() => import('./prevention'));
const VetStock = dynamic(() => import('./stock'));
const VetSurgery = dynamic(() => import('./surgery'));
const VetFarms = dynamic(() => import('./farms'));
const VetFinance = dynamic(() => import('./finance'));

const navigation = [
  { id: 'overview', Icon: Home, permission: 'workspace.view' },
  { id: 'work', Icon: Monitor, permission: 'vet.animals.medical.write' },
  { id: 'animals', Icon: PawPrint, permission: 'vet.animals.read' },
  { id: 'queue', Icon: CalendarDays, permission: 'queue.manage' },
  { id: 'vaccines', Icon: Syringe, permission: 'vet.animals.medical.read' },
  { id: 'surgeries', Icon: ClipboardPlus, permission: 'vet.animals.medical.read' },
  { id: 'farms', Icon: Tractor, permission: 'vet.animals.medical.read' },
  { id: 'stock', Icon: Package, permission: 'finance.manage' },
  { id: 'accounts', Icon: Wallet, permission: 'finance.manage' },
  { id: 'reports', Icon: BarChart3, permission: 'vet.reports.view' },
  { id: 'settings', Icon: Settings, permission: 'settings.manage' },
] as const;

function clinicLink(site: VetClinicOption, view = 'overview') {
  return '/vet?' + new URLSearchParams({ org: site.organizationId, branch: site.branchId, view });
}

export default function VetWorkspace({
  user,
  clinic,
  selected,
  options,
  requestedView,
  navigationParams,
}: {
  user: Identity['user'];
  clinic: VetClinic;
  selected: VetClinicOption;
  options: VetClinicOption[];
  requestedView?: string;
  navigationParams: { day?: string; entry?: string; animalId?: string; ownerId?: string; visitId?: string };
}) {
  const router = useRouter();
  const [settingsOverride, setSettingsOverride] = useState<VetClinicSettings>();
  const settings =
    settingsOverride && settingsOverride.version >= clinic.settings.version
      ? settingsOverride
      : clinic.settings;
  const [languageOverride, setLanguageOverride] = useState<VetLanguage>();
  const language = languageOverride ?? settings.locale;
  const t = vetText[language];
  const [drawer, setDrawer] = useState(false);
  const can = (permission: string) => clinic.permissions.includes(permission);
  const canStaff = clinic.organizationWide && can('staff.manage');
  const base = `vet/${selected.organizationId}/branches/${selected.branchId}`;
  const hrefBase = '/vet?' + new URLSearchParams({ org: selected.organizationId, branch: selected.branchId });
  const canAdd = clinic.organizationWide && can('branches.manage');
  const farmsEnabled = settings.farmsEnabled ?? (farmClinicTypes as readonly string[]).includes(settings.clinicType);
  const sections = navigation.filter((item) => can(item.permission) && (item.id !== 'farms' || farmsEnabled));
  const view =
    requestedView === 'team' && canStaff
      ? 'team'
      : sections.find((item) => item.id === requestedView)?.id || 'overview';
  const localBranches = options.filter(
    (branch) => branch.organizationId === selected.organizationId,
  );

  useEffect(() => {
    const html = document.documentElement;
    const previous = { lang: html.lang, dir: html.dir };
    html.dir = language === 'en' ? 'ltr' : 'rtl';
    html.lang = language;
    return () => {
      html.dir = previous.dir;
      html.lang = previous.lang;
    };
  }, [language]);

  useEffect(() => {
    const html = document.documentElement;
    html.dataset.vetDefaultTheme = settings.theme;
    html.dataset.vetTimezone = settings.timezone;
    window.dispatchEvent(new Event('clinicos-theme-change'));
    return () => {
      delete html.dataset.vetDefaultTheme;
      delete html.dataset.vetTheme;
      delete html.dataset.vetTimezone;
      window.dispatchEvent(new Event('clinicos-theme-change'));
    };
  }, [settings.theme, settings.timezone]);

  if (requestedView === 'waiting' && can('queue.manage'))
    return <VetWaitingRoom base={base} clinicName={settings.name} locale={language} />;

  return (
    <div
      className="special-shell unified-workspace vet-workspace"
      lang={language}
      dir={language === 'en' ? 'ltr' : 'rtl'}
    >
      {drawer && (
        <button
          className="workspace-drawer-scrim"
          aria-label={t.close}
          onClick={() => setDrawer(false)}
        />
      )}
      <WorkspaceSidebar
        className={`special-sidebar ${drawer ? 'open' : ''}`}
        label={t.label}
        identity={settings.name}
        account={{ name: user.name, language, onLanguageChange: setLanguageOverride }}
        onClose={() => setDrawer(false)}
        brand={
          <Link
            href={clinicLink(selected)}
            className="workspace-sidebar-brand"
            onClick={() => setDrawer(false)}
          >
            <SystemIcon />
            <span className="workspace-sidebar-label">VetOS</span>
          </Link>
        }
        close={
          drawer && (
            <button
              className="icon-button workspace-drawer-close"
              aria-label={t.close}
              onClick={() => setDrawer(false)}
            >
              <X />
            </button>
          )
        }
      >
        {sections.map(({ id, Icon }) => (
          <Link
            key={id}
            aria-current={view === id ? 'page' : undefined}
            href={clinicLink(selected, id)}
            title={t[id]}
            onClick={() => setDrawer(false)}
          >
            <Icon size={21} aria-hidden="true" />
            <span className="workspace-sidebar-label">{t[id]}</span>
          </Link>
        ))}
        <Link href="/" title={t.chooseSystem}>
          <ArrowRight size={21} aria-hidden="true" />
          <span className="workspace-sidebar-label">{t.chooseSystem}</span>
        </Link>
      </WorkspaceSidebar>
      <WorkspaceHeading>
        <button
          className="workspace-drawer-toggle icon-button"
          aria-label={t.menu}
          aria-expanded={drawer}
          onClick={() => setDrawer(!drawer)}
        >
          <Menu />
        </button>
        <SystemIcon />
        <div>
          <strong>{settings.name}</strong>
          <small>{settings.city}</small>
        </div>
        {can('vet.animals.medical.write') && <VetExamBell base={base} locale={language} />}
      </WorkspaceHeading>
      <main className="special-main workspace-content">
        <header className="special-header workspace-section-heading">
          <h1>{t[view]}</h1>
          {options.length > 1 && (
            <label className="special-branch">
              {t.selectClinic}
              <select
                value={selected.branchId}
                onChange={(event) => {
                  const branch = options.find((site) => site.branchId === event.target.value);
                  if (branch) router.push(clinicLink(branch));
                }}
              >
                {options.map((branch) => (
                  <option value={branch.branchId} key={branch.branchId}>
                    {branch.organizationId === selected.organizationId
                      ? branch.branchId === selected.branchId
                        ? settings.name
                        : branch.branchName
                      : branch.organizationName + ' — ' + branch.branchName}
                  </option>
                ))}
              </select>
            </label>
          )}
        </header>
        {view === 'overview' && (
          <>
            <div className="special-stats vet-stats">
              <section className="ui-card">
                <span>{t.clinic}</span>
                <strong>{settings.name}</strong>
                <small>{t.types[settings.clinicType]}</small>
              </section>
              <section className="ui-card">
                <span>{t.subscription}</span>
                <strong>{t.states[clinic.subscription]}</strong>
              </section>
              <section className="ui-card">
                <span>{t.members}</span>
                <strong>
                  {new Intl.NumberFormat(language === 'ar' ? 'ar-IQ' : 'en').format(clinic.members)}
                </strong>
              </section>
            </div>
            <section className="ui-card">
              <h2>{t.branches}</h2>
              <ul className="vet-list">
                {localBranches.map((branch) => (
                  <li key={branch.branchId}>
                    {branch.branchId === selected.branchId ? (
                      <strong>{settings.name}</strong>
                    ) : (
                      <Link href={clinicLink(branch)}>{branch.branchName}</Link>
                    )}
                  </li>
                ))}
              </ul>
              <div className="actions">
                {can('settings.manage') && (
                  <Link className="ui-button secondary" href={clinicLink(selected, 'settings')}>
                    {t.settings}
                  </Link>
                )}
                {canStaff && (
                  <Link className="ui-button secondary" href={clinicLink(selected, 'team')}>
                    {t.manageTeam}
                  </Link>
                )}
              </div>
            </section>
            <VetOverviewMetrics base={base} locale={language} canQueue={can('queue.manage')} canFinance={can('finance.manage')} />
          </>
        )}
        {view === 'settings' && (
          <>
            <SettingsPanel
              endpoint={`vet/${selected.organizationId}/branches/${selected.branchId}/settings`}
              settings={settings}
              language={language}
              onSave={(next) => {
                setSettingsOverride(next);
                setLanguageOverride(undefined);
                router.refresh();
              }}
              teamLink={canStaff ? clinicLink(selected, 'team') : undefined}
            />
            {canStaff && (
              <Link className="ui-button secondary" href={managementPath(selected.organizationId)}>
                {language === 'ar' ? 'إدارة المؤسسة' : 'Organization management'}
              </Link>
            )}
            {canAdd && <BranchPanel organization={selected.organizationId} language={language} />}
            <VetTemplateSettingsPanel
              key={selected.branchId}
              endpoint={`vet/${selected.organizationId}/branches/${selected.branchId}/visit-templates`}
              language={language}
            />
          </>
        )}
        {view === 'team' && (
          <VetTeam
            organization={selected.organizationId}
            branches={localBranches}
            language={language}
            username={user.username}
            permissions={clinic.permissions}
          />
        )}
        {view === 'animals' && (
          <VetRecords
            key={navigationParams.animalId || navigationParams.ownerId || 'directory'}
            base={base + '/records'}
            initial={navigationParams.animalId && can('vet.animals.read')
              ? { kind: 'animal', id: navigationParams.animalId }
              : navigationParams.ownerId && can('vet.owners.read')
                ? { kind: 'owner', id: navigationParams.ownerId }
                : undefined}
            financeHref={can('finance.manage') ? clinicLink(selected, 'accounts') : undefined}
            appointmentsHref={can('queue.manage') ? clinicLink(selected, 'queue') : undefined}
            preventionHref={can('vet.animals.medical.read') ? clinicLink(selected, 'vaccines') : undefined}
            surgeryHref={can('vet.animals.medical.read') ? clinicLink(selected, 'surgeries') : undefined}
            farmsHref={can('vet.animals.medical.read') && farmsEnabled ? clinicLink(selected, 'farms') : undefined}
            locale={language}
            permissions={clinic.permissions}
          />
        )}
        {view === 'queue' && (
          <VetQueue
            key={JSON.stringify(navigationParams)}
            base={base}
            hrefBase={hrefBase}
            initial={navigationParams}
            mode={settings.bookingMode ?? 'both'}
            permissions={clinic.permissions}
            clinicName={settings.name}
            logo={settings.logo}
            locale={language}
          />
        )}
        {view === 'work' && (
          <VetWorkbench base={base} hrefBase={hrefBase} locale={language} permissions={clinic.permissions} actorId={user.id} />
        )}
        {view === 'stock' && <VetStock base={base} locale={language} />}
        {view === 'accounts' && <VetFinance initialInvoice={navigationParams.entry} base={base} locale={language} canDiscount={can('settings.manage')}
          initialOwner={navigationParams.ownerId} initialAnimal={navigationParams.animalId} />}
        {view === 'reports' && <VetReports base={base} locale={language} />}
        {view === 'farms' && <VetFarms base={base} locale={language} animalId={navigationParams.animalId}
          canWrite={can('vet.animals.medical.write')}/>}
        {view === 'surgeries' && <VetSurgery base={base} locale={language} animalId={navigationParams.animalId}
          visitId={navigationParams.visitId} canWrite={can('vet.animals.medical.write')} canManage={can('settings.manage')} />}
        {view === 'vaccines' && (
          <VetPrevention base={base} locale={language} animalId={navigationParams.animalId}
            visitId={navigationParams.visitId} canWrite={can('vet.animals.medical.write')}
            canManage={can('settings.manage')} timezone={settings.timezone} />
        )}
        {view !== 'animals' && view !== 'queue' && view !== 'work' && view !== 'vaccines' && view !== 'reports' && view !== 'accounts' && view in t.empty && (
          <section className="ui-card">
            <p>{t.empty[view as keyof typeof t.empty]}</p>
          </section>
        )}
      </main>
    </div>
  );
}

function SettingsPanel({
  endpoint,
  settings,
  language,
  onSave,
  teamLink,
}: {
  endpoint: string;
  settings: VetClinicSettings;
  language: VetLanguage;
  onSave: (response: VetClinicSettings) => void;
  teamLink?: string;
}) {
  const t = vetText[language];
  const [failure, setFailure] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [logo, setLogo] = useState(settings.logo ?? '');
  const [reading, setReading] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setSaving(true);
    setFailure(null);
    setSaved(false);
    try {
      const updated = await vetApi<VetClinicSettings>(endpoint, 'PATCH', {
        ...data,
        version: settings.version,
        logo,
        farmsEnabled:
          data.farmsEnabled === 'enabled' ? true : data.farmsEnabled === 'disabled' ? false : null,
      });
      onSave(updated);
      setSaved(true);
    } catch (error) {
      setFailure(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="ui-card">
      <h2>{t.card}</h2>
      <form className="ui-form" onSubmit={(event) => void save(event)}>
        <VetClinicFields key={settings.version} locale={language} settings={settings} />
        <label>
          {language === 'ar'
            ? 'شعار العيادة (PNG أو JPEG حتى 13 كيلوبايت)'
            : 'Clinic logo (PNG or JPEG, up to 13 KB)'}
          <input
            type="file"
            disabled={reading || saving}
            accept="image/png,image/jpeg"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (!file) return;
              e.currentTarget.setCustomValidity('');
              if (file.size > 13000 || !['image/jpeg', 'image/png'].includes(file.type)) {
                e.currentTarget.setCustomValidity(
                  language === 'ar' ? 'تحقق من صيغة الصورة وحجمها' : 'Check image format and size',
                );
                e.currentTarget.reportValidity();
                return;
              }
              const reader = new FileReader();
              setReading(true);
              reader.onload = () => setLogo(String(reader.result));
              reader.onerror = () => setFailure(reader.error);
              reader.onloadend = () => setReading(false);
              reader.readAsDataURL(file);
            }}
          />
        </label>
        {logo && (
          <div className="actions">
            <img src={logo} alt="" width={80} />
            <button
              type="button"
              className="ui-button secondary"
              disabled={reading || saving}
              onClick={() => setLogo('')}
            >
              {language === 'ar' ? 'إزالة الشعار' : 'Remove logo'}
            </button>
          </div>
        )}
        <div className="actions">
          <button className="ui-button" disabled={saving || reading}>
            {t.save}
          </button>
          {teamLink && (
            <Link className="ui-button secondary" href={teamLink}>
              {t.manageTeam}
            </Link>
          )}
        </div>
        {saved && (
          <p className="notice success" role="status">
            {t.saved}
          </p>
        )}
        {failure !== null && (
          <p className="notice error" role="alert">
            {vetError(failure, language)}
          </p>
        )}
      </form>
    </section>
  );
}

function BranchPanel({ organization, language }: { organization: string; language: VetLanguage }) {
  const router = useRouter();
  const t = vetText[language];
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setFailure(null);
    setAdded(false);
    try {
      await vetApi(
        'vet/' + organization + '/branches',
        'POST',
        Object.fromEntries(new FormData(form)),
      );
      form.reset();
      setAdded(true);
      router.refresh();
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ui-card">
      <details>
        <summary>{t.addBranch}</summary>
        <form className="ui-form" onSubmit={(event) => void create(event)}>
          <VetClinicFields locale={language} />
          <div className="actions">
            <button className="ui-button" disabled={busy}>
              {t.addBranch}
            </button>
          </div>
          {added && (
            <p className="notice success" role="status">
              {t.added}
            </p>
          )}
          {failure !== null && (
            <p className="notice error" role="alert">
              {vetError(failure, language)}
            </p>
          )}
        </form>
      </details>
    </section>
  );
}
