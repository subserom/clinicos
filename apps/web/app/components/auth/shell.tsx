import type { ReactNode } from 'react';
import localFont from 'next/font/local';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import styles from './auth.module.css';

const cairo = localFont({
  src: './fonts/cairo-arabic-variable.woff2',
  display: 'swap',
  weight: '200 1000',
  variable: '--signin-arabic',
  fallback: ['Arial', 'Tahoma'],
});
export function AuthBrand() {
  return (
    <span className={styles.brand} dir="ltr">
      <span className={styles.brandCross} aria-hidden="true" />
      ClinicOS
    </span>
  );
}
export default function AuthShell({
  children,
  locale = 'ar',
  footer,
}: {
  children: ReactNode;
  locale?: 'ar' | 'en';
  footer?: ReactNode;
}) {
  return (
    <div className={`${styles.shell} ${cairo.variable}`} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <header className={styles.header}>
        <a className={styles.brandLink} href="/welcome" aria-label="ClinicOS">
          <AuthBrand />
        </a>
        <a className={styles.back} href="/welcome">
          {locale === 'ar' ? <ArrowLeft aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
          {locale === 'ar' ? 'العودة للرئيسية' : 'Back to home'}
        </a>
      </header>
      <main className={styles.layout}>
        <section className={styles.panel}>{children}</section>
        <aside
          className={styles.illustration}
          aria-label={locale === 'ar' ? 'إدارة العيادة تبدأ من هنا' : 'Your clinic starts here'}
        >
          <h2>{locale === 'ar' ? 'إدارة العيادة تبدأ من هنا' : 'Your clinic starts here'}</h2>
          <QueueIllustration />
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
          <stop stopColor="#fffefa" />
          <stop offset="1" stopColor="#f9f9f1" />
        </linearGradient>
        <linearGradient id="ticket-mint" x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="#f2f9f1" />
          <stop offset="1" stopColor="#dceadc" />
        </linearGradient>
        <linearGradient id="ticket-green" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#b4d3b6" />
          <stop offset="1" stopColor="#94bda0" />
        </linearGradient>
        <filter id="ticket-soft-shadow" x="-50%" y="-30%" width="210%" height="200%">
          <feDropShadow dx="5" dy="17" stdDeviation="17" floodColor="#7b9f87" floodOpacity=".2" />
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
        fill="#84ac8e"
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
          fill="#fffefa"
          fontFamily="Arial,sans-serif"
          fontSize="77"
          fontStyle="italic"
          fontWeight="700"
        >
          003
        </text>
        <rect x="70" y="183" width="81" height="11" rx="6" fill="#e3f0d9" opacity=".85" />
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
          fill="#386657"
          fontFamily="Arial,sans-serif"
          fontSize="80"
          fontStyle="italic"
          fontWeight="700"
        >
          002
        </text>
        <rect x="65" y="188" width="85" height="13" rx="7" fill="#abcdb3" opacity=".9" />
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
          fill="#326556"
          fontFamily="Arial,sans-serif"
          fontSize="101"
          fontStyle="italic"
          fontWeight="700"
        >
          001
        </text>
        <rect x="72" y="207" width="101" height="16" rx="8" fill="#a9ccb1" />
      </g>
      <g stroke="#97bea2" strokeWidth="11" strokeLinecap="round">
        <path d="M112 110 91 99" />
        <path d="m137 84-19-26" />
        <path d="M168 72V43" />
      </g>
    </svg>
  );
}
