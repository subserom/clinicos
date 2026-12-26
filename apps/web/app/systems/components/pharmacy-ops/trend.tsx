import { Empty, money } from '../shared';

export type PharmacyTrendRow = { label: string; sales: number; purchases: number; today?: boolean };

export default function PharmacyTrend({
  rows,
  primary = 'المبيعات',
  secondary,
}: {
  rows: PharmacyTrendRow[];
  primary?: string;
  secondary?: string;
}) {
  if (!rows.some((row) => row.sales || (secondary && row.purchases)))
    return <Empty>لا توجد عمليات مسجلة خلال الفترة.</Empty>;
  const max = Math.max(
    1,
    ...rows.flatMap((row) => [Math.abs(row.sales), secondary ? Math.abs(row.purchases) : 0]),
  );
  return (
    <div className="pharmacy-plot" aria-label={secondary ? primary + ' و' + secondary : primary}>
      {rows.map((row) => (
        <div key={row.label} className="pharmacy-plot-day" data-today={row.today || undefined}>
          <div className="pharmacy-plot-bars">
            <span
              title={primary + ' ' + money(row.sales)}
              className="pharmacy-plot-sale"
              data-negative={row.sales < 0 || undefined}
              style={{ height: (Math.abs(row.sales) / max) * 100 + '%' }}
            />
            {secondary && (
              <span
                title={secondary + ' ' + money(row.purchases)}
                className="pharmacy-plot-purchase"
                data-negative={row.purchases < 0 || undefined}
                style={{ height: (Math.abs(row.purchases) / max) * 100 + '%' }}
              />
            )}
          </div>
          <small>{row.label}</small>
        </div>
      ))}
    </div>
  );
}
