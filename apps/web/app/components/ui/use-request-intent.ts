'use client';
import { useRef } from 'react';
import { stableJson } from '../../../../../packages/contracts/src/clinical-documents';
/** Preserve an idempotency key until the actual payload changes or is confirmed. */
export function useRequestIntent() {
  const last = useRef({ hash: '', key: '' });
  const make = <T>(data: T) => {
    const hash = stableJson(data);
    if (last.current.hash !== hash) last.current = { hash, key: crypto.randomUUID() };
    return { ...data, requestKey: last.current.key };
  };
  make.reset = () => {
    last.current = { hash: '', key: '' };
  };
  return make;
}
