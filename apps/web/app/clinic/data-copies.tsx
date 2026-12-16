'use client';
import { useCallback, useState } from 'react';
import { Download, Send } from 'lucide-react';
import { downloadDataFile } from '../components/ui/data-export';
import { ErrorBox, Field, date, useLoad } from './shared';

type CopyStatus = { id: string; expiresAt: string; acceptedAt: string | null };
type ClinicCopies = {
  incoming: (CopyStatus & { organization: { name: string }; sender: { name: string } })[];
  outgoing: (CopyStatus & { recipient: { name: string; username: string } })[];
};

async function requestCopy(path: string, method = 'GET', body?: object) {
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    ...(method !== 'GET' && {
      headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
      body: JSON.stringify(body ?? {}),
    }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      typeof data.message === 'string' && /[\u0600-\u06ff]/u.test(data.message)
        ? data.message
        : response.status === 404
          ? 'النسخة غير متاحة أو انتهت صلاحيتها.'
          : 'تعذّر إتمام العملية. حاول مجدداً.',
    );
  }
  return response;
}

export default function ClinicDataCopies({
  organizationId,
  system = 'ClinicOS',
}: {
  organizationId: string;
  system?: 'ClinicOS' | 'PharmaOS';
}) {
  const path = `/api/organizations/${organizationId}/data-copies`;
  const [username, setUsername] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const list = useCallback(
    async <T,>(url: string): Promise<T> => (await requestCopy(url)).json(),
    [],
  );
  const { value: copies, error: loadError, loading } = useLoad<ClinicCopies>(list, path, tick);
  const run = async (work: () => Promise<void>, message: string) => {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await work();
      setNotice(message);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذّر إتمام العملية. حاول مجدداً.');
    } finally {
      setTick((value) => value + 1);
      setBusy(false);
    }
  };
  return (
    <section className="ui-card data-export" aria-label="نسخ البيانات إلى نظام آخر">
      <h2>نسخ البيانات إلى نظام آخر</h2>
      <p>
        {system === 'ClinicOS'
          ? 'أرسل ملف البيانات إلى طبيب آخر على نفس منصة ClinicOS.'
          : 'أرسل ملف البيانات إلى مالك صيدلية أخرى على نفس منصة PharmaOS.'}{' '}
        تظهر النسخة في «إدارة البيانات» عند المستلم ويوافق على تنزيلها من حسابه. تبقى النسخة متاحة
        لمدة ٢٤ ساعة.
      </p>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await requestCopy(path, 'POST', { username, confirmed });
            setUsername('');
            setConfirmed(false);
          }, 'تم إرسال نسخة البيانات إلى حساب المستلم.');
        }}
      >
        <Field
          label={
            system === 'ClinicOS' ? 'اسم مستخدم الطبيب المستلم' : 'اسم مستخدم مالك الصيدلية المستلم'
          }
          required
          minLength={3}
          maxLength={64}
          pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]*"
          autoComplete="off"
          disabled={busy}
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
            setConfirmed(false);
          }}
        />
        <label className="clinic-check">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={busy}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          {system === 'ClinicOS'
            ? 'أؤكّد أن صاحب هذا الحساب مخوّل باستلام نسخة بيانات العيادة.'
            : 'أؤكّد أن صاحب هذا الحساب مخوّل باستلام نسخة بيانات الصيدلية.'}
        </label>
        <div>
          <button type="submit" className="ui-button" disabled={busy || !confirmed}>
            <Send size={18} aria-hidden="true" /> إرسال نسخة البيانات
          </button>
        </div>
      </form>
      <ErrorBox message={error || loadError} />
      {notice && <p role="status">{notice}</p>}
      <div className="clinic-actions">
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={() => setTick((value) => value + 1)}
        >
          تحديث النسخ
        </button>
      </div>
      {loading && <p role="status">جارٍ تحميل النسخ…</p>}
      {copies && (
        <div className="clinic-form-grid">
          <section>
            <h3>النسخ الواردة</h3>
            {!copies.incoming.length && <p>لا توجد نسخ واردة حالياً.</p>}
            {copies.incoming.map((copy) => (
              <div className="clinic-list-row" key={copy.id}>
                <div>
                  <b>{copy.organization.name}</b>
                  <small>
                    المرسل {copy.sender.name} · تنتهي {date(copy.expiresAt)}
                  </small>
                </div>
                <button
                  type="button"
                  className="ui-button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const response = await requestCopy(`${path}/${copy.id}/accept`, 'POST', {
                        confirmed: true,
                      });
                      downloadDataFile(await response.blob(), `clinicos-copy-${copy.id}.json`);
                    }, 'تم تجهيز نسخة البيانات للتنزيل.')
                  }
                >
                  <Download size={18} aria-hidden="true" />{' '}
                  {copy.acceptedAt ? 'تنزيل النسخة' : 'قبول وتنزيل النسخة'}
                </button>
              </div>
            ))}
          </section>
          <section>
            <h3>النسخ المرسلة</h3>
            {!copies.outgoing.length && <p>لا توجد نسخ مرسلة حالياً.</p>}
            {copies.outgoing.map((copy) => (
              <div className="clinic-list-row" key={copy.id}>
                <div>
                  <b>
                    {copy.recipient.name} · <bdi>{copy.recipient.username}</bdi>
                  </b>
                  <small>{copy.acceptedAt ? 'وافق المستلم' : 'بانتظار موافقة المستلم'}</small>
                </div>
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await requestCopy(`${path}/${copy.id}`, 'DELETE');
                    }, 'تم إلغاء إتاحة النسخة.')
                  }
                >
                  إلغاء إتاحة النسخة
                </button>
              </div>
            ))}
          </section>
        </div>
      )}
    </section>
  );
}
