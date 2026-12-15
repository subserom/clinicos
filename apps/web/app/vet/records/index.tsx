'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { animalText } from '../../../../../packages/localization/src/vet-animals';
import { species, vetAnimalStatus } from '../../../../../packages/contracts/src/vet-animals';
import { vetQueueWords } from '../../../../../packages/localization/src/vet-appointments';
import {
  ageLabel,
  animalValues,
  AnimalFields,
  Avatar,
  breedOf,
  dateLabel,
  Dialog,
  message,
  OwnerFields,
  ownerValues,
  Pages,
  RecordError,
  request,
  titleOf,
  useData,
  type Animal,
  type Owner,
  type Records,
  type Rows,
} from './shared';
import AnimalProfile from './profile';
import { VetPreventionSummary } from '../prevention';
import { vetFinanceText } from '../../../../../packages/localization/src/vet-finance';
import { vetFarmText } from '../../../../../packages/localization/src/vet-farms';
import { vetSurgeryText } from '../../../../../packages/localization/src/vet-surgery';
import './records.css';

type Modal =
  | { kind: 'owner'; owner?: Owner }
  | { kind: 'animal'; owner?: Owner; animal?: Animal }
  | { kind: 'transfer'; animal: Animal };
type Selection = { kind: 'owner' | 'animal'; id: string; page?: number; scroll?: number };

function changeOwnerArchive(base: string, owner: Owner) {
  return request(base + '/owners/' + owner.id, 'PATCH', {
    version: owner.version,
    archived: owner.status !== 'archived',
  });
}

