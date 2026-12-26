import { useEffect, useState } from 'react';

export function useVetPolling(interval = 5000) {
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const tick = setInterval(() => {
      if (!document.hidden) refresh((count) => count + 1);
    }, interval);
    return () => clearInterval(tick);
  }, [interval]);
  return [revision, () => refresh((count) => count + 1)] as const;
}
