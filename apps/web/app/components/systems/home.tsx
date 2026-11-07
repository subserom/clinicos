'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Cross, Pill, X } from 'lucide-react';
import { cairo } from '../auth/font';
import styles from './home.module.css';

const systems = [
  { name: 'ClinicOS', description: 'إدارة العيادات', icon: Cross, available: true },
  { name: 'ClinicOS+', description: 'إدارة المجمعات الطبية', icon: HospitalIcon, available: false },
  { name: 'PharmaOS', description: 'إدارة الصيدليات', icon: Pill, available: false },
  { name: 'LabOS', description: 'إدارة المختبرات', icon: LabIcon, available: false },
];

export default function SystemsHome() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState('');

  return (
    <div className={`${styles.page} ${cairo.variable}`} dir="rtl" lang="ar">
      <header className={styles.header}>
        <Link className={styles.brand} href="/" aria-label="الأنظمة — الرئيسية">
          <span className={styles.cross} aria-hidden="true" />
          <span>الأنظمة</span>
        </Link>
        <Link className={styles.login} href="/login">
          تسجيل الدخول
        </Link>
      </header>

      <main className={styles.main}>
        <section className={styles.intro} aria-labelledby="systems-title">
          <h1 id="systems-title">اختار النظام المناسب لعملك</h1>
          <p>أنظمة لإدارة العيادات والمجمعات الطبية والصيدليات والمختبرات</p>
        </section>

        <section className={styles.systems} aria-label="الأنظمة المتاحة والقادمة">
          {systems.map((system) => (
            <article className={styles.card} key={system.name} aria-label={system.name}>
              {!system.available && <span className={styles.soon}>قيد التجهيز</span>}
              <div className={styles.icon} aria-hidden="true">
                <system.icon strokeWidth={1.6} />
              </div>
              <h2 dir="ltr">{system.name}</h2>
              <p>{system.description}</p>
              {system.available ? (
                <Link className={styles.choose} href="/login" aria-label="اختيار نظام ClinicOS">
                  اختيار النظام
                </Link>
              ) : (
                <button
                  className={styles.choose}
                  type="button"
                  aria-label={`اختيار نظام ${system.name} — قيد التجهيز`}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setSelected(system.name);
                    dialog.current?.showModal();
                  }}
                >
                  اختيار النظام
                </button>
              )}
            </article>
          ))}
        </section>
      </main>

      <dialog
        className={styles.dialog}
        ref={dialog}
        aria-labelledby="coming-system-title"
        aria-describedby="coming-system-description"
      >
        <form method="dialog">
          <button className={styles.close} aria-label="إغلاق" type="submit" autoFocus>
            <X aria-hidden="true" />
          </button>
          <span className={styles.dialogBadge}>قيد التجهيز</span>
          <h2 id="coming-system-title" dir="ltr">
            {selected}
          </h2>
          <p id="coming-system-description">
            هذا النظام قيد التجهيز، وسيكون متاحاً لاحقاً. نعمل حالياً على واجهة ClinicOS لإدارة
            العيادات.
          </p>
          <button className={styles.choose} type="submit">
            العودة للأنظمة
          </button>
        </form>
      </dialog>
    </div>
  );
}

function HospitalIcon({ strokeWidth }: { strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 120 100"
      fill="none"
      stroke="currentColor"
      strokeWidth={(strokeWidth || 1.6) * 3}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M36 94H10a4 4 0 0 1-4-4V42a4 4 0 0 1 4-4h26m48 0h26a4 4 0 0 1 4 4v48a4 4 0 0 1-4 4H84" />
      <rect x="36" y="6" width="48" height="88" rx="5" />
      <path d="M60 17v15m-7-7h14M53 94V75h14v19" />
      <g fill="currentColor" stroke="none">
        {[18, 49, 64, 94].map((x) =>
          [43, 58].map((y) => <rect key={`${x}-${y}`} x={x} y={y} width="7" height="8" rx="1.5" />),
        )}
      </g>
    </svg>
  );
}

function LabIcon({ strokeWidth }: { strokeWidth?: number }) {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ? strokeWidth * 3 : 5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M37 12h26M40 13v23L17 79c-3 6 1 11 8 11h50c7 0 11-5 8-11L60 36V13" />
      <path d="m34 64-9 18h50l-9-18c-5-7-11-8-16-3-5 5-11 1-16 3Z" fill="#499965" stroke="none" />
      <circle cx="52" cy="53" r="3.5" fill="#499965" stroke="none" />
      <circle cx="57" cy="73" r="3.5" fill="#e0efdf" stroke="none" />
    </svg>
  );
}
