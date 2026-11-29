'use client';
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
  if (!rows?.length && !error) return null;
  return (
    <>
      <ErrorBox message={error} />
      <label className="field">
        <span>النموذج الطبي للزيارة الجديدة</span>
        <select
          aria-label="النموذج الطبي للزيارة الجديدة"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="default">النموذج الافتراضي المعتمد</option>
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
