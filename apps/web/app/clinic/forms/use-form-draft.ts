'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  MedicalValues,
  MedicalFormDefinition,
} from '../../../../../packages/contracts/src/medical-forms';
import { sameValues } from './template-tools';
import { type Api, describeError } from '../shared';
export type FormDocument = {
  tracking?: import('../../../../../packages/contracts/src/specialty-tracking').SpecialtyTracking;
  growthHistory?: import('../../../../../packages/contracts/src/specialty-fields').GrowthValue;
  form: {
    templateId: string;
    definitionSnapshot: MedicalFormDefinition;
    values: MedicalValues;
    revision: number;
  };
  visitVersion: number;
  completed: boolean;
  attachments: { id: string; filename: string; mime?: string; url?: string }[];
};
export function useFormDraft(
  api: Api,
  visitId: string,
  readonly: boolean,
  visitVersion: number | undefined,
  onSaved: () => void | Promise<void>,
  onDirtyChange?: (v: boolean) => void,
) {
  const [data, setData] = useState<FormDocument>(),
    [values, setValues] = useState<MedicalValues>({}),
    [status, setStatus] = useState('loading'),
    [cycle, setCycle] = useState(0),
    [error, setError] = useState(''),
    [recovered, setRecovered] = useState(false),
    [remote, setRemote] = useState<FormDocument>();
  const edits = useRef(0);
  const dirty = useRef(false),
    running = useRef(false),
    latest = useRef(values),
    document = useRef(data),
    currentVersion = useRef(visitVersion),
    callbacks = useRef({ onSaved, onDirtyChange });
  currentVersion.current = visitVersion;
  callbacks.current = { onSaved, onDirtyChange };
  const mark = (v: boolean) => {
    dirty.current = v;
    callbacks.current.onDirtyChange?.(v);
  };
  const marker = 'clinicos-pending-form:' + visitId;
  const load = useCallback(async () => {
    try {
      if (sessionStorage.getItem(marker)) setRecovered(true);
    } catch {}
    const sequence = edits.current;
    setStatus('loading');
    try {
      const d = await api<FormDocument>(`visits/${visitId}/medical-form`);
      if (sequence !== edits.current) return;
      document.current = d;
      setData(d);
      latest.current = d.form.values;
      setValues(d.form.values);
      mark(false);
      try {
        sessionStorage.removeItem(marker);
      } catch {}
      setRemote(undefined);
      setError('');
      setStatus('saved');
    } catch (e) {
      setError(describeError(e));
      setStatus('error');
    }
  }, [api, visitId]);
  useEffect(() => {
    mark(!readonly);
    void load();
  }, [load]);
  useEffect(() => {
    if (
      !dirty.current &&
      document.current &&
      visitVersion !== undefined &&
      document.current.visitVersion !== visitVersion
    )
      void load();
  }, [visitVersion, load]);
  const save = useCallback(async () => {
    if (running.current || !document.current || readonly || !dirty.current) return;
    running.current = true;
    setStatus('saving');
    setError('');
    const sequence = edits.current;
    const acknowledge = async (r: FormDocument) => {
      document.current = r;
      setData(r);
      if (edits.current !== sequence) {
        setStatus('pending');
        return;
      }
      await callbacks.current.onSaved();
      if (edits.current !== sequence) {
        setStatus('pending');
        return;
      }
      mark(false);
      try {
        sessionStorage.removeItem(marker);
      } catch {}
      setStatus('saved');
    };
    const d = document.current,
      payload = latest.current;
    try {
      const r = await api<{ form: FormDocument['form']; visitVersion: number }>(
        `visits/${visitId}/medical-form`,
        {
          revision: d.form.revision,
          visitVersion: Math.max(currentVersion.current ?? 0, d.visitVersion),
          values: payload,
        },
        'PATCH',
      );
      await acknowledge({ ...d, ...r });
    } catch (e) {
      setStatus((e as { status?: number }).status === 409 ? 'conflict' : 'error');
      setError(describeError(e));
      if ((e as { status?: number }).status === 409) {
        try {
          const r = await api<FormDocument>(`visits/${visitId}/medical-form`);
          if (
            sameValues(r.form.values, payload) &&
            r.form.revision > d.form.revision &&
            !r.completed
          )
            await acknowledge(r);
          else setRemote(r);
        } catch {}
      }
    } finally {
      running.current = false;
      setCycle((v) => v + 1);
    }
  }, [api, visitId, readonly]);
  useEffect(() => {
    if (status !== 'pending') return;
    const timer = setTimeout(() => void save(), 900);
    return () => clearTimeout(timer);
  }, [status, values, save, data, cycle]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  return {
    data,
    recovered,
    values,
    status,
    error,
    remote,
    load,
    save,
    change: (v: MedicalValues) => {
      try {
        sessionStorage.setItem(marker, '1');
      } catch {}
      edits.current++;
      latest.current = v;
      setValues(v);
      mark(true);
      setStatus('pending');
    },
    acceptRemote: () => {
      if (window.confirm('إلغاء التعديلات المعلقة وفتح آخر مسودة أكد الخادم حفظها؟'))
        void load().then(() => callbacks.current.onSaved());
    },
  };
}