export default function VetRecords({
  base,
  locale,
  permissions,
  initial,
  appointmentsHref,
  preventionHref,
  surgeryHref,
  farmsHref,
  financeHref,
}: {
  base: string;
  locale: 'ar' | 'en';
  permissions: string[];
  initial?: Pick<Selection, 'kind' | 'id'>;
  appointmentsHref?: string;
  preventionHref?: string;
  surgeryHref?: string;
  farmsHref?: string;
  financeHref?: string;
}) {
  const [tab, setTab] = useState<'owners' | 'animals'>('owners');
  const [q, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [selection, setSelection] = useState<Selection[]>(initial ? [initial] : []);
  const [modal, setModal] = useState<Modal>();
  const [revision, setRevision] = useState(0);
  const [actingOn, setActingOn] = useState<string>();
  const [actionError, setActionError] = useState<unknown>();
  const t = (key: string) => animalText(locale, key),
    can = (key: string) => permissions.includes('vet.' + key);
  const props = { base, locale, t, can, reload: () => setRevision((n) => n + 1) };
  const selected = selection.at(-1);
  const actualTab = tab === 'owners' && !can('owners.read') ? 'animals' : tab;
  const filterFields: [string, readonly string[]][] = [
    ['status', actualTab === 'animals' ? vetAnimalStatus.options : ['active', 'archived']],
    ['sort', ['recent', 'name', 'number']],
  ];
  if (actualTab === 'animals')
    filterFields.push(['species', species], ['sex', ['unknown', 'male', 'female']]);
  const query = new URLSearchParams({
    q,
    page: String(page),
    ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
  });
  const rows = useData<Rows<Owner | Animal>>(
    selected ? '' : base + '/' + actualTab + '?' + query,
    revision,
    260,
  );
  const owner = useData<Owner>(
    selected?.kind === 'owner'
      ? base + '/owners/' + selected.id + '?page=' + (selected.page || 1)
      : '',
    revision,
  );
  const animal = useData<Animal>(
    selected?.kind === 'animal' ? base + '/animals/' + selected.id : '',
    revision,
  );
  const [savedScroll, setSavedScroll] = useState(0);
  function open(next: Selection) {
    if (!selection.length) setSavedScroll(window.scrollY);
    const scroll = window.scrollY;
    setSelection((previous) =>
      previous.length
        ? [...previous.slice(0, -1), { ...previous[previous.length - 1], scroll }, next]
        : [next],
    );
    window.scrollTo(0, 0);
  }
  function back() {
    setSelection((previous) => previous.slice(0, -1));
    const previousScroll = selection.at(-2)?.scroll ?? savedScroll;
    setTimeout(() => window.scrollTo(0, previousScroll), 330);
  }
  function setFilter(key: string, value: string) {
    setFilters((v) => ({ ...v, [key]: value }));
    setPage(1);
  }
  function refresh(id?: string, kind?: 'owner' | 'animal') {
    props.reload();
    setModal(undefined);
    if (id && kind && selected?.id !== id) open({ kind, id });
  }
  async function actOnOwner(row: Owner, action: 'edit' | 'archive') {
    setActingOn(row.id);
    setActionError(undefined);
    try {
      if (action === 'edit') {
        const details = await request<Owner>(base + '/owners/' + row.id);
        setModal({ kind: 'owner', owner: details });
      } else {
        await changeOwnerArchive(base, row);
        props.reload();
      }
    } catch (error) {
      setActionError(error);
    } finally {
      setActingOn(undefined);
    }
  }
  const error = actionError || rows?.error || owner?.error || animal?.error;
  return (
    <>
      {selected && (
        <div className="actions">
          <button className="ui-button secondary" onClick={back}>
            {t('back')}
          </button>
        </div>
      )}
      {error != null && (
        <p className="notice error" role="alert">
          {message(error, t)}{' '}
          <button
            className="ui-button secondary"
            onClick={() => {
              setActionError(undefined);
              props.reload();
            }}
          >
            {t('refresh')}
          </button>
        </p>
      )}
      {!selected && (
        <>
          <div className="workspace-settings-tabs" role="tablist" aria-label={t('animals')}>
            {(['owners', 'animals'] as const)
              .filter((value) => can(value + '.read'))
              .map((value) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={actualTab === value}
                  key={value}
                  onClick={() => {
                    setTab(value);
                    setPage(1);
                    setFilters({});
                  }}
                >
                  {t(value)}
                </button>
              ))}
          </div>
          <div className="vet-record-filters">
            <label className="field">
              <span>{t('search')}</span>
              <input
                type="search"
                value={q}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <div className="actions">
              {can('owners.create') && (
                <button className="ui-button secondary" onClick={() => setModal({ kind: 'owner' })}>
                  {t('addOwner')}
                </button>
              )}
              {can('animals.create') && (
                <button className="ui-button" onClick={() => setModal({ kind: 'animal' })}>
                  {t('addAnimal')}
                </button>
              )}
            </div>
          </div>
          <details className="ui-card">
            <summary>{t('filter')}</summary>
            <div className="vet-fields">
              {filterFields.map(([name, options]) => (
                <label className="field" key={name}>
                  <span>{t(name)}</span>
                  <select
                    value={filters[name] || ''}
                    onChange={(e) => setFilter(name, e.target.value)}
                  >
                    <option value="">
                      {t(
                        name === 'status'
                          ? actualTab === 'owners'
                            ? 'active'
                            : 'notArchived'
                          : name === 'sort'
                            ? 'recent'
                            : 'all',
                      )}
                    </option>
                    {options.map((option) => (
                      <option key={option} value={option}>
                        {t(option)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              {actualTab === 'animals' && (
                <>
                  <label className="field">
                    <span>{t('breed')}</span>
                    <input
                      value={filters.breed || ''}
                      onChange={(e) => setFilter('breed', e.target.value)}
                    />
                  </label>
                  <OwnerPicker
                    {...props}
                    value={filters.ownerId || ''}
                    onPick={(owner) => setFilter('ownerId', owner?.id || '')}
                  />
                </>
              )}
              <label className="field">
                <span>{t('createdAt')}</span>
                <input
                  type="date"
                  value={filters.day || ''}
                  onChange={(e) => setFilter('day', e.target.value)}
                />
              </label>
            </div>
          </details>
          <section className="ui-card" role="tabpanel" aria-busy={!rows}>
            {!rows && <p role="status">{t('loading')}</p>}
            {rows?.data?.rows.length === 0 && <p>{t('empty')}</p>}
            {!!rows?.data?.rows.length && (
              <div className="table-wrap vet-record-table">
                <table>
                  <thead>
                    <tr>
                      {(actualTab === 'owners'
                        ? [
                            'number',
                            'fullName',
                            'phone',
                            'animals',
                            'address',
                            'createdAt',
                            'status',
                            'actions',
                          ]
                        : [
                            'number',
                            'animalName',
                            'species',
                            'breed',
                            'sex',
                            'age',
                            'weight',
                            'fullName',
                            'status',
                            'actions',
                          ]
                      ).map((label) => (
                        <th scope="col" key={label}>
                          {t(label)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {actualTab === 'owners'
                      ? (rows.data.rows as Owner[]).map((row) => (
                          <tr key={row.id}>
                            <td>
                              <bdi>{row.ownerNumber}</bdi>
                            </td>
                            <td>
                              <button
                                className="text-button"
                                onClick={() => open({ kind: 'owner', id: row.id })}
                              >
                                {row.fullName}
                              </button>
                            </td>
                            <td>
                              <bdi>{row.phone}</bdi>
                            </td>
                            <td>{row._count.animals}</td>
                            <td>
                              {[row.governorate, row.city, row.address]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                            </td>
                            <td>{dateLabel(row.createdAt, locale)}</td>
                            <td>{t(row.status)}</td>
                            <td>
                              <div className="actions">
                                <button
                                  type="button"
                                  className="text-button"
                                  onClick={() => open({ kind: 'owner', id: row.id })}
                                >
                                  {t('open')}
                                </button>
                                {can('animals.create') && row.status === 'active' && (
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() => setModal({ kind: 'animal', owner: row })}
                                  >
                                    {t('addAnimal')}
                                  </button>
                                )}
                                {can('owners.update') && row.status === 'active' && (
                                  <button
                                    type="button"
                                    className="text-button"
                                    disabled={Boolean(actingOn)}
                                    onClick={() => void actOnOwner(row, 'edit')}
                                  >
                                    {t('edit')}
                                  </button>
                                )}
                                {can('owners.archive') && (
                                  <button
                                    type="button"
                                    className="text-button"
                                    disabled={Boolean(actingOn)}
                                    onClick={() => void actOnOwner(row, 'archive')}
                                  >
                                    {t(row.status === 'archived' ? 'restore' : 'archive')}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      : (rows.data.rows as Animal[]).map((row) => (
                          <tr key={row.id}>
                            <td>
                              <bdi>{row.animalNumber}</bdi>
                            </td>
                            <td>
                              <Avatar base={base} animal={row} t={t} />
                              <button
                                className="text-button"
                                onClick={() => open({ kind: 'animal', id: row.id })}
                              >
                                {titleOf(row)}
                              </button>
                            </td>
                            <td>{row.customSpecies || t(row.species)}</td>
                            <td>{breedOf(row, t)}</td>
                            <td>{t(row.sex)}</td>
                            <td>{ageLabel(row, locale)}</td>
                            <td>
                              {row.weights?.[0]
                                ? row.weights[0].weight +
                                  ' ' +
                                  t(row.weights[0].unit === 'kg' ? 'kilograms' : 'grams')
                                : '—'}
                            </td>
                            <td>{row.owner.fullName}</td>
                            <td>{t(row.status)}</td>
                            <td>
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => open({ kind: 'animal', id: row.id })}
                              >
                                {t('open')}
                              </button>
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pages page={page} more={Boolean(rows?.data?.more)} set={setPage} t={t} />
          </section>
        </>
      )}
      {selected && !error && !owner?.data && !animal?.data && <p role="status">{t('loading')}</p>}
      {selected && financeHref && (owner?.data || animal?.data) && (
        <div className="actions"><Link className="ui-button secondary" href={financeHref + '&' +
          new URLSearchParams({ [selected.kind + 'Id']: selected.id })}>{vetFinanceText(locale,'invoices')}</Link></div>
      )}
      {selected && appointmentsHref && (owner?.data || animal?.data) && (
        <div className="actions">
          <Link className="ui-button secondary" href={appointmentsHref + '&' +
            new URLSearchParams({ [selected.kind + 'Id']: selected.id })}>
            {vetQueueWords.appointmentHistory[locale === 'ar' ? 0 : 1]}
          </Link>
        </div>
      )}
      {selected?.kind === 'owner' && owner?.data && (
        <OwnerProfile
          {...props}
          owner={owner.data}
          page={selected.page || 1}
          setPage={(p) =>
            setSelection((previous) => [...previous.slice(0, -1), { ...selected, page: p }])
          }
          edit={() => setModal({ kind: 'owner', owner: owner.data })}
          add={() => setModal({ kind: 'animal', owner: owner.data })}
          open={(id) => open({ kind: 'animal', id })}
        />
      )}
      {selected?.kind === 'animal' && animal?.data && farmsHref && (
        <Link className="ui-button secondary" href={farmsHref + '&animalId=' + selected.id}>
          {vetFarmText(locale,'reproduction')}
        </Link>
      )}
      {selected?.kind === 'animal' && animal?.data && surgeryHref && (
        <Link className="ui-button secondary" href={surgeryHref + '&animalId=' + selected.id}>
          {vetSurgeryText(locale,'surgeries')}
        </Link>
      )}
      {selected?.kind === 'animal' && animal?.data && preventionHref && (
        <VetPreventionSummary base={base.slice(0, -'/records'.length)} animalId={selected.id}
          href={preventionHref + '&animalId=' + selected.id} locale={locale} />
      )}
      {selected?.kind === 'animal' && animal?.data && (
        <AnimalProfile
          key={animal.data.id}
          {...props}
          animal={animal.data}
          revision={revision}
          edit={() => setModal({ kind: 'animal', animal: animal.data })}
          transfer={() => setModal({ kind: 'transfer', animal: animal.data! })}
          owner={() => open({ kind: 'owner', id: animal.data!.owner.id })}
        />
      )}
      {modal && (
        <Registration
          {...props}
          modal={modal}
          close={() => setModal(undefined)}
          complete={refresh}
          openExisting={(kind, id) => {
            setModal(undefined);
            open({ kind, id });
          }}
        />
      )}
    </>
  );
}

function OwnerPicker({
  base,
  t,
  value,
  onPick,
}: {
  base: string;
  t: Records['t'];
  value: string;
  onPick: (owner?: Owner) => void;
}) {
  const [q, setQ] = useState('');
  const results = useData<Rows<Owner>>(
    q.trim().length >= 2 ? base + '/owners?q=' + encodeURIComponent(q) : '',
    0,
    250,
  );
  return (
    <div>
      <label className="field">
        <span>{t('ownerSearch')}</span>
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            onPick();
          }}
        />
      </label>
      {results?.error != null && <p role="alert">{message(results.error, t)}</p>}
      {results?.data && (
        <ul className="vet-list">
          {results.data.rows.map((owner) => (
            <li key={owner.id}>
              <button
                type="button"
                className="ui-button secondary"
                aria-pressed={value === owner.id}
                onClick={() => onPick(owner)}
              >
                {owner.fullName} · <bdi>{owner.phone}</bdi> · <bdi>{owner.ownerNumber}</bdi>
              </button>
            </li>
          ))}
          {!results.data.rows.length && <li>{t('empty')}</li>}
        </ul>
      )}
    </div>
  );
}

function Registration({
  base,
  t,
  can,
  modal,
  close,
  complete,
  openExisting,
}: Records & {
  modal: Modal;
  close: () => void;
  complete: (id?: string, kind?: 'owner' | 'animal') => void;
  openExisting: (kind: 'owner' | 'animal', id: string) => void;
}) {
  const [owner, setOwner] = useState<Owner | undefined>(
    modal.kind === 'animal' ? modal.owner : undefined,
  );
  const [mode, setMode] = useState('existingOwner');
  const [matches, setMatches] = useState<Owner[]>([]);
  const [confirmPhone, setConfirmPhone] = useState(false);
  const [transferReview, setTransferReview] = useState('');
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const ownerAnimals = useData<Owner>(owner ? base + '/owners/' + owner.id : '');
  const isEdit = modal.kind === 'animal' && Boolean(modal.animal);
  const pick = modal.kind === 'transfer' || (modal.kind === 'animal' && !isEdit);
  const newOwner = mode === 'newOwner' && can('owners.create');
  const heading =
    modal.kind === 'transfer'
      ? 'transfer'
      : modal.kind === 'owner'
        ? modal.owner
          ? 'edit'
          : 'addOwner'
        : isEdit
          ? 'edit'
          : 'addAnimal';
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const f = new FormData(event.currentTarget);
    const open = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'open';
    if (pick && !owner && !newOwner) {
      setError(new RecordError(400));
      return;
    }
    if (modal.kind === 'transfer' && !transferReview) {
      setTransferReview(
        titleOf(modal.animal) +
          ' · ' +
          modal.animal.owner.fullName +
          ' → ' +
          (owner?.fullName || f.get('fullName')) +
          ' · ' +
          f.get('transferDate'),
      );
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const target = owner?.id || ownerValues(f, confirmPhone);
      if (modal.kind === 'owner') {
        const data = ownerValues(f, confirmPhone),
          id = modal.owner?.id;
        const result = await request<{ id: string }>(
          base + '/owners' + (id ? '/' + id : ''),
          id ? 'PATCH' : 'POST',
          id ? { version: modal.owner?.version, data } : { requestKey: key, data },
        );
        complete(open ? result.id : undefined, 'owner');
      } else if (modal.kind === 'transfer') {
        const result = await request<{ id: string }>(
          base + '/animals/' + modal.animal.id + '/ownership',
          'POST',
          {
            owner: target,
            version: modal.animal.version,
            transferDate: f.get('transferDate'),
            reason: f.get('reason'),
            notes: f.get('notes'),
          },
        );
        complete(result.id, 'animal');
      } else {
        const animal = animalValues(f),
          id = modal.animal?.id;
        const result = await request<{ id: string }>(
          base + '/animals' + (id ? '/' + id : ''),
          id ? 'PATCH' : 'POST',
          id
            ? { version: modal.animal?.version, data: animal }
            : { requestKey: key, owner: target, animal },
        );
        complete(open ? result.id : undefined, 'animal');
      }
    } catch (err) {
      if (err instanceof RecordError && err.matches.length) {
        setMatches(err.matches);
        setTransferReview('');
      }
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={t(heading)}
      close={() => {
        if (!busy) close();
      }}
      t={t}
    >
      <form
        className="ui-form"
        onSubmit={(e) => void save(e)}
        onChange={() => {
          if (transferReview) setTransferReview('');
        }}
      >
        {pick && (
          <>
            {can('owners.create') && (
              <div className="actions">
                {['existingOwner', 'newOwner'].map((value) => (
                  <button
                    type="button"
                    key={value}
                    className="ui-button secondary"
                    aria-pressed={mode === value}
                    onClick={() => {
                      setMode(value);
                      setOwner(undefined);
                      setTransferReview('');
                    }}
                  >
                    {t(value)}
                  </button>
                ))}
              </div>
            )}
            {newOwner ? (
              <OwnerFields t={t} quick />
            ) : (
              <>
                <OwnerPicker
                  base={base}
                  t={t}
                  value={owner?.id || ''}
                  onPick={(value) => {
                    setOwner(value);
                    setTransferReview('');
                  }}
                />
                {owner && (
                  <p>
                    {owner.fullName} · <bdi>{owner.phone}</bdi>
                  </p>
                )}
                {modal.kind === 'animal' && ownerAnimals?.data && (
                  <ul className="vet-list">
                    {ownerAnimals.data.animals.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => openExisting('animal', a.id)}
                        >
                          {titleOf(a)} · {a.animalNumber}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </>
        )}
        {modal.kind === 'owner' && <OwnerFields t={t} owner={modal.owner} />}
        {modal.kind === 'animal' && <AnimalFields t={t} animal={modal.animal} />}
        {modal.kind === 'transfer' && (
          <div className="vet-fields">
            <label className="field">
              <span>{t('transferDate')}</span>
              <input
                required
                name="transferDate"
                type="date"
                defaultValue={new Date().toISOString().slice(0, 10)}
              />
            </label>
            <label className="field">
              <span>{t('reason')}</span>
              <input name="reason" />
            </label>
            <label className="field">
              <span>{t('notes')}</span>
              <textarea name="notes" rows={1} />
            </label>
          </div>
        )}
        {error != null && (
          <p className="notice error" role="alert">
            {message(error, t)}
          </p>
        )}
        {!!matches.length && (
          <>
            <ul className="vet-list">
              {matches.map((match) => (
                <li key={match.id}>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => openExisting('owner', match.id)}
                  >
                    {match.fullName} · {match.ownerNumber}
                  </button>
                </li>
              ))}
            </ul>
            <label>
              <input
                type="checkbox"
                checked={confirmPhone}
                onChange={(e) => setConfirmPhone(e.target.checked)}
              />{' '}
              {t('confirmDuplicate')}
            </label>
          </>
        )}
        {transferReview && (
          <p className="notice" role="status">
            {transferReview}
          </p>
        )}
        <div className="actions">
          <button className="ui-button" disabled={busy}>
            {t(
              modal.kind === 'transfer'
                ? transferReview
                  ? 'transferConfirm'
                  : 'transfer'
                : 'save',
            )}
          </button>
          {modal.kind !== 'transfer' && !isEdit && (
            <button className="ui-button secondary" value="open" disabled={busy}>
              {t('saveOpen')}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

function OwnerProfile({
  base,
  t,
  locale,
  can,
  reload,
  owner,
  edit,
  add,
  open,
  page,
  setPage,
}: Records & {
  owner: Owner;
  edit: () => void;
  add: () => void;
  open: (id: string) => void;
  page: number;
  setPage: (n: number) => void;
}) {
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  async function archive() {
    setBusy(true);
    setError(undefined);
    try {
      await changeOwnerArchive(base, owner);
      reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="ui-card">
        <h2>{owner.fullName}</h2>
        <p>
          <bdi>
            {owner.ownerNumber} · {owner.phone}
          </bdi>
        </p>
        <div className="actions">
          {can('owners.update') && owner.status === 'active' && (
            <button className="ui-button secondary" onClick={edit}>
              {t('edit')}
            </button>
          )}
          {can('animals.create') && owner.status === 'active' && (
            <button className="ui-button" onClick={add}>
              {t('addAnimal')}
            </button>
          )}
          {can('owners.archive') && (
            <button className="ui-button secondary" disabled={busy} onClick={() => void archive()}>
              {t(owner.status === 'archived' ? 'restore' : 'archive')}
            </button>
          )}
        </div>
        {error != null && (
          <p role="alert" className="notice error">
            {message(error, t)}
          </p>
        )}
        <dl className="vet-fields vet-description">
          {(
            [
              'phone',
              'alternatePhone',
              'whatsappNumber',
              'governorate',
              'city',
              'address',
              'preferredContactMethod',
              'notes',
              'createdAt',
              'updatedAt',
            ] as const
          ).map((key) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>
                {['createdAt', 'updatedAt'].includes(key)
                  ? dateLabel(owner[key], locale)
                  : key === 'preferredContactMethod'
                    ? t(owner[key] === 'whatsapp' ? 'whatsappNumber' : owner[key])
                    : owner[key] || '—'}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="ui-card">
        <h2>
          {t('animals')} · {owner._count.animals}
        </h2>
        <div className="vet-animal-cards">
          {owner.animals.map((a) => (
            <button
              type="button"
              className="ui-card vet-animal-card"
              key={a.id}
              onClick={() => open(a.id)}
            >
              <Avatar animal={a} base={base} t={t} />
              <strong>{titleOf(a)}</strong>
              <span>
                {a.customSpecies || t(a.species)} · {breedOf(a, t)}
              </span>
              <span>
                {ageLabel(a, locale)} · {t(a.sex)} · {t(a.status)}
              </span>
              {a.weights?.[0] && (
                <span>
                  {a.weights[0].weight} {t(a.weights[0].unit === 'kg' ? 'kilograms' : 'grams')}
                </span>
              )}
            </button>
          ))}
        </div>
        {can('animals.read') && owner._count.animals === 0 && <p>{t('empty')}</p>}
        <Pages page={page} more={owner.more} set={setPage} t={t} />
      </section>
    </>
  );
}
