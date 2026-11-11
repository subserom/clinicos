'use client';
import { useState, useEffect } from 'react';
import SignIn from '../components/auth/sign-in';
import { loginPath } from '../components/systems/login-catalog';
import { labSpecialties, type systems } from '../../../../packages/contracts/src/platform';
export default function Gateway({
  system,
  specialty: initial,
  canonical = false,
}: {
  system: (typeof systems)[number];
  specialty?: (typeof labSpecialties)[number];
  canonical?: boolean;
}) {
  const [developer, setDeveloper] = useState(false),
    [invited, setInvited] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV === 'development')
      void fetch('/api/auth/developer-access')
        .then((r) => r.json())
        .then((v) => setDeveloper(v.enabled === true))
        .catch(() => {});
  }, []);
  const [locale, setLocale] = useState<'ar' | 'en'>('ar'),
    [specialty, setSpecialty] = useState(initial || 'pathology');
  useEffect(() => {
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
    localStorage.setItem('clinicos_language', locale);
  }, [locale]);
  return (
    <SignIn
      invited={invited}
      onModeChange={setInvited}
      onDeveloper={
        process.env.NODE_ENV === 'development' && developer
          ? async () => {
              const r = await fetch('/api/auth/developer-login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
                body: '{}',
              });
              if (!r.ok) throw { status: r.status };
              location.assign('/owner');
            }
          : undefined
      }
      system={system}
      specialty={specialty}
      onSpecialty={setSpecialty}
      locale={locale}
      onLanguage={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
      onInvitation={async ({ token, existing, name, username, password }) => {
        const send = async (path: string, body: unknown) => {
          const r = await fetch('/api/' + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(15000),
          });
          if (!r.ok) throw { status: r.status };
        };
        if (existing) await send('auth/login', { username, password });
        else await send('auth/signup', { name, username, password });
        await send('invitations/accept', { token });
        location.assign(
          (canonical ? loginPath(system) : '/login?system=' + encodeURIComponent(system)) +
            (system === 'LabOS' ? (canonical ? '?' : '&') + 'specialty=' + specialty : ''),
        );
      }}
      onLogin={async (credentials) => {
        const result = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
          body: JSON.stringify({
            ...credentials,
            system,
            ...(system === 'LabOS' ? { specialty } : {}),
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (!result.ok) throw { status: result.status };
        location.assign(
          (canonical ? loginPath(system) : '/login?system=' + encodeURIComponent(system)) +
            (system === 'LabOS' ? (canonical ? '?' : '&') + 'specialty=' + specialty : ''),
        );
      }}
    />
  );
}
