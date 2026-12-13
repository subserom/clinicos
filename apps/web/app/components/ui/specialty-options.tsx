'use client';
import { useId, type InputHTMLAttributes } from 'react';
import { specialtyTemplates } from '../../../../../packages/contracts/src/specialty-templates';
import { en, type TranslationKey } from '../../../../../packages/localization/src';

export default function SpecialtyOptions({
  label = 'الاختصاص',
  english = false,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label?: string; english?: boolean }) {
  const list = useId();
  return (
    <label className="field">
      <span>{label}</span>
      <input dir="auto" list={list} maxLength={120} {...props} />
      <datalist id={list}>
        {specialtyTemplates.map(({ code, name }) => (
          <option
            key={code}
            value={code}
            label={(english ? en[code as TranslationKey] : undefined) || name}
          />
        ))}
      </datalist>
    </label>
  );
}
