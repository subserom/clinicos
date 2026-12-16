import { SystemIcon } from '../ui/system-icon';
import Image, { type StaticImageData } from 'next/image';
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { loginCatalog, type LoginSystem } from '../systems/login-catalog';
import { cairo } from './font';
import styles from './auth.module.css';
import clinicScene from './clinic-scene.webp';
import complexScene from './complex-scene.webp';
import labScene from './lab-scene.webp';
import pharmaScene from './pharma-scene.webp';
import vetExam from './vet-exam.webp';

const signInScenes: Record<LoginSystem, StaticImageData> = {
  ClinicOS: clinicScene,
  'ClinicOS+': complexScene,
  LabOS: labScene,
  PharmaOS: pharmaScene,
  VetOS: vetExam,
};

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
  const scene = signInScenes[system];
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
          <div className={styles.sceneArtwork}>
            <Image src={scene} alt="" fill unoptimized />
          </div>
        </aside>
      </main>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </div>
  );
}
