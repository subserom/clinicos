import Link from 'next/link';
import { systems } from '../../../../../packages/contracts/src/platform';
import { SystemIcon } from '../ui/system-icon';
import { loginPath } from './login-catalog';
import styles from './home.module.css';
const descriptions = [
  'إدارة العيادات',
  'إدارة المجمعات الطبية',
  'إدارة الصيدليات',
  'إدارة المختبرات',
];
export default function SystemsHome() {
  return (
    <div className={styles.page} dir="rtl" lang="ar">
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
        <section className={styles.intro}>
          <h1>اختار النظام المناسب لعملك</h1>
          <p>أنظمة لإدارة العيادات والمجمعات الطبية والصيدليات والمختبرات</p>
        </section>
        <section className={styles.systems} aria-label="الأنظمة">
          {systems.map((system, i) => (
            <article className={styles.card} key={system} aria-label={system}>
              <div className={styles.icon}>
                <SystemIcon system={system} />
              </div>
              <h2 dir="ltr">{system}</h2>
              <p>{descriptions[i]}</p>
              <Link
                className={styles.choose}
                href={loginPath(system)}
                aria-label={'اختيار نظام ' + system}
              >
                اختيار النظام
              </Link>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}
