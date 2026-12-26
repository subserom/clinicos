'use client';
import { useState, useEffect, useRef } from 'react';
import { prepareIntroSound, playIntroSound } from './intro-sound';
import SystemIntro from './system-intro';
import SignIn from '../components/auth/sign-in';
import { selectedLoginPath } from '../components/systems/login-catalog';
import type { labSpecialties, systems } from '../../../../packages/contracts/src/platform';
export default function Gateway({
  system,
  specialty: initial,
  canonical = false,
  invitation = false,
}: {
  system: (typeof systems)[number];
  specialty?: (typeof labSpecialties)[number];
  canonical?: boolean;
  invitation?: boolean;
}) {
  const [entering, setEntering] = useState(false);
  const [developer, setDeveloper] = useState(false),
    [invited, setInvited] = useState(invitation);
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
  const audio = useRef<AudioContext | null>(null);
  useEffect(
    () => () => {
      void audio.current?.close().catch(() => {});
      audio.current = null;
    },
    [],
  );

  async function authenticate(request: () => Promise<void>) {
    audio.current = prepareIntroSound();
    try {
      await request();
      setEntering(true);
    } catch (error) {
      void audio.current?.close().catch(() => {});
      audio.current = null;
      throw error;
    }
  }

  if (entering)
    return (
      <SystemIntro
        onTrace={() => playIntroSound(audio.current)}
        system={system}
        destination={selectedLoginPath(system, specialty, canonical)}
      />
    );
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
      onInvitation={({ token, existing, name, username, password }) =>
        authenticate(async () => {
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
        })
      }
      onLogin={(credentials) =>
        authenticate(async () => {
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
        })
      }
    />
  );
}
