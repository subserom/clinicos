'use client';
import { useState } from 'react';
import type { labSpecialties } from '../../../../../packages/contracts/src/platform';
import { selectedLoginPath, type LoginSystem } from '../systems/login-catalog';

export default function PasswordChange({
  selection,
  locale = 'ar',
}: {
  locale?: 'ar' | 'en';
  selection?: {
    system: LoginSystem;
    specialty?: (typeof labSpecialties)[number];
    canonical: boolean;
  };
}) {
  const t = (ar: string, en: string) => (locale === 'ar' ? ar : en);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <section className="ui-card">
      <h2>
        {selection
          ? t('غيّر كلمة المرور المؤقتة قبل المتابعة', 'Change your temporary password to continue')
          : t('تغيير كلمة المرور', 'Change password')}
      </h2>
      <form
        className="ui-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          setError('');
          if (data.get('newPassword') !== data.get('confirm')) {
            setError(t('كلمتا المرور غير متطابقتين', 'The passwords do not match.'));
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
            location.assign(
              selection
                ? selectedLoginPath(selection.system, selection.specialty, selection.canonical)
                : '/login',
            );
          } catch {
            setError(
              t(
                'تعذّر تغيير كلمة المرور. تحقق من الحالية وحاول مجدداً.',
                'Could not change the password. Check your current password and try again.',
              ),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          {t('كلمة المرور الحالية', 'Current password')}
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
          {t('كلمة المرور الجديدة', 'New password')}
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
          {t('تأكيد كلمة المرور الجديدة', 'Confirm new password')}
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
          {t('حفظ كلمة المرور وإنهاء الجلسات', 'Save password and end sessions')}
        </button>
      </form>
    </section>
  );
}
