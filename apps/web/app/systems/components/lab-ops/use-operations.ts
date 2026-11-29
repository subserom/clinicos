'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRequestIntent } from '../../../components/ui/use-request-intent';
import type { LabOperationsData } from '../../../../../../packages/contracts/src/laboratory';
import { api } from '../shared';
export function useLabOperations(
  base: string,
  specialty: string,
  revision: unknown,
  enabled = true,
) {
  const [data, setData] = useState<LabOperationsData | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    intent = useRequestIntent(),
    flight = useRef(false);
  const root = base + '/operations',
    url = useCallback((path = '') => root + path + '?specialty=' + specialty, [root, specialty]);
  const reload = useCallback(async () => {
    try {
      setData(await api(url()));
      setError('');
    } catch (e) {
      setError((e as Error).message);
      throw e;
    }
  }, [url]);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    api(url())
      .then((v) => {
        if (alive) {
          setData(v);
          setError('');
        }
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [url, revision, enabled]);
  const run = async (
    path: string,
    body: Record<string, unknown>,
    method = 'POST',
    keyed = false,
  ) => {
    if (flight.current) return false;
    flight.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const request = intent({ path, body });
      await api(url(path), keyed ? { ...body, requestKey: request.requestKey } : body, method);
      await reload();
      intent.reset();
      setMessage('تم حفظ العملية.');
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };
  return { data, error, busy, message, reload, run };
}
export type LabOps = ReturnType<typeof useLabOperations>;
