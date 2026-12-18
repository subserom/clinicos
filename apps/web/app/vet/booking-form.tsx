import { useRef, useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import {
  vetPaymentMethods,
  vetVisitTypes,
  type VetBookingDetails,
} from '../../../../packages/contracts/src/vet-appointments';
import { species } from '../../../../packages/contracts/src/vet-animals';
import type { VetBookingMode } from '../../../../packages/contracts/src/vet';
import {
  vetPaymentText,
  vetQueueWords,
  vetVisitTypesText,
} from '../../../../packages/localization/src/vet-appointments';
import { animalText } from '../../../../packages/localization/src/vet-animals';
import {
  today,
  message,
  RecordError,
  request,
  titleOf,
  useData,
  type Animal,
  type Owner,
  type Rows,
} from './records/shared';

export type VetLocale = 'ar' | 'en';
export const queueText = (locale: VetLocale, id: keyof typeof vetQueueWords) =>
  vetQueueWords[id][locale === 'ar' ? 0 : 1];
export type VetDoctor = { id: string; name: string };

type Draft = {
  key: string;
  existing?: Animal;
  name: string;
  tag: string;
  species: (typeof species)[number];
  details: VetBookingDetails;
};
type SelectedOwner = Pick<Owner, 'id' | 'fullName' | 'phone'>;
const blank = (day: string): Draft => ({
  key: crypto.randomUUID(),
  name: '',
  tag: '',
  species: 'cat',
  details: {
    day,
    time: null,
    doctorId: null,
    visitType: 'initial',
    priority: 'normal',
    fee: 0,
    paymentMethod: 'unpaid',
    notes: '',
  },
});

export function BookingDetailsFields({
  value,
  doctors,
  mode,
  locale,
  change,
}: {
  value: VetBookingDetails;
  doctors: VetDoctor[];
  mode: VetBookingMode;
  locale: VetLocale;
  change: (value: VetBookingDetails) => void;
}) {
  const t = (id: keyof typeof vetQueueWords) => queueText(locale, id);
  const index = locale === 'ar' ? 0 : 1;
  const [timed, setTimed] = useState(!!value.time || mode === 'timed');
  return (
    <div className="vet-fields">
      <label className="field">
        <span>{t('date')}</span>
        <input
          type="date"
          min={today()}
          required
          value={value.day}
          onChange={(e) => change({ ...value, day: e.target.value })}
        />
      </label>
      {mode === 'both' && (
        <label className="field">
          <span>{t('bookingMode')}</span>
          <select
            value={timed ? 'timed' : 'sequence'}
            onChange={(e) => {
              setTimed(e.target.value === 'timed');
              if (e.target.value === 'sequence') change({ ...value, time: null });
            }}
          >
            <option value="sequence">{t('sequence')}</option>
            <option value="timed">{t('timed')}</option>
          </select>
        </label>
      )}
      {mode !== 'sequence' && timed && (
        <label className="field">
          <span>{t('time')}</span>
          <input
            type="time"
            required
            value={value.time ?? ''}
            onChange={(e) => change({ ...value, time: e.target.value || null })}
          />
        </label>
      )}
      <label className="field">
        <span>{t('doctor')}</span>
        <select
          value={value.doctorId ?? ''}
          onChange={(e) => change({ ...value, doctorId: e.target.value || null })}
        >
          <option value="">{t('selectDoctor')}</option>
          {doctors.map((doctor) => (
            <option key={doctor.id} value={doctor.id}>
              {doctor.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('type')}</span>
        <select
          value={value.visitType}
          onChange={(e) => {
            const visitType = vetVisitTypes.find((id) => id === e.target.value);
            if (visitType) change({ ...value, visitType });
          }}
        >
          {vetVisitTypes.map((id) => (
            <option key={id} value={id}>
              {vetVisitTypesText[id][index]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('priority')}</span>
        <select
          value={value.priority}
          onChange={(e) => {
            const priority = (['normal', 'urgent', 'emergency'] as const).find(
              (id) => id === e.target.value,
            );
            if (priority) change({ ...value, priority });
          }}
        >
          {(['normal', 'urgent', 'emergency'] as const).map((id) => (
            <option key={id} value={id}>
              {t(id)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('fee')}</span>
        <input
          type="number"
          min={0}
          max={1000000000}
          step={1}
          value={value.fee ?? ''}
          onChange={(e) =>
            change({ ...value, fee: e.target.value === '' ? undefined : Number(e.target.value) })
          }
        />
      </label>
      <label className="field">
        <span>{t('payment')}</span>
        <select
          value={value.paymentMethod}
          onChange={(e) => {
            const paymentMethod = vetPaymentMethods.find((id) => id === e.target.value);
            if (paymentMethod) change({ ...value, paymentMethod });
          }}
        >
          {vetPaymentMethods.map((id) => (
            <option key={id} value={id}>
              {vetPaymentText[id][index]}
            </option>
          ))}
        </select>
      </label>
      <label className="field vet-booking-notes">
        <span>{t('notes')}</span>
        <textarea
          rows={1}
          dir="auto"
          maxLength={1000}
          value={value.notes}
          onChange={(e) => change({ ...value, notes: e.target.value })}
        />
      </label>
    </div>
  );
}

export default function VetBookingForm({
  base,
  day,
  doctors,
  mode,
  locale,
  onSave,
  canRegister,
}: {
  base: string;
  day: string;
  doctors: VetDoctor[];
  mode: VetBookingMode;
  locale: VetLocale;
  onSave: (day: string) => void;
  canRegister: boolean;
}) {
  const t = (id: keyof typeof vetQueueWords) => queueText(locale, id);
  const animal = (id: string) => animalText(locale, id);
  const [query, setQuery] = useState('');
  const [owner, setOwner] = useState<SelectedOwner>();
  const [newOwner, setNewOwner] = useState(false);
  const [fullName, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [items, setItems] = useState<Draft[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>();
  const [wrongOwner, setWrongOwner] = useState(false);
  const pending = useRef<{ fingerprint: string; key: string }>(null);
  const search = new URLSearchParams({ q: query.trim(), status: 'active' });
  const ownerMatches = useData<Rows<Owner>>(
    query.trim().length >= 2 && !newOwner ? base + '/records/owners?' + search : '',
    0,
    220,
  );
  const animalMatches = useData<Rows<Animal>>(
    query.trim().length >= 2 && !newOwner ? base + '/records/animals?' + search : '',
    0,
    220,
  );

  function selectOwner(next: SelectedOwner) {
    if (owner?.id !== next.id) setItems([]);
    setOwner(next);
    setWrongOwner(false);
    setSaved(false);
  }

  function selectAnimal(next: Animal) {
    if (owner && owner.id !== next.owner.id && items.length) {
      setWrongOwner(true);
      return;
    }
    setOwner(next.owner);
    setSaved(false);
    setWrongOwner(false);
    setItems((current) =>
      current.some((item) => item.existing?.id === next.id) || current.length >= 12
        ? current
        : [...current, { ...blank(day), existing: next }],
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || (!owner && !newOwner) || !items.length) return;
    const data = {
      owner: newOwner ? { fullName, phone, confirmDuplicate } : owner?.id,
      items: items.map((item) =>
        item.existing
          ? { kind: 'existing', animalId: item.existing.id, details: item.details }
          : {
              kind: 'new',
              animal: { animalName: item.name, tagNumber: item.tag, species: item.species },
              details: item.details,
            },
      ),
    };
    const fingerprint = JSON.stringify(data);
    if (pending.current?.fingerprint !== fingerprint)
      pending.current = { fingerprint, key: crypto.randomUUID() };
    setSaving(true);
    setError(undefined);
    setSaved(false);
    try {
      await request(base + '/appointments', 'POST', { ...data, requestKey: pending.current.key });
      onSave(items[0].details.day);
      setItems([]);
      setOwner(undefined);
      setQuery('');
      setName('');
      setPhone('');
      setConfirmDuplicate(false);
      setNewOwner(false);
      setSaved(true);
      pending.current = null;
    } catch (failure) {
      setError(failure);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="clinic-card ui-card reception-booking reception-form">
      <h2>{t('booking')}</h2>
      <form className="ui-form" onSubmit={save}>
        <fieldset className="ui-form" disabled={saving}>
          {canRegister && (
            <div className="actions">
              <button
                type="button"
                className="ui-button secondary"
                aria-pressed={!newOwner}
                onClick={() => {
                  setNewOwner(false);
                  setItems([]);
                  setError(undefined);
                  setSaved(false);
                }}
              >
                {t('existingOwner')}
              </button>
              <button
                type="button"
                className="ui-button secondary"
                aria-pressed={newOwner}
                onClick={() => {
                  setNewOwner(true);
                  setOwner(undefined);
                  setItems([blank(day)]);
                  setError(undefined);
                  setSaved(false);
                }}
              >
                {t('newOwner')}
              </button>
            </div>
          )}
          {newOwner ? (
            <div className="vet-fields">
              <label className="field">
                <span>{animal('fullName')}</span>
                <input
                  required
                  minLength={2}
                  maxLength={160}
                  dir="auto"
                  value={fullName}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="field">
                <span>{animal('phone')}</span>
                <input
                  required
                  type="tel"
                  maxLength={45}
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
            </div>
          ) : (
            <>
              <label className="field">
                <span>{t('search')}</span>
                <input
                  type="search"
                  maxLength={120}
                  dir="auto"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              {(ownerMatches?.error || animalMatches?.error) && (
                <p role="alert">{animal('error')}</p>
              )}
              {(ownerMatches?.data || animalMatches?.data) && (
                <div className="vet-booking-matches">
                  {ownerMatches?.data?.rows.map((match) => (
                    <button
                      key={match.id}
                      type="button"
                      className="text-button"
                      onClick={() => selectOwner(match)}
                    >
                      {match.fullName} · <bdi>{match.phone}</bdi>
                    </button>
                  ))}
                  {animalMatches?.data?.rows.map((match) => (
                    <button
                      key={match.id}
                      type="button"
                      className="text-button"
                      onClick={() => selectAnimal(match)}
                    >
                      {titleOf(match)} · {match.owner.fullName} · <bdi>{match.animalNumber}</bdi>
                    </button>
                  ))}
                  {ownerMatches?.data?.rows.length === 0 &&
                    animalMatches?.data?.rows.length === 0 && <p>{t('noMatches')}</p>}
                </div>
              )}
              {owner && (
                <p>
                  <strong>{owner.fullName}</strong> · <bdi>{owner.phone}</bdi>
                </p>
              )}
            </>
          )}
          {wrongOwner && <p role="alert">{t('sameOwner')}</p>}
          {items.map((item, index) => {
            const change = (next: Draft) =>
              setItems((current) => current.map((row) => (row.key === item.key ? next : row)));
            return (
              <fieldset className="ui-form vet-booking-item" key={item.key}>
                <legend>
                  {item.existing ? titleOf(item.existing) : t('animal') + ' ' + (index + 1)}
                </legend>
                {!item.existing && (
                  <div className="vet-fields">
                    <label className="field">
                      <span>{animal('animalName')}</span>
                      <input
                        dir="auto"
                        maxLength={120}
                        value={item.name}
                        onChange={(e) => change({ ...item, name: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span>{animal('tagNumber')}</span>
                      <input
                        dir="auto"
                        maxLength={120}
                        value={item.tag}
                        onChange={(e) => change({ ...item, tag: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      <span>{animal('species')}</span>
                      <select
                        value={item.species}
                        onChange={(e) => {
                          const kind = species.find((key) => key === e.target.value);
                          if (kind) change({ ...item, species: kind });
                        }}
                      >
                        {species
                          .filter((key) => key !== 'other')
                          .map((key) => (
                            <option key={key} value={key}>
                              {animal(key)}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                )}
                <BookingDetailsFields
                  value={item.details}
                  doctors={doctors}
                  mode={mode}
                  locale={locale}
                  change={(details) => change({ ...item, details })}
                />
                <button
                  className="text-button"
                  type="button"
                  onClick={() => setItems((rows) => rows.filter((row) => row.key !== item.key))}
                >
                  <X size={16} aria-hidden="true" /> {t('remove')}
                </button>
              </fieldset>
            );
          })}
          {canRegister && (newOwner || owner) && (
            <button
              className="ui-button secondary"
              disabled={items.length >= 12}
              type="button"
              onClick={() => setItems((rows) => [...rows, blank(day)])}
            >
              <Plus size={17} aria-hidden="true" /> {t('addAnimal')}
            </button>
          )}
          {error instanceof RecordError && error.matches.length > 0 && (
            <>
              <ul>
                {error.matches.map((match) => (
                  <li key={match.id}>
                    {match.fullName} · <bdi>{match.ownerNumber}</bdi>
                  </li>
                ))}
              </ul>
              <label className="vet-template-checkbox">
                <input
                  type="checkbox"
                  checked={confirmDuplicate}
                  onChange={(e) => setConfirmDuplicate(e.target.checked)}
                />
                {t('sharedPhone')}
              </label>
            </>
          )}
          {!!error && (
            <p role="alert" className="notice">
              {message(error, animal)}
            </p>
          )}
          {saved && <p role="status">{t('saved')}</p>}
          <button className="ui-button primary" disabled={!items.length || (!owner && !newOwner)}>
            {t('save')}
          </button>
        </fieldset>
      </form>
    </section>
  );
}
