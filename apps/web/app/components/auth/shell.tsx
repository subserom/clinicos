import { SystemIcon } from '../ui/system-icon';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import { loginCatalog, type LoginSystem } from '../systems/login-catalog';
import { cairo } from './font';
import styles from './auth.module.css';
export function AuthBrand({ system = 'ClinicOS' }: { system?: LoginSystem }) {
  return (
    <span className={styles.brand} dir="ltr">
      <SystemIcon system={system} />
      {system}
    </span>
  );
}
export default function AuthShell({
  children,
  locale = 'ar',
  footer,
  system = 'ClinicOS',
}: {
  children: ReactNode;
  locale?: 'ar' | 'en';
  footer?: ReactNode;
  system?: LoginSystem;
}) {
  const content = loginCatalog[system][locale];
  return (
    <div className={`${styles.shell} ${cairo.variable}`} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <header className={styles.header}>
        <a className={styles.brandLink} href="/" aria-label={system}>
          <AuthBrand system={system} />
        </a>
        <a className={styles.back} href="/">
          {locale === 'ar' ? <ArrowLeft aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
          {locale === 'ar' ? 'العودة لاختيار النظام' : 'Back to systems'}
        </a>
      </header>
      <main className={styles.layout}>
        <section className={styles.panel}>{children}</section>
        <aside className={styles.illustration} aria-label={content.headline}>
          <h2>{content.headline}</h2>
          {system === 'ClinicOS' ? (
            <QueueIllustration />
          ) : (
            <div className={styles.systemArt} aria-hidden="true">
              <div className={styles.systemEmblem}>
                <SystemIcon system={system} />
              </div>
              <div className={styles.featureList}>
                {content.features.map((feature) => (
                  <div className={styles.featureItem} key={feature}>
                    <CheckCircle2 size={23} />
                    <span>{feature}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </main>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </div>
  );
}
function QueueIllustration() {
  return (
    <svg className={styles.tickets} viewBox="0 0 760 540" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ticket-paper" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="var(--panel)" />
          <stop offset="1" stopColor="var(--surface)" />
        </linearGradient>
        <linearGradient id="ticket-mint" x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="var(--panel)" />
          <stop offset="1" stopColor="var(--surface)" />
        </linearGradient>
        <linearGradient id="ticket-green" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="var(--surface-strong)" />
          <stop offset="1" stopColor="var(--mint)" />
        </linearGradient>
        <filter id="ticket-soft-shadow" x="-50%" y="-30%" width="210%" height="200%">
          <feDropShadow
            dx="5"
            dy="17"
            stdDeviation="17"
            floodColor="var(--green)"
            floodOpacity=".2"
          />
        </filter>
        <filter id="ticket-floor">
          <feGaussianBlur stdDeviation="20" />
        </filter>
      </defs>
      <ellipse
        cx="390"
        cy="449"
        rx="247"
        ry="29"
        fill="var(--green)"
        opacity=".2"
        filter="url(#ticket-floor)"
      />
      <g transform="translate(500 216) skewX(-13) scale(.82)" filter="url(#ticket-soft-shadow)">
        <path
          d="M28 0H196Q222 0 222 27V230Q222 256 197 256H139a25 25 0 0 0-50 0H26Q0 256 0 230V28Q0 0 28 0Z"
          fill="url(#ticket-green)"
        />
        <text
          x="112"
          y="158"
          textAnchor="middle"
          fill="var(--panel)"
          fontFamily="var(--signin-arabic), Arial, sans-serif"
          fontSize="77"
          fontStyle="italic"
          fontWeight="700"
        >
          003
        </text>
        <rect x="70" y="183" width="81" height="11" rx="6" fill="var(--surface)" opacity=".85" />
      </g>
      <g transform="translate(327 181) skewX(-13)" filter="url(#ticket-soft-shadow)">
        <path
          d="M28 0H193Q220 0 220 28V233Q220 260 195 260H139a26 26 0 0 0-52 0H26Q0 260 0 234V28Q0 0 28 0Z"
          fill="url(#ticket-mint)"
        />
        <text
          x="110"
          y="161"
          textAnchor="middle"
          fill="var(--ink)"
          fontFamily="var(--signin-arabic), Arial, sans-serif"
          fontSize="80"
          fontStyle="italic"
          fontWeight="700"
        >
          002
        </text>
        <rect x="65" y="188" width="85" height="13" rx="7" fill="var(--mint)" opacity=".9" />
      </g>
      <g transform="translate(139 138) skewX(-13)" filter="url(#ticket-soft-shadow)">
        <path
          d="M29 0H218Q245 0 245 28V272Q245 300 218 300H151a31 31 0 0 0-62 0H27Q0 300 0 273V29Q0 0 29 0Z"
          fill="url(#ticket-paper)"
        />
        <text
          x="122"
          y="171"
          textAnchor="middle"
          fill="var(--ink)"
          fontFamily="var(--signin-arabic), Arial, sans-serif"
          fontSize="101"
          fontStyle="italic"
          fontWeight="700"
        >
          001
        </text>
        <rect x="72" y="207" width="101" height="16" rx="8" fill="var(--mint)" />
      </g>
      <g stroke="var(--mint)" strokeWidth="11" strokeLinecap="round">
        <path d="M112 110 91 99" />
        <path d="m137 84-19-26" />
        <path d="M168 72V43" />
      </g>
    </svg>
  );
}
