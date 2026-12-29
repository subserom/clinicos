'use client';

import { useEffect, useState } from 'react';
import { Building2, Download } from 'lucide-react';
import {
  comparisonPermission,
  type ClinicDashboard,
  type ClinicDashboardSite,
  type ClinicSection,
  type ComparisonMetric,
  type SiteDirectory,
} from '../../../../packages/contracts/src/clinic-sites';
import { methods } from '../../../../packages/contracts/src/clinic-reports';
import { AddClinic } from './sites';
import { baghdadDay, ErrorBox, Field, Panel, Status, useLoad } from './shared';
import { ClinicTeam } from './portfolio-team';
import ReportBarChart from './reports/bar-chart';
import { clinicApi, clinicLink, siteLabel, type Translate } from './portfolio-api';

const metrics = [
  ['completed', 'الزيارات المكتملة', 'Completed visits'],
  ['bookings', 'المواعيد المحجوزة', 'Appointments booked'],
  ['cancelled', 'المواعيد الملغاة', 'Cancelled appointments'],
  ['noShow', 'عدم الحضور', 'No-shows'],
  ['newPatients', 'المراجعون الجدد', 'New patients'],
  ['returningPatients', 'المراجعون العائدون', 'Returning patients'],
  ['received', 'المقبوضات', 'Receipts'],
  ['paid', 'المصاريف المدفوعة', 'Paid expenses'],
  ['patientDebt', 'المستحقات غير المقبوضة', 'Outstanding receivables'],
  ['net', 'الصافي النقدي', 'Net cash'],
] as const;
const financialMetrics = metrics.slice(6);
const statuses: Record<string, string> = {
  booked: 'Booked',
  arrived: 'Arrived',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
};
const paymentMethods = {
  cash: 'Cash',
  card: 'Card',
  transfer: 'Transfer',
  unrecorded: 'Unrecorded',
};

function SiteSelect({
  sites,
  value,
  change,
  t,
}: {
  sites: ClinicDashboardSite[];
  value: string;
  change: (value: string) => void;
  t: Translate;
}) {
  return (
    <label className="field">
      <span>{t('العيادة', 'Clinic')}</span>
      <select
        aria-label={t('العيادة', 'Clinic')}
        value={value}
        onChange={(event) => change(event.target.value)}
      >
        <option value="">{t('كل العيادات المسموحة', 'All permitted clinics')}</option>
        {sites.map((site) => (
          <option key={site.id} value={site.id}>
            {siteLabel(site)}
          </option>
        ))}
      </select>
    </label>
  );
}

function Metrics({ entries }: { entries: [string, string][] }) {
  return (
    <div className="clinic-stat-grid">
      {entries.map(([label, value]) => (
        <Panel key={label} title={label}>
          <strong className="clinic-money">{value}</strong>
        </Panel>
      ))}
    </div>
  );
}

