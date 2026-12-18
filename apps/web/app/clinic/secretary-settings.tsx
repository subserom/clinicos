'use client';
import { useEffect, useState } from 'react';
import { UserPlus, Copy } from 'lucide-react';
import { usernameSchema } from '../../../../packages/contracts/src';
import { api } from '../systems/components/shared';
import { ErrorBox, Field } from './shared';

type Branch = { id: string; name: string; clinicActive?: boolean };
type Role = { id: string; systemKey: string | null; permissions: string[] };
type Issued = { token: string; username: string; clinics: string[] };
export default function SecretarySettings({
  organizationId,
  branchId,
}: {
  organizationId: string;
  branchId: string;
}) {
  const root = '/api/organizations/' + organizationId;
  const [branches, setBranches] = useState<Branch[]>([]),
    [roleId, setRoleId] = useState(''),
    [selected, setSelected] = useState<string[]>([branchId]),
    [username, setUsername] = useState(''),
    [issued, setIssued] = useState<Issued | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setIssued(null);
    setRoleId('');
    setSelected([branchId]);
    Promise.all([api(root + '/roles'), api(root + '/branches')])
      .then(([roles, sites]: [Role[], Branch[]]) => {
        if (!alive) return;
        const receptionist = roles.find((r) => r.systemKey === 'receptionist');
        if (
          !receptionist ||
          receptionist.permissions.some(
            (p) =>
              p.startsWith('clinical.') ||
              p.startsWith('forms.') ||
              p.startsWith('prescriptions.') ||
              p === 'orders.manage',
          )
        )
          throw Error('دور الاستقبال غير متاح بصلاحياته المحدودة. راجع مسؤول العيادة.');
        setRoleId(receptionist.id);
        setBranches(sites.filter((b) => b.clinicActive !== false));
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [root, branchId, retry]);
  return (
    <section className="clinic-card" aria-label="إضافة سكرتير">
      <div className="card-heading">
        <h2>
          <UserPlus size={22} aria-hidden="true" /> إضافة سكرتير
        </h2>
      </div>
      <p>
        أنشئ دعوة باسم مستخدم السكرتير وحدد العيادات المسموحة له. الدور ثابت: سكرتير / موظف استقبال،
        لإدارة تسجيل المرضى والحجوزات والتسلسل، بدون الاطلاع على التشخيص أو الوصفات أو نتائج الفحوص.
      </p>
      <ErrorBox message={error} />
      {loading && <p role="status">جارٍ تحميل العيادات وصلاحيات الاستقبال…</p>}
      {!loading && (!roleId || !branches.length) && (
        <div>
          <p>إضافة السكرتير غير متاحة حتى تحميل دور الاستقبال وعيادة نشطة.</p>
          <button
            type="button"
            className="button secondary"
            disabled={busy}
            onClick={() => setRetry((v) => v + 1)}
          >
            إعادة تحميل إعدادات السكرتير
          </button>
        </div>
      )}
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          const parsed = usernameSchema.safeParse(username);
          if (!parsed.success) {
            setError(
              'اكتب اسم مستخدم من ٣ إلى ٦٤ حرفاً إنجليزياً أو رقماً؛ ويمكن استعمال النقطة والشرطة والشرطة السفلية.',
            );
            return;
          }
          setBusy(true);
          setError('');
          setMessage('');
          try {
            const result = await api(root + '/invitations', {
              username: parsed.data,
              roleId,
              organizationWide: false,
              branchIds: selected,
            });
            setIssued({
              token: result.token,
              username: parsed.data,
              clinics: branches.filter((b) => selected.includes(b.id)).map((b) => b.name),
            });
            setMessage('تم إنشاء دعوة السكرتير. الحساب يتفعّل بعد قبولها.');
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset className="control-stack" disabled={loading || busy || !roleId || !branches.length}>
          <Field
            label="اسم مستخدم السكرتير"
            name="secretaryUsername"
            value={username}
            required
            minLength={3}
            maxLength={64}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            onChange={(e) => setUsername(e.target.value)}
          />
          <p>السكرتير يختار كلمة مروره عند قبول الدعوة؛ تبقى سياسة الرمز السري ٤–١٢.</p>
          <fieldset>
            <legend>العيادات المسموحة للسكرتير</legend>
            {branches.map((branch) => (
              <label className="checkbox" key={branch.id}>
                <span>
                  <input
                    type="checkbox"
                    checked={selected.includes(branch.id)}
                    onChange={(e) =>
                      setSelected((previous) =>
                        e.target.checked
                          ? [...previous, branch.id]
                          : previous.filter((id) => id !== branch.id),
                      )
                    }
                  />{' '}
                  {branch.name}
                </span>
              </label>
            ))}
          </fieldset>
          {!selected.length && <p role="status">اختر عيادة واحدة على الأقل.</p>}
          <button className="button primary" disabled={!selected.length || !username.trim()}>
            {busy ? 'جارٍ إنشاء الدعوة…' : 'إنشاء دعوة سكرتير'}
          </button>
        </fieldset>
      </form>
      {message && <p role="status">{message}</p>}
      {issued && (
        <section className="clinic-correction control-stack" aria-label="دعوة السكرتير المنشأة">
          <h3>
            دعوة السكرتير: <span dir="ltr">{issued.username}</span>
          </h3>
          <p>العيادات: {issued.clinics.join('، ')}. تنتهي الدعوة خلال ٧ أيام وتُستخدم مرة واحدة.</p>
          <Field
            label="رمز دعوة السكرتير"
            value={issued.token}
            readOnly
            dir="ltr"
            autoComplete="off"
          />
          <button
            type="button"
            className="button secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(issued.token);
                setMessage('تم نسخ رمز الدعوة.');
              } catch {
                setError('تعذّر النسخ التلقائي؛ حدد الرمز وانسخه يدوياً.');
              }
            }}
          >
            <Copy size={16} aria-hidden="true" /> نسخ رمز الدعوة
          </button>
          <ol>
            <li>شارك اسم المستخدم والرمز بشكل خاص مع السكرتير.</li>
            <li>
              من متصفح السكرتير، يفتح{' '}
              <a href="/join" target="_blank" rel="noopener noreferrer">
                صفحة الانضمام بدعوة
              </a>
              ، ويكتب اسمه واسم المستخدم نفسه وكلمة مروره والرمز.
            </li>
            <li>
              إذا عنده حساب موجود، يفتح صفحة دخول ClinicOS ويختار «الانضمام بدعوة» ثم «لدي حساب
              مسبقاً».
            </li>
          </ol>
          <p>
            الرمز ظاهر بهذه الجلسة فقط؛ انسخه قبل تحديث الصفحة. لا يُرسل تلقائياً بالبريد أو
            الرسائل.
          </p>
        </section>
      )}
    </section>
  );
}
