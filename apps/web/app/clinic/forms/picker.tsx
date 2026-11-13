'use client';
import { useEffect, useRef } from 'react';
import { type Api, useLoad, ErrorBox } from '../shared';
export default function MedicalFormPicker({
  api,
  value,
  onChange,
}: {
  api: Api;
  value: string;
  onChange: (v: string) => void;
}) {
  const { value: rows, error } = useLoad<
    { id: string; version: { number: number; template: { name: string } } }[]
  >(api, 'medical-forms/assignments?available=1');
  const initialized = useRef(false),
    touched = useRef(false);
  useEffect(() => {
    if (!rows || initialized.current) return;
    initialized.current = true;
    void api<{ assignmentId: string | null }>('medical-forms/preference')
      .then((p) => {
        if (!touched.current && rows.some((r) => r.id === p.assignmentId))
          onChange(p.assignmentId!);
      })
      .catch(() => {});
  }, [api, rows, onChange]);
  if (!rows?.length && !error) return null;
  return (
    <>
      <ErrorBox message={error} />
      <label className="field">
        <span>النموذج الطبي للزيارة الجديدة</span>
        <select
          aria-label="النموذج الطبي للزيارة الجديدة"
          value={value}
          onChange={(e) => {
            touched.current = true;
            onChange(e.target.value);
          }}
        >
          <option value="">النموذج الطبي العام</option>
          {rows?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.version.template.name} · إصدار {r.version.number}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
