import { useCallback, useEffect, useRef, useState } from 'react';
import type { MedicalValues } from '../../../../packages/contracts/src/medical-forms';
import type { VetVisitDocument } from '../../../../packages/contracts/src/vet-visits';
import { request } from './records/shared';

export function useVetVisitDraft(path: string, visit: VetVisitDocument) {
  const [answers, setAnswers] = useState(visit.answers);
  const [version, setVersion] = useState(visit.version);
  const [status, setStatus] = useState<'saved' | 'pending' | 'saving' | 'error'>('saved');
  const [error, setError] = useState<unknown>();
  const latest = useRef({ answers, version, edited: 0, saved: 0, key: '' });
  const pending = useRef<Promise<void>>(Promise.resolve());
  const inFlight = useRef<{
    answers: MedicalValues;
    version: number;
    requestKey: string;
    edit: number;
  }>(null);

  const flush = useCallback(() => {
    const job = pending.current
      .catch(() => {})
      .then(async () => {
        const state = latest.current;
        while (state.edited !== state.saved) {
          const sent = inFlight.current ?? {
            answers: state.answers,
            version: state.version,
            requestKey: state.key,
            edit: state.edited,
          };
          inFlight.current = sent;
          setStatus('saving');
          setError(undefined);
          try {
            const saved = await request<{ version: number }>(path, 'PATCH', {
              answers: sent.answers,
              version: sent.version,
              requestKey: sent.requestKey,
            });
            state.version = saved.version;
            state.saved = sent.edit;
            inFlight.current = null;
            setVersion(saved.version);
          } catch (failure) {
            setStatus('error');
            setError(failure);
            throw failure;
          }
        }
        setStatus('saved');
        return state.version;
      });
    pending.current = job.then(
      () => {},
      () => {},
    );
    return job;
  }, [path]);

  useEffect(() => {
    if (latest.current.edited === latest.current.saved) return;
    const id = setTimeout(() => void flush().catch(() => {}), 700);
    return () => clearTimeout(id);
  }, [answers, flush]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (latest.current.edited !== latest.current.saved) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  function change(next: MedicalValues) {
    latest.current.answers = next;
    latest.current.edited++;
    latest.current.key = crypto.randomUUID();
    setAnswers(next);
    setStatus('pending');
  }

  function useVersion(next: number) {
    latest.current.version = next;
    setVersion(next);
  }

  return { answers, version, status, error, change, flush, useVersion };
}
