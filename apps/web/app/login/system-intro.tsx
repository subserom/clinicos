import { useEffect } from 'react';
import type { LoginSystem } from '../components/systems/login-catalog';
import styles from './system-intro.module.css';

export default function SystemIntro({
  system,
  onTrace,
  destination,
}: {
  system: LoginSystem;
  onTrace: () => void;
  destination: string;
}) {
  useEffect(() => {
    const enter = () => window.location.replace(destination);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      enter();
      return;
    }
    const timer = window.setTimeout(enter, 1850);
    return () => window.clearTimeout(timer);
  }, [destination]);

  return (
    <main className={styles.screen} role="status">
      <div className={styles.brand} dir="ltr">
        <svg viewBox="0 0 820 430" aria-hidden="true">
          <path
            pathLength="1"
            className={styles.plus}
            onAnimationStart={onTrace}
            d="M270 4C220 32 192 86 192 171H278Q316 171 328 153C323 204 284 250 232 250H192C192 335 222 393 285 422C187 404 119 335 119 250H1C16 192 52 171 88 171H116C116 91 178 22 270 4Z"
          />

          <path
            pathLength="1"
            d="M222 114C261 -45 431 -26 494 120C567 285 431 467 294 413C254 395 232 352 222 300C311 385 434 330 434 210C434 104 323 45 222 114Z"
          />
          <path
            pathLength="1"
            d="M810 118H735C725 54 620 65 620 115C620 175 819 150 819 293C819 468 524 465 524 290H610C622 369 731 355 731 302C731 220 532 264 532 120C532 -37 806 -42 810 118Z"
          />
        </svg>
        <span className={styles.name}>
          <strong>{system}</strong>
        </span>
      </div>
    </main>
  );
}