function Comparison({
  data,
  label,
  format,
  t,
}: {
  data: ClinicDashboard['comparison'];
  label: string;
  format: (value: number) => string;
  t: Translate;
}) {
  return (
    <Panel title={label}>
      {data.some((row) => row.value !== 0) ? (
        <ReportBarChart
          label={label}
          comparison
          bars={data.map((row, index) => ({
            id: row.id,
            value: row.value,
            label: siteLabel(row) + ': ' + format(row.value),
            marker: new Intl.NumberFormat(t('ar-IQ', 'en-GB')).format(index + 1),
            valueLabel: format(row.value),
          }))}
        />
      ) : (
        <p>
          {data.length
            ? t(
                'قيمة المؤشر صفر لكل العيادات المحددة.',
                'The metric is zero for all selected clinics.',
              )
            : t('لا توجد نتائج للفترة المحددة.', 'No results for the selected period.')}
        </p>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('العيادة', 'Clinic')}</th>
              <th scope="col">{label}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r, i) => (
              <tr key={r.id}>
                <th scope="row">
                  {i + 1}. {siteLabel(r)}
                </th>
                <td>{format(r.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export default function PortfolioSection({
  section,
  directory,
  last,
  language,
  t,
}: {
  section: ClinicSection;
  directory: SiteDirectory;
  last: string;
  language: 'ar' | 'en';
  t: Translate;
}) {
  const allowedMetrics = metrics.filter(([metric]) =>
    directory.organizations.some(
      (org) => org.sites.length && org.permissions?.includes(comparisonPermission(metric)),
    ),
  );
  const today = baghdadDay();
  const [day, setDay] = useState(today);
  const [from, setFrom] = useState(today.slice(0, 7) + '-01');
  const [to, setTo] = useState(today);
  const [branches, setBranches] = useState<string[] | null>(null);
  const [kind, setKind] = useState('all');
  const [metric, setMetric] = useState<ComparisonMetric>(allowedMetrics[0]?.[0] ?? 'completed');
  const [tab, setTab] = useState<'appointments' | 'queue'>('appointments');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (section !== 'sites' && section !== 'schedule') return;
    const refresh = () => {
      if (!document.hidden) setTick((value) => value + 1);
    };
    const poll = setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(poll);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [section]);
  const [page, setPage] = useState(1);
  const query = new URLSearchParams({ section });
  if (section === 'schedule') query.set('day', day);
  if (section === 'accounts' || section === 'reports') {
    query.set('from', from);
    query.set('to', to);
    query.set(section === 'accounts' ? 'kind' : 'metric', section === 'accounts' ? kind : metric);
  }
  const validPeriod = from <= to && Date.parse(to) - Date.parse(from) < 366 * 86400000;
  if (!validPeriod) {
    query.set('from', today);
    query.set('to', today);
  }
  if (branches?.length) query.set('branches', branches.join(','));
  const filteredPath = 'clinic-sites/dashboard?' + query;
  const { value: data, error: loadError } = useLoad<ClinicDashboard>(clinicApi, filteredPath, tick);
  const requiredPermission =
    section === 'schedule'
      ? 'queue.manage'
      : section === 'accounts'
        ? 'finance.manage'
        : section === 'reports'
          ? comparisonPermission(metric)
          : section === 'team'
            ? 'staff.manage'
            : null;
  const clinics =
    data?.sites ??
    directory.organizations.flatMap((org) =>
      requiredPermission && !org.permissions?.includes(requiredPermission)
        ? []
        : org.sites.map((site) => ({
            id: site.id,
            org: org.id,
            name: site.name,
            organizationName: org.name,
            address: site.address,
          })),
    );
  const num = (value: number) =>
    new Intl.NumberFormat(language === 'ar' ? 'ar-IQ' : 'en-IQ').format(value);
  const money = (value: number) => num(value) + ' ' + t('د.ع', 'IQD');
  const choose = (ids: string[] | null) => {
    setBranches(ids);
    setPage(1);
  };
  const visible = validPeriod && !loadError && branches?.length !== 0;
  const show = visible ? data : undefined;
  const changePeriod = (set: (value: string) => void, value: string) => {
    set(value || today);
    setPage(1);
  };
  const busyAction = async (work: () => Promise<unknown>) => {
    setError('');
    setBusy(true);
    try {
      await work();
      setTick((n) => n + 1);
    } catch (cause) {
      const status = (cause as { status?: number }).status;
      setError(
        status === 409
          ? t('تغيّرت البيانات. راجعها وحاول مجدداً.', 'The data changed. Review it and try again.')
          : status === 403
            ? t('ما عندك صلاحية لهذا الإجراء.', 'You do not have permission for this action.')
            : t('تعذّر إكمال الإجراء. حاول مجدداً.', 'The action failed. Try again.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const todayMetrics = [
    ['waiting', t('المنتظرون حالياً', 'Currently waiting')],
    ['bookings', t('مواعيد اليوم', 'Today’s appointments')],
    ['completed', t('الزيارات المكتملة', 'Completed visits')],
  ] as const;
  const rows =
    show?.accounts
      .flatMap((site) => site.rows.map((row) => ({ site, row })))
      .sort((a, b) => b.row.day.localeCompare(a.row.day) || a.row.id.localeCompare(b.row.id)) || [];
  const bookings =
    show?.schedules
      .flatMap((site) => site.rows.map((row) => ({ site, row })))
      .sort(
        (a, b) =>
          (a.row.time || '24:00').localeCompare(b.row.time || '24:00') ||
          a.row.number - b.row.number,
      ) || [];
  const empty = (ar: string, en: string) => <p className="clinic-empty">{t(ar, en)}</p>;

  return (
    <div className="portfolio-body">
      {(section === 'schedule' || section === 'accounts' || section === 'reports') && (
        <Panel>
          <div className="clinic-filters portfolio-filters">
            {section === 'schedule' ? (
              <Field
                label={t('التاريخ', 'Date')}
                type="date"
                value={day}
                onChange={(e) => changePeriod(setDay, e.target.value)}
              />
            ) : (
              <>
                <Field
                  label={t('من تاريخ', 'From')}
                  type="date"
                  value={from}
                  onChange={(e) => changePeriod(setFrom, e.target.value)}
                />
                <Field
                  label={t('إلى تاريخ', 'To')}
                  type="date"
                  value={to}
                  onChange={(e) => changePeriod(setTo, e.target.value)}
                />
              </>
            )}
            {section !== 'reports' && (
              <SiteSelect
                sites={clinics}
                value={branches?.[0] || ''}
                change={(value) => choose(value ? [value] : null)}
                t={t}
              />
            )}
            {section === 'accounts' && (
              <label className="field">
                <span>{t('نوع الحركة', 'Transaction type')}</span>
                <select
                  aria-label={t('نوع الحركة', 'Transaction type')}
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">{t('كل الحركات', 'All transactions')}</option>
                  <option value="receipt">{t('قبض', 'Receipt')}</option>
                  <option value="expense_payment">{t('دفع مصروف', 'Expense payment')}</option>
                </select>
              </label>
            )}
            {section === 'reports' && (
              <label className="field">
                <span>{t('المؤشر', 'Metric')}</span>
                <select
                  aria-label={t('المؤشر', 'Metric')}
                  disabled={!allowedMetrics.length}
                  value={metric}
                  onChange={(e) => {
                    setMetric(e.target.value as ComparisonMetric);
                    choose(null);
                  }}
                >
                  {allowedMetrics.map(([id, ar, en]) => (
                    <option key={id} value={id}>
                      {t(ar, en)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(section === 'accounts' || section === 'reports') && show && clinics.length > 0 && (
              <a
                className="button secondary"
                href={'/api/' + filteredPath + '&format=csv'}
                download
              >
                <Download size={17} />
                {t('تصدير CSV', 'Export CSV')}
              </a>
            )}
          </div>
          {section === 'reports' && clinics.length > 0 && (
            <fieldset className="portfolio-clinics">
              <legend>{t('عيادات المقارنة', 'Clinics to compare')}</legend>
              {clinics.map((site) => (
                <label key={site.id}>
                  <input
                    type="checkbox"
                    checked={!branches || branches.includes(site.id)}
                    onChange={(e) => {
                      const current = branches ?? clinics.map((clinic) => clinic.id);
                      choose(
                        e.target.checked
                          ? [...current, site.id]
                          : current.filter((id) => id !== site.id),
                      );
                    }}
                  />{' '}
                  {siteLabel(site)}
                </label>
              ))}
            </fieldset>
          )}
        </Panel>
      )}
      {!validPeriod && (
        <ErrorBox
          message={t(
            'اختر فترة صحيحة لا تتجاوز 366 يوماً.',
            'Choose a valid period of at most 366 days.',
          )}
        />
      )}
      <ErrorBox
        message={
          error ||
          (loadError
            ? t('تعذّر تحميل البيانات. أعد المحاولة.', 'Could not load the data. Try again.')
            : '')
        }
      />
      {loadError && (
        <button className="button secondary" onClick={() => setTick((n) => n + 1)}>
          {t('إعادة المحاولة', 'Retry')}
        </button>
      )}
      {!data && !loadError && validPeriod && (
        <p role="status">{t('جارٍ تحميل البيانات…', 'Loading…')}</p>
      )}
      {branches?.length === 0 &&
        empty('اختر عيادة واحدة على الأقل.', 'Select at least one clinic.')}
      {show &&
        !clinics.length &&
        empty(
          'لا توجد عيادات متاحة لصلاحية هذا القسم.',
          'You have no clinics with permission for this section.',
        )}

      {section === 'sites' && (
        <>
          {show && (
            <section aria-label={t('ملخص اليوم', 'Today’s summary')}>
              <Metrics
                entries={todayMetrics.map(([key, label]) => {
                  const values = show.today.flatMap((site) =>
                    site[key] === null ? [] : [site[key]],
                  );
                  return [
                    label,
                    values.length
                      ? num(values.reduce((sum, value) => sum + value, 0))
                      : t('غير متاح', 'Unavailable'),
                  ];
                })}
              />
              {show.today.some((site) => site.waiting === null) && (
                <small>
                  {t(
                    'الملخص يشمل العيادات التي لديك صلاحية التسلسل فيها.',
                    'Totals cover clinics where you can access the queue.',
                  )}
                </small>
              )}
            </section>
          )}
          <div className="picker-grid portfolio-sites">
            {directory.organizations.flatMap((org) =>
              org.sites.map((site) => {
                const counts = show?.today.find((row) => row.id === site.id);
                return (
                  <Panel key={site.id} title={site.name} action={<Building2 size={20} />}>
                    <p>
                      {org.name}
                      {site.address ? ' · ' + site.address : ''}
                    </p>
                    {last === site.id && (
                      <span className="clinic-tag">
                        {t('آخر عيادة فتحتها', 'Last opened clinic')}
                      </span>
                    )}
                    <dl className="portfolio-site-stats">
                      {todayMetrics.map(([key, label]) => (
                        <div key={key}>
                          <dt>{label}</dt>
                          <dd>{counts?.[key] == null ? '—' : num(counts[key])}</dd>
                        </div>
                      ))}
                    </dl>
                    <a className="button primary" href={clinicLink({ id: site.id, org: org.id })}>
                      {t('فتح العيادة', 'Open clinic')}
                    </a>
                  </Panel>
                );
              }),
            )}
            <AddClinic directory={directory} t={t} />
          </div>
        </>
      )}

      {section === 'schedule' && show && clinics.length > 0 && (
        <>
          <nav className="clinic-tabs" aria-label={t('أقسام المواعيد والتسلسل', 'Scheduling tabs')}>
            <button
              className={tab === 'appointments' ? 'active' : ''}
              aria-pressed={tab === 'appointments'}
              onClick={() => setTab('appointments')}
            >
              {t('المواعيد', 'Appointments')}
            </button>
            <button
              className={tab === 'queue' ? 'active' : ''}
              aria-pressed={tab === 'queue'}
              onClick={() => setTab('queue')}
            >
              {t('التسلسل', 'Queue')}
            </button>
          </nav>
          {tab === 'appointments' ? (
            <Panel title={t('المواعيد', 'Appointments')}>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {[
                        t('المراجع', 'Patient'),
                        t('الموعد', 'Time'),
                        t('العيادة / الدور', 'Clinic / number'),
                        t('الحالة', 'Status'),
                        t('الإجراء', 'Action'),
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {bookings.slice((page - 1) * 50, page * 50).map(({ site, row }) => (
                      <tr key={row.id}>
                        <td>{row.name}</td>
                        <td>{row.time || t('بالتسلسل', 'By queue')}</td>
                        <td>
                          {siteLabel(site)} · {num(row.number)}
                        </td>
                        <td>
                          {language === 'ar' ? (
                            <Status value={row.status} />
                          ) : (
                            <span className={`queue-status status-${row.status}`}>
                              {statuses[row.status] || row.status}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="clinic-actions">
                            <a
                              className="text-button"
                              href={clinicLink(site, { view: 'queue', day, entry: row.id })}
                            >
                              {t('فتح الموعد', 'Open appointment')}
                            </a>
                            {row.status === 'booked' && day === today && (
                              <button
                                className="button secondary"
                                disabled={busy}
                                onClick={() =>
                                  void busyAction(() =>
                                    clinicApi(
                                      `organizations/${site.org}/clinic/${site.id}/queue/${row.id}`,
                                      { status: 'arrived' },
                                      'PATCH',
                                    ),
                                  )
                                }
                              >
                                {t('تسجيل الحضور', 'Check in')}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!bookings.length &&
                empty('لا توجد مواعيد للتاريخ المختار.', 'No appointments on the selected date.')}
              <Pagination page={page} total={bookings.length} set={setPage} t={t} />
            </Panel>
          ) : (
            <div className="clinic-stat-grid">
              {show.schedules.map((site) => (
                <Panel key={site.id} title={siteLabel(site)}>
                  <p>
                    {t('الدور الحالي', 'Current number')}:{' '}
                    {site.current === null ? '—' : num(site.current)}
                  </p>
                  <p>
                    {t('الدور التالي', 'Next number')}: {site.next === null ? '—' : num(site.next)}
                  </p>
                  <p>
                    {t('المنتظرون', 'Waiting')}: {num(site.waiting)}
                  </p>
                  <a className="button secondary" href={clinicLink(site, { view: 'queue', day })}>
                    {t('فتح التسلسل', 'Open queue')}
                  </a>
                </Panel>
              ))}
            </div>
          )}
        </>
      )}

      {section === 'accounts' && show && clinics.length > 0 && (
        <>
          <Metrics
            entries={financialMetrics.map(([key, ar, en]) => [
              t(ar, en),
              money(
                show.accounts.reduce(
                  (sum, site) => sum + site[key as 'received' | 'paid' | 'patientDebt' | 'net'],
                  0,
                ),
              ),
            ])}
          />
          <small>
            {t(
              'المستحقات أرصدة حالية لكل التواريخ. فلتر النوع يطبّق على الحركات والتصدير.',
              'Outstanding amounts are current balances across all dates. The type filter applies to transactions and exports.',
            )}
          </small>
          <Panel title={t('حركة الحسابات', 'Transactions')}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    {[
                      t('التاريخ', 'Date'),
                      t('العيادة', 'Clinic'),
                      t('النوع', 'Type'),
                      t('المبلغ', 'Amount'),
                      t('طريقة الدفع', 'Payment method'),
                      t('الإجراء', 'Action'),
                    ].map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice((page - 1) * 50, page * 50).map(({ site, row }) => (
                    <tr key={row.id}>
                      <td>{row.day}</td>
                      <td>{siteLabel(site)}</td>
                      <td>
                        {row.kind === 'receipt'
                          ? t('قبض', 'Receipt')
                          : t('دفع مصروف', 'Expense payment')}
                      </td>
                      <td>{money(row.amount)}</td>
                      <td>{t(methods[row.method], paymentMethods[row.method])}</td>
                      <td>
                        <a
                          className="text-button"
                          href={clinicLink(site, {
                            view: 'accounts',
                            day: row.day,
                            entry: row.id,
                            kind: row.kind,
                          })}
                        >
                          {t('فتح الحركة', 'Open transaction')}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rows.length &&
              empty(
                'لا توجد حركات ضمن الفلاتر الحالية.',
                'No transactions match the current filters.',
              )}
            <Pagination page={page} total={rows.length} set={setPage} t={t} />
          </Panel>
        </>
      )}
      {section === 'reports' &&
        show &&
        show.comparison.length > 0 &&
        allowedMetrics.length > 0 &&
        (() => {
          const [, ar, en] = allowedMetrics.find(([id]) => id === metric)!;
          return (
            <Comparison
              data={show.comparison}
              label={t(ar, en)}
              t={t}
              format={comparisonPermission(metric) === 'finance.manage' ? money : num}
            />
          );
        })()}
      {section === 'team' && show && clinics.length > 0 && (
        <ClinicTeam
          data={show}
          directory={directory}
          t={t}
          api={clinicApi}
          busy={busy}
          run={busyAction}
        />
      )}
    </div>
  );
}

function Pagination({
  page,
  total,
  set,
  t,
}: {
  page: number;
  total: number;
  set: (page: number) => void;
  t: Translate;
}) {
  return (
    total > 50 && (
      <div className="pagination">
        <button disabled={page <= 1} onClick={() => set(page - 1)}>
          {t('السابق', 'Previous')}
        </button>
        <span>
          {page} / {Math.ceil(total / 50)}
        </span>
        <button disabled={page * 50 >= total} onClick={() => set(page + 1)}>
          {t('التالي', 'Next')}
        </button>
      </div>
    )
  );
}
