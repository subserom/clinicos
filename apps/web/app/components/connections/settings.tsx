'use client';
import { useEffect, useRef, useState } from 'react';
import type { ConnectionRow } from '../../../../../packages/contracts/src/system-connections';
import { api } from '../../systems/components/shared';
import { labLabels } from '../../../../../packages/contracts/src/platform';
import { useRequestIntent } from '../ui/use-request-intent';
export default function ConnectionSettings({
  org,
  branch,
  mode,
  specialty,
}: {
  org: string;
  branch: string;
  mode: 'source' | 'lab' | 'pharmacy';
  specialty?: string;
}) {
  const root = `/api/organizations/${org}/connections/${branch}`;
  const [rows, setRows] = useState<ConnectionRow[]>([]),
    [code, setCode] = useState(''),
    [issued, setIssued] = useState(''),
    [preview, setPreview] = useState<{
      targetName: string;
      kind: string;
      specialty: string;
    } | null>(null),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const intent = useRequestIntent(),
    issuedCode = useRef('');
  const load = async () => setRows(await api(root));
  useEffect(() => {
    void load().catch((e) => setError(e.message));
    setIssued('');
    issuedCode.current = '';
    setPreview(null);
    setCode('');
  }, [root, mode, specialty]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message + ' أعد نفس المحاولة إذا انقطع الرد.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ui-card" aria-label="ربط الأنظمة">
      <h2>ربط الأنظمة</h2>
      <p>
        {mode === 'pharmacy'
          ? 'أنشئ رمزًا مؤقتًا لهذا الموقع وأعطه لمالك العيادة حتى يؤكد الربط. بعدها تستقبل الصيدلية الوصفات التي يرسلها الطبيب.'
          : 'الربط يخص هذا الموقع فقط. يبدأ برمز مؤقت من المختبر أو الصيدلية، ثم يراجعه مالك العيادة ويؤكد الربط. لا يشارك ملفات المرضى تلقائياً.'}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <fieldset disabled={busy} className="special-ops-fields control-stack">
        {mode === 'source' ? (
          <div className="ui-form">
            <label>
              رمز ربط الجهة المستقبلة
              <input
                aria-label="رمز ربط الجهة المستقبلة"
                value={code}
                maxLength={64}
                dir="ltr"
                onChange={(e) => {
                  setCode(e.target.value.trim());
                  setPreview(null);
                  setConfirmed(false);
                }}
              />
            </label>
            <button
              type="button"
              className="ui-button secondary"
              disabled={code.length !== 64}
              onClick={() =>
                void run(async () => {
                  setPreview(await api(root + '/preview', { code }));
                  setConfirmed(false);
                })
              }
            >
              معاينة الجهة
            </button>
            {preview && (
              <div className="full control-stack">
                <p>
                  الجهة: <strong>{preview.targetName}</strong> —{' '}
                  {preview.kind === 'lab' ? 'مختبر / تصوير' : 'صيدلية'}{' '}
                  {labLabels[preview.specialty as keyof typeof labLabels] || ''}
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  أؤكد هوية الجهة والموقع المختار للربط.
                </label>
                <button
                  type="button"
                  className="ui-button"
                  disabled={!confirmed}
                  onClick={() =>
                    void run(async () => {
                      await api(root + '/accept', intent({ code, confirmed: true }));
                      await load();
                      intent.reset();
                      setCode('');
                      setPreview(null);
                      setConfirmed(false);
                      setMessage('تم تفعيل الربط لهذا الموقع.');
                    })
                  }
                >
                  تفعيل الربط
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="control-stack">
            <p>
              أنشئ رمزاً وشاركه مع مالك العيادة المقصودة فقط. صالح لمدة ساعة ويُستخدم مرة واحدة.
            </p>
            <button
              type="button"
              className="ui-button"
              onClick={() =>
                void run(async () => {
                  if (!issuedCode.current)
                    issuedCode.current = (crypto.randomUUID() + crypto.randomUUID()).replaceAll(
                      '-',
                      '',
                    );
                  const response = await api(
                    root + '/invitations',
                    intent({
                      code: issuedCode.current,
                      kind: mode,
                      ...(mode === 'lab' ? { specialty } : {}),
                    }),
                  );
                  setIssued(response.code);
                  setMessage('رمز الربط جاهز. لا تضعه في سجل عام.');
                })
              }
            >
              إنشاء رمز ربط مؤقت
            </button>
            {issued && (
              <div className="control-stack">
                <label className="field">
                  رمز الربط المؤقت
                  <textarea aria-label="رمز الربط المؤقت" dir="ltr" readOnly value={issued} />
                </label>
                <button
                  type="button"
                  className="ui-button secondary"
                  onClick={() => {
                    setIssued('');
                    issuedCode.current = '';
                    intent.reset();
                    setMessage('اضغط إنشاء رمز ربط مؤقت للحصول على رمز آخر.');
                  }}
                >
                  تهيئة رمز آخر
                </button>
              </div>
            )}
          </div>
        )}
        <button type="button" className="ui-button secondary" onClick={() => void run(load)}>
          تحديث الروابط
        </button>
        {!!rows.length && (
          <ul className="control-stack">
            {rows.map((row) => (
              <li key={row.id} className="actions compact">
                <span>
                  {row.sourceName} ← {row.targetName} ·{' '}
                  {row.kind === 'lab'
                    ? labLabels[row.specialty as keyof typeof labLabels] || 'مختبر / تصوير'
                    : 'صيدلية'}{' '}
                  · {row.active ? 'مفعّل' : 'متوقف'}
                </span>
                {row.active && (
                  <button
                    type="button"
                    className="ui-button secondary"
                    onClick={() => {
                      if (
                        window.confirm(
                          'إيقاف الإرسال والاستلام الجديد؟ السجلات المستلمة سابقاً تبقى محفوظة لدى الجهتين.',
                        )
                      )
                        void run(async () => {
                          await api(root + '/' + row.id + '/revoke', { confirmed: true });
                          await load();
                          setMessage('تم إيقاف الربط. السجلات السابقة محفوظة.');
                        });
                    }}
                  >
                    إيقاف الربط مع {row.targetName}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!rows.length && <p>لا توجد جهات مرتبطة بهذا الموقع.</p>}
      </fieldset>
    </section>
  );
}
