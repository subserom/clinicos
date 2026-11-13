'use client';
import { useRef } from 'react';
import { stableJson } from '../../../../packages/contracts/src/clinical-documents';
/** Retain the key across retries, including a lost acknowledgement, until the payload changes. */
export function useDocumentIntent() {
  const last = useRef({ hash: '', key: '' });
  return <T>(data: T) => {
    const hash = stableJson(data);
    if (last.current.hash !== hash) last.current = { hash, key: crypto.randomUUID() };
    return { ...data, requestKey: last.current.key };
  };
}
