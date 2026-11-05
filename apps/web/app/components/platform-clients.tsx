'use client';
import { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Stethoscope, X, Check } from 'lucide-react';
import { ar, en, type TranslationKey } from '../../../../packages/localization/src';
import type { PlatformClientView } from '../../../../packages/contracts/src';

const specialties = [
  'generalMedicine',
  'internalMedicine',
  'pediatrics',
  'dentistry',
  'cardiology',
  'dermatology',
  'gynecology',
  'ophthalmology',
  'orthopedics',
  'ent',
] as const;
async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/platform/clients${path}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (!response.ok) throw response.status;
  return response.json() as Promise<T>;
}
export default function PlatformClients({ locale }: { locale: 'ar' | 'en' }) {
  const t = (key: TranslationKey) => (locale === 'ar' ? ar : en)[key];
  const [rows, setRows] = useState<PlatformClientView[]>([]),
    [page, setPage] = useState(1),
    [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'doctor' | 'medical_complex'>('doctor'),
    [specialty, setSpecialty] = useState('generalMedicine');
  const [error, setError] = useState<TranslationKey | null>(null),
    [success, setSuccess] = useState(false);
  const fail = useCallback(
    (status: unknown) =>
      setError(
        status === 409
          ? 'usernameTaken'
          : status === 400
            ? 'invalid'
            : status === 403
              ? 'forbidden'
              : status === 401
                ? 'unauthenticated'
                : 'error',
      ),
    [],
  );
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void request<PlatformClientView[]>(`?page=${page}`)
      .then((data) => {
        if (active) setRows(data);
      })
      .catch((e) => {
        if (active) fail(e);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, version, fail]);
  const specialtyLabel = (value: string | null) =>
    !value
      ? '—'
      : specialties.includes(value as (typeof specialties)[number])
        ? t(value as TranslationKey)
        : value;
  return (
    <section className="clients-area">
      <div className="section-heading">
        <div>
          <h2>{t('clients')}</h2>
          <p>{t('clientsDescription')}</p>
        </div>
        <button
          className="button primary"
          onClick={() => {
            setOpen((v) => !v);
            setError(null);
            setSuccess(false);
          }}
        >
          {open ? <X size={17} /> : <Plus size={17} />} {open ? t('cancel') : t('addClient')}
        </button>
      </div>
      {error && (
        <div className="notice error" role="alert">
          {t(error)}
        </div>
      )}
      {success && (
        <div className="notice success" role="status">
          <Check size={18} />
          {t('clientCreated')}
        </div>
      )}
      {open && (
        <section className="panel">
          <h2>{t('addClient')}</h2>
          <p>{t('clientAccessNote')}</p>
          <form
            className="form client-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const fields = Object.fromEntries(new FormData(form)) as Record<string, string>;
              setBusy(true);
              setError(null);
              setSuccess(false);
              try {
                await request('', {
                  clientType: kind,
                  organizationName: fields.organizationName,
                  accountName: fields.accountName,
                  username: fields.username,
                  password: fields.password,
                  branchName: fields.branchName,
                  ...(kind === 'doctor'
                    ? { specialty: specialty === 'custom' ? fields.customSpecialty : specialty }
                    : {}),
                });
                form.reset();
                setOpen(false);
                setSuccess(true);
                setPage(1);
                setVersion((v) => v + 1);
              } catch (error) {
                fail(error);
              } finally {
                setBusy(false);
              }
            }}
          >
            <fieldset className="client-kind">
              <legend>{t('clientType')}</legend>
              {(['doctor', 'medical_complex'] as const).map((value) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="clientType"
                    value={value}
                    checked={kind === value}
                    onChange={() => setKind(value)}
                  />
                  {value === 'doctor' ? <Stethoscope size={20} /> : <Building2 size={20} />}
                  <b>{t(value === 'doctor' ? 'doctorClient' : 'complexClient')}</b>
                </label>
              ))}
            </fieldset>
            <div className="client-fields">
              <label className="field">
                <span>{t(kind === 'doctor' ? 'clinicName' : 'complexName')}</span>
                <input name="organizationName" required minLength={2} maxLength={120} />
              </label>
              <label className="field">
                <span>{t(kind === 'doctor' ? 'doctorName' : 'accountName')}</span>
                <input name="accountName" required minLength={2} maxLength={120} />
              </label>
              <label className="field">
                <span>{t('username')}</span>
                <input
                  dir="ltr"
                  name="username"
                  autoComplete="off"
                  required
                  minLength={3}
                  maxLength={64}
                  pattern="[A-Za-z0-9][A-Za-z0-9_.\-]*"
                />
              </label>
              <label className="field">
                <span>{t('password')}</span>
                <input
                  dir="ltr"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={4}
                  maxLength={12}
                />
              </label>
              <label className="field">
                <span>{t('firstBranch')}</span>
                <input
                  name="branchName"
                  required
                  minLength={2}
                  maxLength={120}
                  defaultValue={t('mainBranch')}
                />
              </label>
              {kind === 'doctor' && (
                <label className="field">
                  <span>{t('specialty')}</span>
                  <select
                    aria-label={t('specialty')}
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                  >
                    {specialties.map((key) => (
                      <option value={key} key={key}>
                        {t(key)}
                      </option>
                    ))}
                    <option value="custom">{t('customSpecialty')}</option>
                  </select>
                </label>
              )}
              {kind === 'doctor' && specialty === 'custom' && (
                <label className="field">
                  <span>{t('customSpecialty')}</span>
                  <input name="customSpecialty" required minLength={2} maxLength={120} />
                </label>
              )}
            </div>
            <button disabled={busy} className="button primary">
              {busy ? t('loading') : t('createClientAccount')}
            </button>
          </form>
        </section>
      )}
      <section className="panel">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('organization')}</th>
                <th>{t('clientType')}</th>
                <th>{t('specialty')}</th>
                <th>{t('username')}</th>
                <th>{t('branches')}</th>
                <th>{t('date')}</th>
              </tr>
            </thead>
            <tbody>
              {!loading &&
                rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <b>{row.name}</b>
                      <small>{row.ownerAccount?.name}</small>
                    </td>
                    <td>
                      <span className="badge">
                        {row.clientType === 'doctor'
                          ? t('doctorClient')
                          : row.clientType === 'medical_complex'
                            ? t('complexClient')
                            : t('unspecified')}
                      </span>
                    </td>
                    <td>{specialtyLabel(row.specialty)}</td>
                    <td dir="ltr">{row.ownerAccount?.username || '—'}</td>
                    <td>{new Intl.NumberFormat(locale).format(row._count.branches)}</td>
                    <td>
                      {new Intl.DateTimeFormat(locale, {
                        dateStyle: 'medium',
                        timeZone: 'Asia/Baghdad',
                      }).format(new Date(row.createdAt))}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        {loading ? <p role="status">{t('loading')}</p> : !rows.length ? <p>{t('empty')}</p> : null}
      </section>
      <div className="pagination">
        <button disabled={page === 1 || loading} onClick={() => setPage((p) => p - 1)}>
          {t('previous')}
        </button>
        <span>
          {t('page')} {page}
        </span>
        <button disabled={rows.length < 50 || loading} onClick={() => setPage((p) => p + 1)}>
          {t('next')}
        </button>
      </div>
    </section>
  );
}
