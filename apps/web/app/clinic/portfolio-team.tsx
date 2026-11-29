'use client';

import { useState } from 'react';
import type {
  ClinicDashboard,
  SiteDirectory,
} from '../../../../packages/contracts/src/clinic-sites';
import { Field, Panel, ErrorBox, useLoad, type Api } from './shared';
import { siteLabel, type Translate } from './portfolio-api';

type TeamRow = ClinicDashboard['team'][number];
const roleLabels: Record<string, string> = {
  Owner: 'مالك العيادة',
  Administrator: 'المسؤول',
  Doctor: 'الطبيب',
  Receptionist: 'السكرتير',
  Auditor: 'مدقق',
};

export function ClinicTeam({
  data,
  directory,
  t,
  api,
  busy,
  run,
}: {
  data: ClinicDashboard;
  directory: SiteDirectory;
  t: Translate;
  api: Api;
  busy: boolean;
  run: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [branch, setBranch] = useState('');
  const [role, setRole] = useState('');
  const [editing, setEditing] = useState('');
  const [versions, setVersions] = useState<Record<string, number>>({});
  const roles = [...new Set(data.team.map((row) => row.roleName))].sort();
  const roleLabel = (name: string) => t(roleLabels[name] || name, name);
  const rows = data.team.filter(
    (row) =>
      row.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()) &&
      (!branch || row.branchIds.includes(branch)) &&
      (!role || row.roleName === role),
  );
  const target = data.team.find((row) => row.id === editing);
  return (
    <Panel title={t('الموظفون وتعييناتهم', 'Staff and assignments')}>
      <div className="clinic-filters">
        <Field
          label={t('بحث باسم الموظف', 'Search by staff name')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="field">
          <span>{t('العيادة', 'Clinic')}</span>
          <select value={branch} onChange={(e) => setBranch(e.target.value)}>
            <option value="">{t('كل العيادات المسموحة', 'All permitted clinics')}</option>
            {data.sites.map((site) => (
              <option key={site.id} value={site.id}>
                {siteLabel(site)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t('الدور', 'Role')}</span>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">{t('كل الأدوار', 'All roles')}</option>
            {roles.map((name) => (
              <option key={name} value={name}>
                {roleLabel(name)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {[
                t('اسم الموظف', 'Staff member'),
                t('الدور', 'Role'),
                t('العيادات', 'Assigned clinics'),
                t('حالة الحساب', 'Account status'),
                t('الإجراء', 'Action'),
              ].map((label) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{roleLabel(row.roleName)}</td>
                <td>
                  {data.sites
                    .filter((site) => row.branchIds.includes(site.id))
                    .map((site) => (site.address ? site.name + ' — ' + site.address : site.name))
                    .join(t('، ', ', ')) || '—'}
                </td>
                <td>{row.active ? t('نشط', 'Active') : t('غير نشط', 'Inactive')}</td>
                <td>
                  {row.editable && (
                    <button className="text-button" onClick={() => setEditing(row.id)}>
                      {t('تعديل التعيين والدور', 'Edit assignments and role')}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <p className="clinic-empty">
          {t('لا يوجد موظفون يطابقون الفلاتر.', 'No staff match the filters.')}
        </p>
      )}
      {target?.editable && (
        <Assignments
          key={target.id}
          target={target}
          sites={data.sites.filter((site) => site.org === target.org)}
          t={t}
          busy={busy}
          api={api}
          roleLabel={roleLabel}
          close={() => setEditing('')}
          save={(roleId, branchIds) =>
            run(async () => {
              const org = directory.organizations.find((org) => org.id === target.org)!;
              const version = versions[org.id] ?? org.version;
              try {
                await api(
                  `clinic-sites/${org.id}/grants`,
                  {
                    version,
                    grants: [{ memberId: target.id, roleId, branchIds }],
                  },
                  'PATCH',
                );
                setVersions((all) => ({ ...all, [org.id]: version + 1 }));
                setEditing('');
              } catch (cause) {
                if ((cause as { status?: number }).status === 409) {
                  const current = await api<SiteDirectory>('clinic-sites');
                  const updated = current.organizations.find((o) => o.id === org.id);
                  if (updated) setVersions((all) => ({ ...all, [org.id]: updated.version }));
                  setEditing('');
                  return;
                }
                throw cause;
              }
            })
          }
        />
      )}
    </Panel>
  );
}

function Assignments({
  target,
  sites,
  t,
  api,
  roleLabel,
  busy,
  save,
  close,
}: {
  target: TeamRow;
  sites: ClinicDashboard['sites'];
  t: Translate;
  api: Api;
  busy: boolean;
  roleLabel: (name: string) => string;
  save: (roleId: string, branches: string[]) => Promise<void>;
  close: () => void;
}) {
  const [selected, setSelected] = useState(target.branchIds);
  const [roleId, setRoleId] = useState(target.roleId);
  const { value, error } = useLoad<{ id: string; name: string; systemKey: string | null }[]>(
    api,
    `organizations/${target.org}/roles`,
  );
  const roles = value?.filter((role) => role.systemKey !== 'owner') || [];
  return (
    <form
      className="form portfolio-assignment"
      onSubmit={(e) => {
        e.preventDefault();
        void save(roleId, selected);
      }}
    >
      <h3>{target.name}</h3>
      <ErrorBox message={error ? t('تعذّر تحميل الأدوار.', 'Could not load roles.') : undefined} />
      <label className="field">
        <span>{t('دور الموظف', 'Staff role')}</span>
        <select
          required
          disabled={busy || !value}
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
        >
          {roles.map((role) => (
            <option key={role.id} value={role.id}>
              {roleLabel(role.name)}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="portfolio-clinics">
        <legend>{t('العيادات المعيّن عليها', 'Assigned clinics')}</legend>
        {sites.map((site) => (
          <label key={site.id}>
            <input
              type="checkbox"
              checked={selected.includes(site.id)}
              disabled={busy}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, site.id]
                    : selected.filter((id) => id !== site.id),
                )
              }
            />{' '}
            {site.name}
          </label>
        ))}
      </fieldset>
      <small>
        {t(
          'يطبّق دور المؤسسة على العيادات المعيّن عليها الموظف.',
          'The organization role applies at each assigned clinic.',
        )}
      </small>
      <div className="clinic-actions">
        <button
          className="button primary"
          disabled={busy || !roles.some((role) => role.id === roleId)}
        >
          {t('حفظ التعيين', 'Save assignment')}
        </button>
        <button type="button" className="button secondary" disabled={busy} onClick={close}>
          {t('إلغاء', 'Cancel')}
        </button>
      </div>
    </form>
  );
}
