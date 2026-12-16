'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { Workspace } from '../../../../../../packages/contracts/src';
import { api } from '../shared';

type Role = { id: string; name: string; systemKey: string | null; permissions: string[] };
type Member = {
  id: string;
  active: boolean;
  organizationWide: boolean;
  role: Pick<Role, 'name' | 'systemKey'>;
  user: { name: string; username: string };
  branches: { branchId: string }[];
};

const roleLabel = (role: Member['role']) =>
  role.systemKey === 'owner'
    ? 'مالك الصيدلية'
    : role.systemKey === 'admin'
      ? 'مدير الصيدلية'
      : role.name;

export default function PharmacyTeam({
  workspace,
  branch,
  username,
}: {
  workspace: Workspace;
  branch: string;
  username: string;
}) {
  const base = '/api/organizations/' + workspace.id;
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [roles, setRoles] = useState<Role[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inviteCode, setInviteCode] = useState('');

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    void Promise.all([api(base + '/roles'), api(base + '/members?page=' + page)])
      .then(([nextRoles, nextMembers]: [Role[], Member[]]) => {
        if (!current) return;
        setRoles(nextRoles);
        setMembers(nextMembers);
      })
      .catch((failure: Error) => {
        if (current) setError(failure.message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [base, page, revision]);

  const assignable = roles.filter(
    (role) =>
      role.systemKey !== 'owner' &&
      role.permissions.some((p) =>
        ['pharmacy.sell', 'pharmacy.manage', 'finance.manage', 'staff.manage'].includes(p),
      ) &&
      role.permissions.every((p) => workspace.permissions.includes(p)),
  );

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const branch = String(form.get('branch') || '');
    setBusy(true);
    setError('');
    setInviteCode('');
    try {
      const result = await api(base + '/invitations', {
        username: form.get('username'),
        roleId: form.get('roleId'),
        organizationWide: !branch,
        branchIds: branch ? [branch] : [],
      });
      setInviteCode(result.token);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(member: Member) {
    if (member.active && !window.confirm('هل تريد إيقاف وصول هذا العضو إلى الصيدلية؟')) return;
    setBusy(true);
    setError('');
    try {
      await api(base + '/members/' + member.id, { active: !member.active }, 'PATCH');
      setRevision((previous) => previous + 1);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ui-card control-stack">
      <h2>فريق الصيدلية</h2>
      {error && (
        <p role="alert" className="ui-error">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">جارٍ تحميل الفريق…</p>
      ) : (
        <div className="special-table-wrap">
          <table className="ui-table" aria-label="أعضاء فريق الصيدلية">
            <thead>
              <tr>
                <th>العضو</th>
                <th>الدور</th>
                <th>المواقع</th>
                <th>الحالة</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id}>
                  <td>
                    <bdi>{member.user.name}</bdi>
                    <small>
                      <bdi>{member.user.username}</bdi>
                    </small>
                  </td>
                  <td>{roleLabel(member.role)}</td>
                  <td>
                    {member.organizationWide
                      ? 'كل المواقع'
                      : workspace.branches
                          .filter((branch) =>
                            member.branches.some(({ branchId }) => branchId === branch.id),
                          )
                          .map((branch) => branch.name)
                          .join('، ') || '—'}
                  </td>
                  <td>{member.active ? 'نشط' : 'موقوف'}</td>
                  <td>
                    {member.role.systemKey !== 'owner' && member.user.username !== username && (
                      <button
                        type="button"
                        className="ui-button secondary"
                        disabled={busy}
                        onClick={() => void toggle(member)}
                      >
                        {member.active ? 'إيقاف الوصول' : 'استعادة الوصول'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(page > 1 || members.length === 50) && (
        <div className="actions">
          <button
            type="button"
            className="ui-button secondary"
            disabled={loading || busy || page === 1}
            onClick={() => setPage(page - 1)}
          >
            السابق
          </button>
          <button
            type="button"
            className="ui-button secondary"
            disabled={loading || busy || members.length < 50}
            onClick={() => setPage(page + 1)}
          >
            التالي
          </button>
        </div>
      )}
      {assignable.length > 0 && (
        <form className="ui-form" onSubmit={(event) => void invite(event)}>
          <h3>دعوة عضو للفريق</h3>
          <label>
            اسم المستخدم المدعو
            <input name="username" dir="ltr" autoComplete="off" required />
          </label>
          <label>
            دور العضو
            <select name="roleId" required>
              {assignable.map((role) => (
                <option key={role.id} value={role.id}>
                  {roleLabel(role)}
                </option>
              ))}
            </select>
          </label>
          <label>
            نطاق الوصول
            <select name="branch" defaultValue={branch}>
              {workspace.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
              <option value="">كل المواقع</option>
            </select>
          </label>
          <button type="submit" className="ui-button" disabled={busy || loading}>
            إنشاء دعوة
          </button>
          {inviteCode && (
            <div className="control-stack" role="status">
              <label>
                رمز الدعوة
                <input dir="ltr" readOnly value={inviteCode} />
              </label>
              <a href="/login/pharmaos?invite=1">فتح صفحة الدخول بدعوة</a>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
