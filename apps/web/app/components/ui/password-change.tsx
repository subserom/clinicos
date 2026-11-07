'use client';
import { useState } from 'react';
export default function PasswordChange({ required = false }: { required?: boolean }) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <section className="ui-card">
      <h2>{required ? 'غيّر كلمة المرور المؤقتة قبل المتابعة' : 'تغيير كلمة المرور'}</h2>
      <form
        className="ui-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          setError('');
          if (data.get('newPassword') !== data.get('confirm')) {
            setError('كلمتا المرور غير متطابقتين');
            return;
          }
          setBusy(true);
          try {
            const r = await fetch('/api/auth/change-password', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
              body: JSON.stringify({
                currentPassword: data.get('currentPassword'),
                newPassword: data.get('newPassword'),
              }),
            });
            if (!r.ok) throw Error();
            location.assign('/login');
          } catch {
            setError('تعذّر تغيير كلمة المرور. تحقق من الحالية وحاول مجدداً.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          كلمة المرور الحالية
          <input
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            minLength={4}
            maxLength={12}
            required
          />
        </label>
        <label>
          كلمة المرور الجديدة
          <input
            name="newPassword"
            type="password"
            autoComplete="new-password"
            minLength={4}
            maxLength={12}
            required
          />
        </label>
        <label>
          تأكيد كلمة المرور الجديدة
          <input
            name="confirm"
            type="password"
            autoComplete="new-password"
            minLength={4}
            maxLength={12}
            required
          />
        </label>
        {error && (
          <p className="ui-error" role="alert">
            {error}
          </p>
        )}
        <button className="ui-button" disabled={busy}>
          حفظ كلمة المرور وإنهاء الجلسات
        </button>
      </form>
    </section>
  );
}
