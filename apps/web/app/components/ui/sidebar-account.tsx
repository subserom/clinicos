'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, CircleUser, X } from 'lucide-react';
import PasswordChange from './password-change';

type Language = 'ar' | 'en';
export type SidebarAccountProps = {
  name: string;
  language?: Language;
  onLanguageChange?: (language: Language) => void;
  onSettings?: () => void;
  beforeLogout?: () => Promise<unknown> | undefined;
  logoutTo?: string;
  onLoggedOut?: () => void;
  logoutDisabled?: boolean;
};

export default function SidebarAccount({
  name,
  language,
  onLanguageChange,
  onSettings,
  beforeLogout,
  logoutTo = '/',
  onLoggedOut,
  logoutDisabled,
  closeDrawer,
  onOpen,
}: SidebarAccountProps & { closeDrawer: () => void; onOpen?: () => void }) {
  const [preference, setPreference] = useState<Language>('ar');
  const [settings, setSettings] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const details = useRef<HTMLDetailsElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const saved = localStorage.getItem('clinicos_language') === 'en' ? 'en' : 'ar';
    setPreference(saved);
    if (!onLanguageChange) document.documentElement.lang = saved;
  }, [onLanguageChange]);
  useEffect(() => {
    if (settings) dialog.current?.showModal();
  }, [settings]);
  const locale = language ?? preference;
  const t = (ar: string, en: string) => (locale === 'ar' ? ar : en);
  function changeLanguage() {
    const next = locale === 'ar' ? 'en' : 'ar';
    details.current?.removeAttribute('open');
    closeDrawer();
    if (onLanguageChange) onLanguageChange(next);
    else {
      setPreference(next);
      localStorage.setItem('clinicos_language', next);
      document.documentElement.lang = next;
    }
  }
  async function logout() {
    setSigningOut(true);
    setLogoutError(false);
    try {
      await beforeLogout?.();
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
        body: '{}',
      });
      if (!response.ok) throw new Error();
      if (onLoggedOut) onLoggedOut();
      else location.assign(logoutTo);
    } catch {
      setLogoutError(true);
      setSigningOut(false);
    }
  }
  return (
    <>
      <details
        className="workspace-sidebar-account"
        ref={details}
        lang={locale}
        onToggle={(event) => {
          if (event.currentTarget.open) onOpen?.();
        }}
      >
        <summary title={name} aria-label={name}>
          <CircleUser size={18} aria-hidden="true" />
          <bdi>{name}</bdi>
          <ChevronDown size={16} aria-hidden="true" />
        </summary>
        <div className="workspace-sidebar-account-actions">
          <button
            type="button"
            onClick={() => {
              details.current?.removeAttribute('open');
              closeDrawer();
              if (onSettings) onSettings();
              else setSettings(true);
            }}
          >
            {t('إعدادات الحساب', 'Account settings')}
          </button>
          <button type="button" onClick={changeLanguage}>
            {t('English', 'العربية')}
          </button>
          <button
            type="button"
            disabled={logoutDisabled || signingOut}
            onClick={() => void logout()}
          >
            {t('تسجيل الخروج', 'Sign out')}
          </button>
          {logoutError && <p role="alert">{t('تعذّر تسجيل الخروج.', 'Sign-out failed.')}</p>}
        </div>
      </details>
      {settings &&
        createPortal(
          <dialog
            ref={dialog}
            className="ui-dialog workspace-account-dialog"
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
            aria-labelledby="workspace-account-title"
            onClose={() => setSettings(false)}
          >
            <header>
              <h1 id="workspace-account-title">{t('إعدادات الحساب', 'Account settings')}</h1>
              <button
                type="button"
                className="icon-button"
                aria-label={t('إغلاق', 'Close')}
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </header>
            <PasswordChange locale={locale} />
          </dialog>,
          document.body,
        )}
    </>
  );
}
