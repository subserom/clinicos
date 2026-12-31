import { ChartNoAxesCombined, ChartPie, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PharmacyReport } from '../../../../../../packages/contracts/src/pharmacy-accounts';
import { date, money, number } from '../shared';

type Table = PharmacyReport['tables'][number];
const shortDay = (day: string) => number(+day.slice(8)) + '/' + number(+day.slice(5, 7));

/** Aggregate contiguous trading days for long ranges. All calculations use unrounded dinars. */
function series(rows: Table['rows']) {
  const size = Math.max(1, Math.ceil(rows.length / 10));
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => {
    const group = rows.slice(index * size, (index + 1) * size);
    const day = group[0].id;
    const end = group[group.length - 1].id;
    return {
      label: shortDay(day),
      description: date(day) + (day === end ? '' : ' – ' + date(end)),
      net: group.reduce((sum, r) => sum + Number(r.cells[4]), 0),
      profit: group.reduce((sum, r) => sum + Number(r.cells[6]), 0),
    };
  });
}

export function ProfitChart({ table }: { table: Table }) {
  const totals = table.totals!;
  const partial = Number(totals[7]) > 0;
  const margin = !partial && Number(totals[4]) > 0 ? Number(totals[6]) / Number(totals[4]) : null;
  const best = table.rows.reduce<Table['rows'][number] | undefined>(
    (best, r) => (!best || Number(r.cells[6]) > Number(best.cells[6]) ? r : best),
    undefined,
  );
  const points = series(table.rows);
  const values = points.flatMap((item) => [item.net, item.profit]);
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const factor = Math.max(max, -min) >= 1000000 ? 1000000 : Math.max(max, -min) >= 1000 ? 1000 : 1;
  const span = max - min || 1;
  const y = (v: number) => 206 - ((v - min) * 178) / span;
  const x = (n: number) => (points.length === 1 ? 248 : 60 + (n * 376) / (points.length - 1));
  const line = points.map(({ net }, n) => x(n) + ',' + y(net)).join(' ');
  const grouped = points.length < table.rows.length;

  return (
    <section className="ui-card pr-panel pr-profit">
      <header>
        <h2>
          <ChartNoAxesCombined size={18} />
          {grouped ? 'مقارنة الفترات' : 'مقارنة يومية'}
        </h2>
        <small>
          {factor === 1000000
            ? 'بالمليون د.ع'
            : factor === 1000
              ? 'بالألف د.ع'
              : 'بالدينار العراقي'}
        </small>
      </header>
      <div className="pr-legend">
        <span>صافي المبيعات</span>
        <span>{partial ? 'مجمل الربح الجزئي' : 'مجمل الربح'}</span>
      </div>
      {best && (
        <svg
          className="pr-chart"
          viewBox="0 0 466 250"
          direction="ltr"
          role="img"
          aria-label="مقارنة صافي المبيعات ومجمل الربح"
        >
          {Array.from({ length: 5 }, (_, n) => {
            const v = min + (span * n) / 4;
            return (
              <g key={n}>
                <line
                  x1="49"
                  x2="453"
                  y1={y(v)}
                  y2={y(v)}
                  stroke="var(--border)"
                  strokeDasharray="4 5"
                />
                <text x={44} y={y(v) + 4} textAnchor="end">
                  {number(Number((v / factor).toPrecision(3)))}
                </text>
              </g>
            );
          })}
          <line x1="49" x2="453" y1={y(0)} y2={y(0)} stroke="var(--muted)" />
          {points.map(({ profit, label, description, net }, n) => (
            <g key={description}>
              <title>
                {description} · صافي المبيعات {money(net)} · الربح {money(profit)}
              </title>
              <rect
                x={x(n) - 11}
                width={22}
                rx="4"
                y={Math.min(y(0), y(profit))}
                height={Math.abs(y(profit) - y(0))}
                fill={profit < 0 ? 'var(--danger)' : 'var(--pr-profit)'}
              />
              <text x={x(n)} y={232} textAnchor="middle">
                {label}
              </text>
            </g>
          ))}
          <polyline fill="none" stroke="var(--pr-sales)" strokeWidth={2.5} points={line} />
          {points.map(({ description, net }, n) => (
            <circle
              key={description}
              cx={x(n)}
              cy={y(net)}
              r="3.5"
              fill="var(--panel)"
              stroke="var(--pr-sales)"
              strokeWidth="2"
            >
              <title>
                {description} · {money(net)}
              </title>
            </circle>
          ))}
        </svg>
      )}
      {grouped && (
        <small>يبدأ كل عمود بالتاريخ المبيّن تحته ويجمع أيام النشاط حتى العمود التالي.</small>
      )}
      <div className="pr-highlight">
        <div>
          هامش مجمل الربح
          <strong>{margin === null ? '—' : number(Math.round(margin * 1000) / 10) + '٪'}</strong>
        </div>
        <div>
          {partial ? (
            'فواتير بتكلفة غير موثّقة'
          ) : (
            <>أعلى ربح {best && <bdi>· {shortDay(best.id)}</bdi>}</>
          )}
          <strong>
            {partial ? number(Number(totals[7])) : best ? money(Number(best.cells[6])) : '—'}
          </strong>
        </div>
      </div>
      <p className={'pr-note' + (partial ? ' pr-caution' : '')}>
        <Info size={16} />
        {partial
          ? 'الربح جزئي قبل المصروفات. استُبعدت الفواتير التي تنقصها التكلفة ولم يُحسب الهامش.'
          : 'مجمل الربح قبل المصروفات. تُخصم المرتجعات وتُسوّى التكلفة في تاريخ تسجيل المرتجع.'}
      </p>
    </section>
  );
}

export function DebtChart({ table, action }: { table: Table; action?: ReactNode }) {
  const total = Number(table.totals![2]);
  const openShare = total ? (Number(table.rows[0].cells[2]) / total) * 100 : 0;
  return (
    <section className="ui-card pr-panel pr-debt">
      <header>
        <h2>
          <ChartPie size={18} />
          {table.title}
        </h2>
        {action}
      </header>
      <div
        className="pr-donut"
        style={{
          background: total
            ? 'conic-gradient(var(--pr-open) ' + openShare + '%, var(--pr-partial) 0)'
            : 'var(--border)',
        }}
      >
        <div>
          <small>إجمالي المتبقي</small>
          <strong>{number(total)}</strong>
          <small>دينار عراقي</small>
        </div>
      </div>
      <div className="pr-slices">
        {table.rows.map(({ id, cells }) => (
          <div key={id}>
            <span>
              {cells[0]} · عدد الفواتير {number(Number(cells[1]))}
            </span>
            <strong>{money(Number(cells[2]))}</strong>
          </div>
        ))}
      </div>
      <p className="pr-note">
        <Info size={16} />
        يعكس الرسم الرصيد المتبقي حالياً على الفواتير، حتى لو صدرت قبل الفترة المختارة.
      </p>
    </section>
  );
}
