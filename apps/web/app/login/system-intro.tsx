'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { playIntroSound, prepareIntroSound } from './intro-sound';
import type { LoginSystem } from '../components/systems/login-catalog';
import { SystemIcon } from '../components/ui/system-icon';
import styles from './system-intro.module.css';

// The login animation precedes a full document navigation. Consume this once
// on arrival, so a refresh or subsequent visit still plays its own intro.
const handoffKey = 'os-intro-handoff';

function enterWorkspace(system: LoginSystem, destination: string) {
  try {
    sessionStorage.setItem(handoffKey, JSON.stringify({ system, at: Date.now() }));
  } catch {
    // Storage may be disabled. Navigation must always work.
  }
  window.location.replace(destination);
}

function shouldPlay(system: LoginSystem) {
  const navigation = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined;
  const reload = navigation?.type === 'reload';
  try {
    const saved = sessionStorage.getItem(handoffKey);
    sessionStorage.removeItem(handoffKey);
    const handoff = saved && JSON.parse(saved);
    if (!reload && handoff?.system === system && Date.now() - handoff.at < 30000) return false;
  } catch {
    // Use navigation metadata alone when browser storage is unavailable.
  }
  // Branch changes and clinic selection sometimes use location.assign.
  if (!reload && document.referrer && navigation?.name === location.href) {
    const from = new URL(document.referrer);
    if (from.origin === location.origin && from.pathname === location.pathname) return false;
  }
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function WorkspaceIntro({ system }: { system: LoginSystem }) {
  const [visible, setVisible] = useState(false);
  const lastSystem = useRef<LoginSystem | null>(null);
  const close = useCallback(() => setVisible(false), []);
  const sound = useRef<AudioContext | null>(null);

  useLayoutEffect(() => {
    if (lastSystem.current !== system) {
      lastSystem.current = system;
      setVisible(shouldPlay(system));
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        setVisible(true);
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, [system]);

  useEffect(() => {
    if (!visible) return;
    return () => {
      void sound.current?.close().catch(() => {});
      sound.current = null;
    };
  }, [visible]);

  if (!visible) return null;
  return (
    <SystemIntro
      system={system}
      onFinish={close}
      onTrace={() => {
        const context = prepareIntroSound();
        sound.current = context;
        if (context?.state === 'suspended') {
          context.addEventListener('statechange', () => playIntroSound(context), { once: true });
        } else playIntroSound(context);
      }}
    />
  );
}

export default function SystemIntro({
  system,
  onTrace,
  destination,
  onFinish,
}: {
  system: LoginSystem;
  onTrace: () => void;
} & ({ destination: string; onFinish?: never } | { destination?: never; onFinish: () => void })) {
  useEffect(() => {
    const enter = onFinish ?? (() => enterWorkspace(system, destination));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      enter();
      return;
    }
    const timer = window.setTimeout(enter, 1850);
    return () => window.clearTimeout(timer);
  }, [destination, onFinish, system]);

  return (
    <div className={styles.screen} role="status">
      <div className={styles.brand} dir="ltr">
        <SystemIcon onTrace={onTrace} />
        <span className={styles.name}>
          <strong>{system}</strong>
        </span>
      </div>
    </div>
  );
}
