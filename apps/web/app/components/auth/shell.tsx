import { SystemIcon } from '../ui/system-icon';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { LoginSystem } from '../systems/login-catalog';
import styles from './auth.module.css';
import { planets } from '../systems/planets';
import { signInScenes } from './scenes';

export default function AuthShell({
  children,
  locale,
  language,
  overlay,
  system,
}: {
  children: ReactNode;
  locale: 'ar' | 'en';
  language: ReactNode;
  overlay: ReactNode;
  system: LoginSystem;
}) {
  return (
    <div className={styles.shell} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <nav className={styles.header}>
        {language}
        <a className={styles.back} href="/">
          {locale === 'ar' ? <ArrowLeft aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
          {locale === 'ar' ? 'العودة لاختيار النظام' : 'Back to systems'}
        </a>
      </nav>
      <main className={styles.layout}>
        <section className={styles.panel}>
          <header className={styles.identity}>
            <a className={styles.brand} href="/" aria-label={system} dir="ltr">
              <SystemIcon />
              {system}
            </a>
          </header>
          {children}
        </section>
        <div
          className={styles.illustration}
          data-system={system}
          data-login-planet={system}
          style={planets.find((planet) => planet.system === system)?.style}
          aria-hidden="true"
        >
          <Image src={signInScenes[system]} alt="" fill loading="eager" unoptimized />
        </div>
      </main>
      {overlay}
    </div>
  );
}
