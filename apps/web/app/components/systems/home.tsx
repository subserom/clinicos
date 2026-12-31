'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Images, LayoutGrid, UserRoundPlus } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { vetText } from '../../../../../packages/localization/src/vet';
import { signInScenes } from '../auth/scenes';
import { SystemIcon } from '../ui/system-icon';
import ThemeSwitch from '../ui/theme';
import InstallApp from './install-app';
import { loginPath, type LoginSystem } from './login-catalog';
import { Dial, OrbitPaths, Sky } from './orbit-art';
import { startOrbitMotion } from './orbit-motion';
import { planets } from './planets';
import styles from './home.module.css';

function Header({ illustrated, toggle }: { illustrated: boolean; toggle: () => void }) {
  const action = illustrated ? 'عرض الكواكب' : 'عرض الصور';
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <svg
          className={styles.pulse}
          viewBox="0 0 86 36"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 18H22L30 10L38 28L48 2L56 22L62 15L68 18H84" />
        </svg>
        <span>منصّة الأنظمة الصحية</span>
      </div>
      <div className={styles.tools}>
        <InstallApp />
        <Link href="/join" prefetch={false} title="الانضمام بدعوة">
          <UserRoundPlus aria-hidden="true" />
          <span>الانضمام بدعوة</span>
        </Link>
        <ThemeSwitch defaultTheme="dark" />
        <button type="button" onClick={toggle} aria-label={action} title={action}>
          {illustrated ? <LayoutGrid aria-hidden="true" /> : <Images aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
}

function SystemPlanet({
  planet,
  illustrated,
}: {
  planet: (typeof planets)[number];
  illustrated: boolean;
}) {
  const { system, name, icon: Icon } = planet;
  return (
    <>
      <span className={styles.portrait} data-planet-portrait aria-hidden="true">
        <span className={styles.corona} />
        {['back', 'front'].map((side) => (
          <span className={styles.equator} data-side={side} key={side}>
            <i className={styles.band} />
            <i className={styles.satellite} />
          </span>
        ))}
        <span className={styles.planetBody}>
          <span className={styles.strata} />
          <span className={styles.cover}>
            {illustrated && <Image src={signInScenes[system]} alt="" fill unoptimized />}
          </span>
          <span className={styles.shade} />
          <span className={styles.specular} />
        </span>
        <span className={styles.badge}>
          <Icon strokeWidth={1.8} />
        </span>
      </span>
      <span className={styles.name}>
        <strong>
          {system === 'VetOS' ? (
            <>
              <span className={styles.wide}>{name}</span>
              <span className={styles.narrow}>البيطرة</span>
            </>
          ) : (
            name
          )}
        </strong>
        <bdi dir="ltr">{system}</bdi>
      </span>
    </>
  );
}

function navigateOrbit(event: KeyboardEvent<HTMLAnchorElement>, index: number) {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  const next = event.key === 'ArrowRight' || event.key === 'ArrowDown';
  if (!next && event.key !== 'ArrowLeft' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const items = event.currentTarget.closest('nav')!.querySelectorAll('a');
  items[(index + (next ? 1 : -1) + items.length) % items.length].focus();
}

export default function SystemsHome() {
  const screen = useRef<HTMLDivElement>(null);
  const [illustrated, setIllustrated] = useState(false);
  const [hover, setHover] = useState<LoginSystem>();
  const [focused, setFocused] = useState<LoginSystem>();
  const router = useRouter();
  const navigating = useRef(false);
  const active = hover ?? focused;
  const selection = planets.find((p) => p.system === active);
  useEffect(() => startOrbitMotion(screen.current!), []);

  function openSystem(system: LoginSystem, item: HTMLElement) {
    const portrait = item.querySelector<HTMLElement>('[data-planet-portrait]');
    if (
      !portrait ||
      !document.startViewTransition ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return false;
    if (navigating.current) return true;

    navigating.current = true;
    portrait.style.viewTransitionName = 'login-planet';
    document.documentElement.dataset.planetNavigation = 'true';

    const transition = document.startViewTransition(
      () =>
        new Promise<void>((resolve) => {
          const finish = () => {
            clearTimeout(timeout);
            observer.disconnect();
            resolve();
          };
          const observer = new MutationObserver(() => {
            if (
              document.querySelector('[data-login-planet]')?.getAttribute('data-login-planet') ===
              system
            ) {
              finish();
            }
          });
          const timeout = window.setTimeout(finish, 2800);
          observer.observe(document.body, { childList: true, subtree: true });
          router.push(loginPath(system), { scroll: false });
        }),
    );

    const cleanup = () => {
      document.documentElement.removeAttribute('data-planet-navigation');
      portrait.style.removeProperty('view-transition-name');
      navigating.current = false;
    };
    void transition.finished.then(cleanup, cleanup);
    return true;
  }
  return (
    <div
      className={styles.screen}
      ref={screen}
      data-style={illustrated ? 'art' : 'icons'}
      dir="rtl"
      lang="ar"
    >
      <Sky />
      <Header illustrated={illustrated} toggle={() => setIllustrated((v) => !v)} />
      <main className={styles.main}>
        <nav className={styles.orbit} aria-label="الأنظمة">
          <OrbitPaths active={active} />
          <div className={styles.hub} data-active={!!selection} style={selection?.style}>
            <Dial />
            <div className={styles.heart}>
              <SystemIcon />
              <h1>اختر نظامك</h1>
              <div className={styles.target} aria-hidden="true">
                {active}
              </div>
            </div>
          </div>
          {planets.map((planet, i) => {
            const { system, style, name } = planet;
            return (
              <Link
                className={styles.item}
                key={system}
                data-system={system}
                data-active={system === active}
                style={style}
                aria-label={'اختيار نظام ' + system}
                aria-description={system === 'VetOS' ? vetText.ar.description : name}
                href={loginPath(system)}
                prefetch={true}
                onClick={(event) => {
                  if (
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  if (openSystem(system, event.currentTarget)) event.preventDefault();
                }}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setHover(system);
                }}
                onPointerLeave={() => setHover(undefined)}
                onPointerCancel={() => setHover(undefined)}
                onPointerDown={() => setHover(system)}
                onFocus={() => {
                  setHover(undefined);
                  setFocused(system);
                }}
                onBlur={() => setFocused(undefined)}
                onKeyDown={(e) => navigateOrbit(e, i)}
              >
                <SystemPlanet planet={planet} illustrated={illustrated} />
              </Link>
            );
          })}
        </nav>
      </main>
    </div>
  );
}
