'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MedicalValues } from '../../../../packages/contracts/src/medical-forms';
import { describeError, type Api, type Draft, type Visit } from './shared';

export function useWorkbenchDraft(api: Api, visit: Visit) {
  const initial: Draft = {
    reason: visit.reason,
    examination: visit.examination,
    diagnosis: visit.diagnosis,
    plan: visit.plan,
    prescription: visit.prescription,
    followUpPeriod: visit.followUpPeriod,
    followUpDay: visit.followUpDay,
    materials: visit.materials.map(({ itemId, quantity }) => ({ itemId, quantity })),
  };
  const [draft, setDraft] = useState(initial);
  const [answers, setAnswers] = useState<MedicalValues>();
  const [status, setStatus] = useState<'saved' | 'pending' | 'saving' | 'error'>('saved');
  const [error, setError] = useState('');
  const current = useRef({
    draft: initial,
    answers: undefined as MedicalValues | undefined,
    version: visit.version,
    changed: 0,
    saved: 0,
    completed: !!visit.completedAt,
  });
  const chain = useRef<Promise<void>>(Promise.resolve());
  const { id } = visit;
  const save = useCallback(() => {
    const job = chain.current
      .catch(() => {})
      .then(async () => {
        const state = current.current;
        while (!state.completed && state.changed !== state.saved) {
          const sequence = state.changed;
          setStatus('saving');
          setError('');
          try {
            const saved = await api<{ version: number }>(
              `visits/${id}`,
              {
                ...state.draft,
                formAnswers: state.answers,
                version: state.version,
              },
              'PATCH',
            );
            state.version = saved.version;
            state.saved = sequence;
          } catch (cause) {
            setError(describeError(cause));
            setStatus('error');
            throw cause;
          }
        }
        setStatus('saved');
      });
    chain.current = job;
    return job;
  }, [api, id]);

  useEffect(() => {
    if (current.current.changed === current.current.saved) return;
    const timer = setTimeout(() => void save().catch(() => {}), 1000);
    return () => clearTimeout(timer);
  }, [draft, answers, save]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (current.current.changed === current.current.saved) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    current.current.draft = { ...current.current.draft, [key]: value };
    current.current.changed++;
    setDraft(current.current.draft);
    setStatus('pending');
  }
  function changeAnswers(value: MedicalValues) {
    current.current.answers = value;
    current.current.changed++;
    setAnswers(value);
    setStatus('pending');
  }
  return { draft, answers, status, error, current, save, change, changeAnswers };
}
