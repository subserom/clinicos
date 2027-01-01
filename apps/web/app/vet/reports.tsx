import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { addDays, baghdadDay } from '../../../../packages/config/src/clinic-time';
import { animalText } from '../../../../packages/localization/src/vet-animals';
import { vetFinanceText } from '../../../../packages/localization/src/vet-finance';
import { vetVisitTypesText } from '../../../../packages/localization/src/vet-appointments';
import { vetStockText } from '../../../../packages/localization/src/vet-stock';
import type { VetLocale } from './booking-form';
import { vetError } from './clinic-fields';
import { useData } from './records/shared';
import type { VetSchedule } from '../../../../packages/contracts/src/vet-appointments';

type Value = number | null | Record<string, number>;
type ReportRow = readonly [string, string, number | null];
type Branch = {
  branchId: string;
  name: string;
  summary: Record<string, Value>;
  financial: Record<string, Value> | null;
};
type Report = { from: string; to: string; branches: Branch[] };
type Period = 'today' | 'week' | 'month' | 'previousMonth' | 'custom';

export default function VetReports({ base, locale }: { base: string; locale: VetLocale }) {
  const t = (id: string) => vetFinanceText(locale, id);
  const today = baghdadDay(),
    month = today.slice(0, 7) + '-01',
    priorEnd = addDays(month, -1);
  const [period, setPeriod] = useState<Period>('week'),
    [initial, setFrom] = useState(addDays(today, -6)),
    [final, setTo] = useState(today);
  const [compare, setCompare] = useState(false);
  const fixed = {
    today: [today, today],
    week: [addDays(today, -6), today],
    month: [month, today],
    previousMonth: [priorEnd.slice(0, 7) + '-01', priorEnd],
    custom: [initial, final],
  };
  const [from, to] = fixed[period];
  const valid = !!(from && to && from <= to && to <= today && from >= addDays(to, -366));
  const path =
    base + '/reports?' + new URLSearchParams({ from, to, ...(compare ? { compare: '1' } : {}) });
  const report = useData<Report>(valid ? path : '');
  const result = report?.data;
  const numbers = new Intl.NumberFormat(locale === 'ar' ? 'ar-IQ' : 'en');
  const rows = (branch: Branch) =>
    Object.entries({ ...branch.summary, ...branch.financial }).flatMap<ReportRow>(([id, value]) =>
      value !== null && typeof value === 'object'
        ? Object.entries(value).map(
            ([kind, count]) => [t(id), entryName(locale, id, kind), count] as const,
          )
        : [[t(id), '', value] as const],
    );
  function download() {
    if (!result) return;
    const cell = (item: unknown) => {
      const value = String(item ?? '');
      return (
        '"' +
        (/^[=+@-]/.test(value) && typeof item !== 'number' ? "'" : '') +
        value.replaceAll('"', '""') +
        '"'
      );
    };
    const data = [
      [t('facility'), t('from'), t('to'), t('metric'), t('category'), t('amountIqd')],
      ...result.branches.flatMap((branch) =>
        rows(branch).map((row) => [branch.name, result.from, result.to, ...row]),
      ),
    ]
      .map((line) => line.map(cell).join(','))
      .join('\r\n');
    const objectUrl = URL.createObjectURL(
      new Blob(['\ufeff', data], { type: 'text/csv;charset=utf-8' }),
    );
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = 'VetOS-' + result.from + '-' + result.to + '.csv';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
  return (
    <div className="ui-form vet-reports-page">
      <section className="ui-card ui-form no-print">
        <div className="vet-fields">
          <label className="field">
            <span>{t('period')}</span>
            <select
              value={period}
              onChange={(e) => {
                const id = (['today', 'week', 'month', 'previousMonth', 'custom'] as const).find(
                  (key) => key === e.target.value,
                );
                if (id) setPeriod(id);
              }}
            >
              {(['today', 'week', 'month', 'previousMonth', 'custom'] as const).map((id) => (
                <option key={id} value={id}>
                  {t(id)}
                </option>
              ))}
            </select>
          </label>
          <label className="vet-template-checkbox">
            <input
              type="checkbox"
              checked={compare}
              onChange={(e) => setCompare(e.target.checked)}
            />
            {t('compare')}
          </label>
          {period === 'custom' && (
            <>
              <label className="field">
                <span>{t('from')}</span>
                <input
                  type="date"
                  max={final}
                  value={initial}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label className="field">
                <span>{t('to')}</span>
                <input
                  type="date"
                  min={initial}
                  max={today}
                  value={final}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
            </>
          )}
        </div>
        {!valid && <p role="alert">{vetError(400, locale)}</p>}
        {!!report?.error && <p role="alert">{vetError(report.error, locale)}</p>}
        <div className="actions">
          <button className="ui-button secondary" disabled={!result} onClick={download}>
            <Download size={18} />
            {t('export')}
          </button>
          <button
            className="ui-button secondary"
            disabled={!result}
            onClick={() => void document.fonts.ready.then(() => window.print())}
          >
            <Printer size={18} />
            {t('exportPdf')}
          </button>
        </div>
      </section>
      {result && (
        <section className="vet-reports-print">
          <style media="print">
            {
              '@page{size:A4;margin:12mm}body:has(.vet-reports-print) :is(.workspace-sidebar,.global-theme,.workspace-heading,.workspace-section-heading,.no-print){display:none!important}body:has(.vet-reports-print) .vet-workspace{display:block!important;background:white;color:black}body:has(.vet-reports-print) .vet-reports-print{color:black;background:white}'
            }
          </style>
          <h2>
            {t('reports')} ·{' '}
            <bdi>
              {result.from} — {result.to}
            </bdi>
          </h2>
          {result.branches.map((branch) => (
            <section className="ui-card" key={branch.branchId}>
              <h3>{branch.name}</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('metric')}</th>
                      <th>{t('category')}</th>
                      <th>{t('value')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows(branch).map(([name, category, value], index) => (
                      <tr key={index}>
                        <td>{name}</td>
                        <td>{category || '—'}</td>
                        <td>{value == null ? '—' : numbers.format(value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </section>
      )}
    </div>
  );
}
function entryName(locale: VetLocale, group: string, value: string) {
  if (group === 'species' || group === 'breeds') return animalText(locale, value);
  if (group === 'visitTypes')
    return (
      vetVisitTypesText[value as keyof typeof vetVisitTypesText]?.[locale === 'ar' ? 0 : 1] ?? value
    );
  if (group === 'stockMovements')
    return vetStockText(locale, value as Parameters<typeof vetStockText>[1]) ?? value;
  return value;
}
export function VetOverviewMetrics({
  base,
  locale,
  canQueue,
  canFinance,
}: {
  base: string;
  locale: VetLocale;
  canQueue: boolean;
  canFinance: boolean;
}) {
  const t = (id: string) => vetFinanceText(locale, id),
    number = new Intl.NumberFormat(locale === 'ar' ? 'ar-IQ' : 'en');
  const queue = useData<VetSchedule>(canQueue ? base + '/appointments' : '');
  const finance = useData<{ totals: { totalIqd: number | null; paidIqd: number | null } }>(
    canFinance ? base + '/invoices' : '',
  );
  return (
    <>
      {queue?.data && (
        <div className="special-stats vet-stats">
          {(['booked', 'waiting', 'inProgress', 'completed'] as const).map((id) => (
            <section className="ui-card" data-tone={{ booked: 'teal', waiting: 'gold', inProgress: 'blue', completed: 'green' }[id]} key={id}>
              <span>
                {t(id === 'booked' ? 'bookings' : id === 'completed' ? 'completedVisits' : id)}
              </span>
              <strong>{number.format(queue.data!.totals[id])}</strong>
            </section>
          ))}
        </div>
      )}
      {finance?.data && (
        <div className="special-stats vet-stats">
          <section className="ui-card">
            <span>{t('invoiced')}</span>
            <strong>
              {number.format(finance.data.totals.totalIqd ?? 0)} {t('iqd')}
            </strong>
          </section>
          <section className="ui-card" data-tone="green">
            <span>{t('paidIqd')}</span>
            <strong>
              {number.format(finance.data.totals.paidIqd ?? 0)} {t('iqd')}
            </strong>
          </section>
        </div>
      )}
    </>
  );
}
