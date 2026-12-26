'use client';

import { useEffect, useState } from 'react';

/** Keep minute-only displays aligned to the wall clock, including after tab suspension. */
export function useMinuteClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const sync = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const current = Date.now();
      setNow(new Date(current));
      timer = window.setTimeout(sync, 60_000 - (current % 60_000));
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return now;
}
