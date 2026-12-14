'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  vetRoleLabels,
  vetText,
  type VetLanguage,
} from '../../../../packages/localization/src/vet';
import type { VetClinicOption } from '../../../../packages/contracts/src/vet';
import { vetApi, vetError } from './clinic-fields';

type Role = { id: string; name: string; systemKey: string | null; permissions: string[] };
type Member = {
  id: string;
  active: boolean;
  organizationWide: boolean;
  role: Pick<Role, 'name' | 'systemKey'>;
  user: { name: string; username: string };
  branches: { branchId: string }[];
};

export default function VetTeam({
  organization,
  branches,
  language,
  username,
  permissions,
}: {
  organization: string;
  branches: VetClinicOption[];
  language: VetLanguage;
  username: string;
  permissions: string[];
}) {
  const t = vetText[language];
  const base = 'organizations/' + organization;
  const [roles, setRoles] = useState<Role[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [failure, fail] = useState<unknown>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let current = true;
    setLoading(true);
    void Promise.all([
      vetApi<Role[]>(base + '/roles'),
      vetApi<Member[]>(base + '/members?page=' + page),
    ])
      .then(([nextRoles, nextMembers]) => {
        if (!current) return;
        setRoles(nextRoles);
        setMembers(nextMembers);
      })
      .catch((error) => current && fail(error))
      .finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [base, page, reload]);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const branch = String(data.get('branch') || '');
    setBusy(true);
    setToken('');
    fail(null);
    try {
      const result = await vetApi<{ token: string }>(base + '/invitations', 'POST', {
        username: data.get('username'),
        roleId: data.get('roleId'),
        organizationWide: !branch,
        branchIds: branch ? [branch] : [],
      });
      setToken(result.token);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  async function update(member: Member) {
    setBusy(true);
    fail(null);
    try {
      await vetApi(base + '/members/' + member.id, 'PATCH', { active: !member.active });
      setReload((revision) => revision + 1);
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  const roleLabels: Record<string, string> = vetRoleLabels[language];
  const assignableRoles = roles.filter(
    (role) =>
      role.systemKey !== 'owner' &&
      role.permissions.includes('vet.access') &&
      role.permissions.every((value) => permissions.includes(value)),
  );

  return (
    <>
      {failure !== null && (
        <p className="notice error" role="alert">
          {vetError(failure, language)}
        </p>
      )}
      <section className="ui-card">
        <h2>{t.team}</h2>
        <ul className="vet-list" aria-busy={loading}>
          {members.map((member) => (
            <li key={member.id}>
              <div>
                <bdi>{member.user.name}</bdi>
                <small>
                  {roleLabels[member.role.name] || member.role.name} ·{' '}
                  {member.active ? t.active : t.inactive}
                </small>
                <small>
                  {member.organizationWide
                    ? t.allBranches
                    : member.branches
                        .map(
                          ({ branchId }) =>
                            branches.find((branch) => branch.branchId === branchId)?.branchName,
                        )
                        .filter(Boolean)
                        .join(' · ')}
                </small>
              </div>
              {member.role.systemKey !== 'owner' && member.user.username !== username && (
                <button
                  className="ui-button secondary"
                  disabled={busy || loading}
                  onClick={() => void update(member)}
                >
                  {member.active ? t.stop : t.restore}
                </button>
              )}
            </li>
          ))}
        </ul>
        {(page > 1 || members.length === 50) && (
          <div className="actions">
            <button
              className="ui-button secondary"
              disabled={loading || page === 1}
              onClick={() => setPage(page - 1)}
            >
              {t.previous}
            </button>
            <button
              className="ui-button secondary"
              disabled={loading || members.length < 50}
              onClick={() => setPage(page + 1)}
            >
              {t.next}
            </button>
          </div>
        )}
      </section>
      {assignableRoles.length > 0 && (
        <section className="ui-card">
          <h2>{t.invite}</h2>
          <form className="ui-form" onSubmit={(event) => void invite(event)}>
            <div className="vet-fields">
              <label className="field">
                <span>{t.username}</span>
                <input name="username" autoComplete="off" dir="ltr" required />
              </label>
              <label className="field">
                <span>{t.role}</span>
                <select name="roleId" required>
                  {assignableRoles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {roleLabels[role.name] || role.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t.scope}</span>
                <select name="branch">
                  <option value="">{t.allBranches}</option>
                  {branches.map((branch) => (
                    <option value={branch.branchId} key={branch.branchId}>
                      {branch.branchName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="actions">
              <button className="ui-button" disabled={busy}>
                {t.invite}
              </button>
            </div>
          </form>
          {token && (
            <div className="ui-form" role="status">
              <label className="field">
                <span>{t.invitationCode}</span>
                <input dir="ltr" readOnly value={token} />
              </label>
              <a href="/login/vetos?invite=1">{t.inviteLogin}</a>
            </div>
          )}
        </section>
      )}
    </>
  );
}
