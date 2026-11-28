'use client';
import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { SystemIcon } from '../ui/system-icon';
import { labLabels } from '../../../../../packages/contracts/src/platform';
import AuthShell from './shell';
import { loginCatalog, type LoginSystem } from '../systems/login-catalog';
import styles from './auth.module.css';

type Login = { username: string; password: string };
type Invitation = Login & { name: string; token: string; existing?: boolean };
const copy = {
  ar: {
    title: 'تسجيل الدخول',
    subtitle: 'ادخل إلى مساحة عمل عيادتك',
    username: 'اسم المستخدم',
    usernamePlaceholder: 'أدخل اسم المستخدم',
    password: 'كلمة المرور',
    passwordPlaceholder: 'أدخل كلمة المرور',
    forgot: 'نسيت كلمة المرور؟',
    show: 'إظهار كلمة المرور',
    hide: 'إخفاء كلمة المرور',
    submit: 'تسجيل الدخول',
    loading: 'جارٍ تسجيل الدخول…',
    invalid: 'تحقق من اسم المستخدم وكلمة المرور. كلمة المرور من ٤ إلى ١٢ حرفاً.',
    credentials: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
    unavailable: 'خدمة تسجيل الدخول غير متاحة حالياً. حاول بعد قليل أو تواصل مع مسؤول الحساب.',
    limited: 'محاولات دخول كثيرة. انتظر دقيقة وحاول مجدداً.',
    security:
      'النظام أو الاختصاص غير مخوّل لحسابك، أو الوصول غير مفعّل. غيّر الاختيار أو تواصل مع المسؤول.',
    recovery:
      'للمساعدة في استعادة الوصول، تواصل مع مسؤول حسابك أو إدارة النظام. استعادة كلمة المرور تلقائياً غير متاحة حالياً.',
    close: 'إغلاق',
    invited: 'الانضمام بدعوة',
    invitationTitle: 'انضم إلى فريق العمل',
    invitationDescription: 'استخدم الدعوة التي استلمتها من مسؤول حسابك.',
    name: 'الاسم الكامل',
    token: 'رمز الدعوة',
    inviteError: 'تعذّر قبول الدعوة. تحقق من البيانات والرمز أو تواصل مع مسؤول العيادة.',
    inviteBusy: 'جارٍ قبول الدعوة…',
    backLogin: 'العودة لتسجيل الدخول',
  },
  en: {
    title: 'Sign in',
    subtitle: 'Enter your clinic workspace',
    username: 'Username',
    usernamePlaceholder: 'Enter your username',
    password: 'Password',
    passwordPlaceholder: 'Enter your password',
    forgot: 'Forgot your password?',
    show: 'Show password',
    hide: 'Hide password',
    submit: 'Sign in',
    loading: 'Signing in…',
    invalid: 'Check your username and password. Passwords contain 4–12 characters.',
    credentials: 'The username or password is incorrect.',
    unavailable:
      'Sign-in is temporarily unavailable. Try again shortly or contact your account administrator.',
    limited: 'Too many sign-in attempts. Wait a minute and try again.',
    security:
      'Your account cannot access this system or specialty. Change your selection or contact your administrator.',
    recovery:
      'For help recovering access, contact your account administrator or system support. Automatic password recovery is not available yet.',
    close: 'Close',
    invited: 'Join with an invitation',
    invitationTitle: 'Join your team',
    invitationDescription: 'Use the invitation you received from your account administrator.',
    name: 'Full name',
    token: 'Invitation token',
    inviteError:
      'The invitation could not be accepted. Check your details and token or contact your clinic administrator.',
    inviteBusy: 'Accepting invitation…',
    backLogin: 'Back to sign in',
  },
};
export default function SignIn({
  locale,
  onLanguage,
  onLogin,
  onInvitation,
  onDeveloper,
  invited = false,
  system = 'ClinicOS',
  specialty = 'pathology',
  onSpecialty,
  onModeChange,
}: {
  system?: string;
  specialty?: string;
  onSpecialty?: (value: 'pathology' | 'radiology' | 'dental' | 'optics') => void;
  locale: 'ar' | 'en';
  onLanguage: () => void;
  onLogin: (credentials: Login) => Promise<void>;
  onInvitation: (credentials: Invitation) => Promise<void>;
  onDeveloper?: () => Promise<void>;
  invited?: boolean;
  onModeChange?: (invited: boolean) => void;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const selectedSystem: LoginSystem = system in loginCatalog ? (system as LoginSystem) : 'ClinicOS';
  const systemCopy = loginCatalog[selectedSystem][locale];
  const t = copy[locale],
    [visible, setVisible] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [help, setHelp] = useState(false),
    [existing, setExisting] = useState(false);
  const pending = useRef(false),
    helpButton = useRef<HTMLButtonElement>(null),
    closeButton = useRef<HTMLButtonElement>(null),
    dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!help) return;
    const previous = document.activeElement;
    closeButton.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHelp(false);
      if (event.key === 'Tab' && dialog.current) {
        event.preventDefault();
        closeButton.current?.focus();
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [help]);
  const fail = (cause: unknown) => {
    const status =
      typeof cause === 'object' && cause !== null && 'status' in cause ? Number(cause.status) : 0;
    setError(
      invited
        ? t.inviteError
        : status === 401
          ? t.credentials
          : status === 400
            ? t.invalid
            : status === 403
              ? t.security
              : status === 429
                ? t.limited
                : t.unavailable,
    );
  };
  const run = async (action: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      fail(cause);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <AuthShell
      locale={locale}
      system={selectedSystem}
      footer={
        <>
          <button className={styles.language} type="button" disabled={!ready} onClick={onLanguage}>
            {locale === 'ar' ? 'English' : 'العربية'}
          </button>
          {onModeChange ? (
            <button
              type="button"
              className={styles.language}
              disabled={busy}
              onClick={() => {
                setError('');
                onModeChange(!invited);
              }}
            >
              {invited ? t.backLogin : t.invited}
            </button>
          ) : invited ? (
            <a href="/login">{t.backLogin}</a>
          ) : (
            <a href="/join">{t.invited}</a>
          )}
        </>
      }
    >
      {onModeChange && (
        <div
          className={styles.entryModes}
          role="tablist"
          aria-label={locale === 'ar' ? 'طريقة الدخول' : 'Entry method'}
        >
          <button
            type="button"
            role="tab"
            aria-selected={!invited}
            disabled={busy}
            onClick={() => {
              setError('');
              onModeChange(false);
            }}
          >
            {locale === 'ar' ? 'الدخول كمسؤول' : 'Administrator sign-in'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={invited}
            disabled={busy}
            onClick={() => {
              setError('');
              onModeChange(true);
            }}
          >
            {locale === 'ar' ? 'الدخول بدعوة' : 'Join by invitation'}
          </button>
        </div>
      )}
      <div className={styles.intro}>
        <span className={styles.lockIcon} aria-hidden="true">
          <SystemIcon system={system} />
        </span>
        <h1>{invited ? t.invitationTitle : t.title}</h1>
        {!invited && <h2 dir="ltr">{system}</h2>}
        <p>{invited ? t.invitationDescription : systemCopy.subtitle}</p>
      </div>
      <form
        className={styles.form}
        aria-label={invited ? t.invited : t.title}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const credentials = {
            username: String(form.get('username') || ''),
            password: String(form.get('password') || ''),
          };
          void run(() =>
            invited
              ? onInvitation({
                  ...credentials,
                  name: String(form.get('name') || ''),
                  token: String(form.get('token') || ''),
                  ...(onModeChange ? { existing } : {}),
                })
              : onLogin(credentials),
          );
        }}
      >
        {system === 'LabOS' && (
          <label className={styles.field}>
            <span>اختصاص LabOS</span>
            <select
              aria-label="اختصاص LabOS"
              value={specialty}
              onChange={(e) => onSpecialty?.(e.target.value as 'pathology')}
              disabled={busy || !ready}
            >
              {Object.entries(labLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        {invited && onModeChange && (
          <label className={styles.existing}>
            <input
              type="checkbox"
              checked={existing}
              disabled={busy}
              onChange={(e) => setExisting(e.target.checked)}
            />
            {locale === 'ar' ? 'لدي حساب مسبقاً' : 'I already have an account'}
          </label>
        )}
        {invited && !existing && (
          <label className={styles.field}>
            <span>{t.name}</span>
            <input
              name="name"
              required
              minLength={2}
              maxLength={120}
              autoComplete="name"
              disabled={busy || !ready}
            />
          </label>
        )}
        <label className={styles.field}>
          <span>{t.username}</span>
          <input
            name="username"
            required
            minLength={3}
            maxLength={64}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t.usernamePlaceholder}
            dir="auto"
            disabled={busy || !ready}
            aria-describedby={error ? 'signin-error' : undefined}
          />
        </label>
        <label className={styles.field}>
          <span>{t.password}</span>
          <span className={styles.passwordField}>
            <input
              name="password"
              type={visible ? 'text' : 'password'}
              required
              minLength={4}
              maxLength={12}
              autoComplete={invited ? 'new-password' : 'current-password'}
              placeholder={t.passwordPlaceholder}
              dir="auto"
              disabled={busy || !ready}
              aria-describedby={error ? 'signin-error' : undefined}
            />
            <button
              className={styles.visibility}
              type="button"
              aria-label={visible ? t.hide : t.show}
              aria-pressed={visible}
              onClick={() => setVisible((v) => !v)}
            >
              {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </button>
          </span>
        </label>
        {invited && (
          <label className={styles.field}>
            <span>{t.token}</span>
            <input
              name="token"
              dir="ltr"
              required
              pattern="[a-f0-9]{64}"
              autoComplete="off"
              disabled={busy || !ready}
            />
          </label>
        )}
        {error && (
          <p id="signin-error" className={styles.error} role="alert">
            {error}
          </p>
        )}
        {!invited && (
          <button
            ref={helpButton}
            className={styles.forgot}
            type="button"
            onClick={() => setHelp(true)}
          >
            {t.forgot}
          </button>
        )}
        <button className={styles.submit} type="submit" disabled={busy || !ready} aria-busy={busy}>
          {busy ? (invited ? t.inviteBusy : t.loading) : invited ? t.invited : t.submit}
        </button>
      </form>
      {onDeveloper && (
        <button
          className={styles.developer}
          type="button"
          disabled={busy || !ready}
          onClick={() => void run(onDeveloper)}
        >
          {locale === 'ar' ? 'دخول كمطوّر' : 'Developer login'}
        </button>
      )}
      {help && (
        <div
          className={styles.backdrop}
          onClick={(event) => {
            if (event.currentTarget === event.target) setHelp(false);
          }}
        >
          <section
            ref={dialog}
            className={styles.help}
            role="dialog"
            aria-modal="true"
            aria-labelledby="recovery-title"
            aria-describedby="recovery-description"
          >
            <button
              ref={closeButton}
              className={styles.close}
              type="button"
              aria-label={t.close}
              onClick={() => setHelp(false)}
            >
              <X />
            </button>
            <h2 id="recovery-title">{t.forgot}</h2>
            <p id="recovery-description">{t.recovery}</p>
          </section>
        </div>
      )}
    </AuthShell>
  );
}
