'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bird, Cat, Dog, PawPrint } from 'lucide-react';
import { animalAge, breedsFor, species } from '../../../../../packages/contracts/src/vet-animals';
import { animalText } from '../../../../../packages/localization/src/vet-animals';

export type T = (key: string) => string;
export type Owner = {
  id: string;
  fullName: string;
  ownerNumber: string;
  phone: string;
  status: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  address: string;
  city: string;
  governorate: string;
  whatsappNumber: string;
  alternatePhone: string;
  preferredContactMethod: string;
  notes: string;
  _count: { animals: number };
  animals: Animal[];
  more: boolean;
};
export type Weight = {
  id: string;
  weight: string;
  unit: string;
  grams: string;
  measurementDate: string;
  notes: string;
  correctionOfId: string | null;
};
export type Animal = {
  id: string;
  animalName: string;
  animalNumber: string;
  species: (typeof species)[number];
  customSpecies: string;
  breed: string;
  customBreed: string;
  sex: string;
  dateOfBirth: string | null;
  estimatedAge: number | null;
  estimatedAgeUnit: string | null;
  ageReferenceDate: string | null;
  color: string;
  distinguishingMarks: string;
  microchipNumber: string | null;
  tagNumber: string;
  passportNumber: string;
  owner: Owner;
  status: string;
  version: number;
  weights?: Weight[];
  medical?: Record<string, string>;
  profileImageId: string | null;
  deathDate: string | null;
  deathCause: string;
  deathNotes: string;
  deathRecordedBy: string | null;
};
export type Records = {
  base: string;
  locale: 'ar' | 'en';
  t: T;
  can: (key: string) => boolean;
  reload: () => void;
};
export type Rows<T> = { rows: T[]; more: boolean };
const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Baghdad',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const today = () => dayFormat.format(new Date());
export const titleOf = (a: Animal) => a.animalName || a.tagNumber || a.animalNumber;
export const breedOf = (a: Animal, t: T) => a.customBreed || t(a.breed);
const dateOptions = { dateStyle: 'medium', timeZone: 'Asia/Baghdad' } as const;
const dateFormats = {
  ar: new Intl.DateTimeFormat('ar-IQ', dateOptions),
  en: new Intl.DateTimeFormat('en', dateOptions),
};
export function dateLabel(value: string, locale: string) {
  const formatter = dateFormats[locale === 'ar' ? 'ar' : 'en'];
  return formatter.format(new Date(value.length === 10 ? value + 'T12:00:00Z' : value));
}
export function ageLabel(a: Animal, locale: 'ar' | 'en') {
  return (
    animalAge(a)
      .map(({ value, unit }) =>
        new Intl.NumberFormat(locale, {
          style: 'unit',
          unit: unit.slice(0, -1),
          unitDisplay: 'long',
        }).format(value),
      )
      .join(locale === 'ar' ? ' و' : ', ') || animalText(locale, 'unknown')
  );
}
export function avatarPath(base: string, a: Animal) {
  return '/api/' + base + '/animals/' + a.id + '/attachments/' + a.profileImageId + '?avatar=1';
}
export function Avatar({ base, animal, t }: { base: string; animal: Animal; t: T }) {
  const [broken, setBroken] = useState('');
  const Icon =
    animal.species === 'dog'
      ? Dog
      : animal.species === 'cat'
        ? Cat
        : animal.species === 'bird'
          ? Bird
          : PawPrint;
  return (
    <span className="vet-avatar">
      {animal.profileImageId && broken !== animal.profileImageId ? (
        <img
          src={avatarPath(base, animal)}
          alt={t('avatarAlt')}
          loading="lazy"
          onError={() => setBroken(animal.profileImageId!)}
        />
      ) : (
        <Icon aria-hidden="true" />
      )}
    </span>
  );
}
export class RecordError extends Error {
  constructor(
    public status: number,
    public matches: Owner[] = [],
  ) {
    super('Record request failed');
  }
}
export async function request<T>(
  path: string,
  method = 'GET',
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch('/api/' + path, {
    method,
    cache: 'no-store',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
      : AbortSignal.timeout(20000),
    ...(data === undefined
      ? {}
      : {
          headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
          body: JSON.stringify(data),
        }),
    ...(method === 'DELETE'
      ? { headers: { 'X-Clinicos-CSRF': '1', 'Content-Type': 'application/json' }, body: '{}' }
      : {}),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new RecordError(response.status, error.matches);
  }
  return response.json();
}
export function message(error: unknown, t: T) {
  return t(
    error instanceof RecordError
      ? { 400: 'invalid', 403: 'denied', 409: error.matches.length ? 'duplicate' : 'stale' }[
          error.status
        ] || 'error'
      : 'error',
  );
}
export function useData<T>(path: string, revision = 0, delay = 0) {
  const [result, set] = useState<{ key: string; path: string; data?: T; error?: unknown }>();
  const key = path + ':' + revision;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const timeout = setTimeout(
      () =>
        void request<T>(path, 'GET', undefined, controller.signal)
          .then((data) => {
            if (!controller.signal.aborted) set({ key, path, data });
          })
          .catch((error) => {
            if (!controller.signal.aborted) set({ key, path, error });
          }),
      delay,
    );
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [path, key, delay]);
  return result?.key === key || (result?.path === path && result?.data) ? result : undefined;
}
export function Field({
  name,
  t,
  value = '',
  type = 'text',
  required = false,
}: {
  name: string;
  t: T;
  value?: string | number | null;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="field">
      <span>{t(name)}</span>
      <input
        name={name}
        dir={type === 'tel' ? 'ltr' : 'auto'}
        defaultValue={value ?? ''}
        type={type}
        required={required}
        max={type === 'date' ? today() : undefined}
        min={type === 'number' ? 0 : undefined}
      />
    </label>
  );
}
export function Choice({
  t,
  name,
  options,
  value = '',
  onChange,
  empty,
}: {
  t: T;
  name: string;
  options: readonly string[];
  value?: string;
  onChange?: (v: string) => void;
  empty?: string;
}) {
  return (
    <label className="field">
      <span>{t(name)}</span>
      <select
        name={name}
        aria-label={t(name)}
        defaultValue={value}
        onChange={onChange ? (e) => onChange(e.target.value) : undefined}
      >
        {empty && <option value="">{t(empty)}</option>}
        {options.map((key) => (
          <option key={key} value={key}>
            {t(key)}
          </option>
        ))}
      </select>
    </label>
  );
}
export const ownerFields = [
  'fullName',
  'phone',
  'alternatePhone',
  'whatsappNumber',
  'governorate',
  'city',
  'address',
  'notes',
] as const;
export function OwnerFields({ t, owner, quick = false }: { t: T; owner?: Owner; quick?: boolean }) {
  return (
    <div className="vet-fields">
      {ownerFields.slice(0, 2).map((name) => (
        <Field
          key={name}
          name={name}
          t={t}
          value={owner?.[name]}
          required
          type={name === 'phone' ? 'tel' : 'text'}
        />
      ))}
      {!quick && (
        <>
          {ownerFields
            .slice(2)
            .filter((name) => name !== 'notes')
            .map((name) => (
              <Field
                key={name}
                name={name}
                t={t}
                value={owner?.[name]}
                type={['alternatePhone', 'whatsappNumber'].includes(name) ? 'tel' : 'text'}
              />
            ))}
          <Choice
            t={t}
            name="preferredContactMethod"
            options={['phone', 'whatsappNumber', 'sms']}
            value={
              owner?.preferredContactMethod === 'whatsapp'
                ? 'whatsappNumber'
                : owner?.preferredContactMethod || 'phone'
            }
          />
          <label className="field">
            <span>{t('notes')}</span>
            <textarea name="notes" defaultValue={owner?.notes} rows={1} />
          </label>
        </>
      )}
    </div>
  );
}
export function ownerValues(form: FormData, confirmDuplicate: boolean) {
  const preference = form.get('preferredContactMethod');
  return {
    ...Object.fromEntries(ownerFields.map((key) => [key, String(form.get(key) || '')])),
    preferredContactMethod: preference === 'whatsappNumber' ? 'whatsapp' : preference || 'phone',
    confirmDuplicate,
  };
}
export const animalFields = [
  'animalName',
  'species',
  'customSpecies',
  'breed',
  'customBreed',
  'sex',
  'color',
  'distinguishingMarks',
  'microchipNumber',
  'tagNumber',
  'passportNumber',
] as const;
export function AnimalFields({ t, animal }: { t: T; animal?: Animal }) {
  const [kind, setKind] = useState<(typeof species)[number]>(animal?.species || 'dog');
  const [breed, setBreed] = useState(animal?.breed || 'unknown');
  const [filter, setFilter] = useState('');
  const [age, setAge] = useState(
    animal?.dateOfBirth ? 'dateOfBirth' : animal?.estimatedAge != null ? 'estimatedAge' : 'unknown',
  );
  const options = breedsFor(kind).filter(
    (item) =>
      item === breed ||
      ['unknown', 'custom', 'mixed'].includes(item) ||
      t(item).toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <>
      <div className="vet-fields">
        <Field name="animalName" t={t} value={animal?.animalName} />
        <Field name="tagNumber" t={t} value={animal?.tagNumber} />
        <Choice
          name="species"
          t={t}
          options={species}
          value={kind}
          onChange={(value) => {
            setKind(value as typeof kind);
            setBreed('unknown');
            setFilter('');
          }}
        />
        {kind === 'other' && (
          <Field name="customSpecies" t={t} value={animal?.customSpecies} required />
        )}
        <label className="field">
          <span>
            {t('search')} · {t('breed')}
          </span>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} />
        </label>
        <label className="field">
          <span>{t('breed')}</span>
          <select
            name="breed"
            aria-label={t('breed')}
            value={breed}
            onChange={(e) => setBreed(e.target.value)}
          >
            {options.map((stem) => (
              <option key={stem} value={stem}>
                {t(stem)}
              </option>
            ))}
          </select>
        </label>
        {breed === 'custom' && (
          <Field name="customBreed" t={t} value={animal?.customBreed} required />
        )}
        <Choice
          name="sex"
          t={t}
          options={['unknown', 'male', 'female']}
          value={animal?.sex || 'unknown'}
        />
        <Choice
          name="age"
          t={t}
          options={['unknown', 'dateOfBirth', 'estimatedAge']}
          value={age}
          onChange={setAge}
        />
        {age === 'dateOfBirth' && (
          <Field name="dateOfBirth" t={t} value={animal?.dateOfBirth} type="date" required />
        )}
        {age === 'estimatedAge' && (
          <>
            <Field name="estimatedAge" t={t} value={animal?.estimatedAge} type="number" required />
            <Choice
              name="estimatedAgeUnit"
              t={t}
              value={animal?.estimatedAgeUnit || 'months'}
              options={['days', 'weeks', 'months', 'years']}
            />
            <Field
              name="ageReferenceDate"
              t={t}
              value={animal?.ageReferenceDate || today()}
              type="date"
              required
            />
          </>
        )}
      </div>
      <details>
        <summary>{t('additional')}</summary>
        <div className="vet-fields">
          {(['color', 'distinguishingMarks', 'microchipNumber', 'passportNumber'] as const).map(
            (name) => (
              <Field key={name} name={name} t={t} value={animal?.[name]} />
            ),
          )}
        </div>
      </details>
    </>
  );
}
export function animalValues(f: FormData) {
  return {
    ...Object.fromEntries(animalFields.map((key) => [key, String(f.get(key) || '')])),
    dateOfBirth: f.get('dateOfBirth') || null,
    estimatedAge: f.has('estimatedAge') ? Number(f.get('estimatedAge')) : null,
    estimatedAgeUnit: f.get('estimatedAgeUnit') || null,
    ageReferenceDate: f.get('ageReferenceDate') || null,
  };
}
export function Pages({
  page,
  more,
  set,
  t,
}: {
  page: number;
  more: boolean;
  set: (n: number) => void;
  t: T;
}) {
  return (
    (page > 1 || more) && (
      <div className="actions">
        <button
          type="button"
          className="ui-button secondary"
          disabled={page <= 1}
          onClick={() => set(page - 1)}
        >
          {t('previous')}
        </button>
        <button
          type="button"
          className="ui-button secondary"
          disabled={!more}
          onClick={() => set(page + 1)}
        >
          {t('next')}
        </button>
      </div>
    )
  );
}
export function Dialog({
  title,
  close,
  t,
  children,
}: {
  title: string;
  close: () => void;
  t: T;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} className="ui-dialog vet-record-dialog" aria-label={title} onCancel={close}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="ui-button secondary" onClick={close}>
          {t('cancel')}
        </button>
      </header>
      {children}
    </dialog>
  );
}
