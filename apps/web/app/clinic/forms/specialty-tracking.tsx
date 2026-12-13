'use client';
import { useState } from 'react';
import type {
  MedicalFormDefinition,
  MedicalValues,
} from '../../../../../packages/contracts/src/medical-forms';
import {
  bloodPoints,
  cigarettePackYears,
  weightPoints,
  type BloodPoint,
  type SpecialtyTracking,
  type WeightPoint,
} from '../../../../../packages/contracts/src/specialty-tracking';

const format = new Intl.NumberFormat('ar-IQ', { maximumFractionDigits: 2 });
const shown = (value?: number) => (value === undefined ? '—' : format.format(value));
const byDay = <T extends { day: string }>(a: T, b: T) => a.day.localeCompare(b.day);
const metrics = [
  ['weight', 'الوزن', 'kg'],
  ['bmi', 'مؤشر كتلة الجسم BMI', 'kg/m²'],
  ['waist', 'محيط الخصر', 'cm'],
  ['fat', 'نسبة الدهون', '%'],
] as const;
type WeightMetric = (typeof metrics)[number][0];

function WeightChart({
  rows,
  metric,
  label,
}: {
  rows: WeightPoint[];
  metric: WeightMetric;
  label: string;
}) {
  const points = rows.flatMap((row) =>
    row[metric] === undefined ? [] : [{ day: row.day, value: row[metric] }],
  );
  if (!points.length) return <p>لا تتوفر قياسات لهذا المؤشر.</p>;
  const time = (day: string) => Date.parse(day + 'T00:00:00Z');
  const first = time(points[0].day),
    span = Math.max(1, time(points.at(-1)!.day) - first);
  const low = Math.min(...points.map((p) => p.value));
  const range = Math.max(0.1, Math.max(...points.map((p) => p.value)) - low);
  const xy = points.map((p) => ({
    ...p,
    x: 28 + ((time(p.day) - first) / span) * 300,
    y: 125 - ((p.value - low) / range) * 100,
  }));
  return (
    <svg
      role="img"
      aria-label={'منحنى ' + label}
      viewBox="0 0 360 150"
      style={{ width: '100%', maxWidth: 480 }}
    >
      <path d="M28 18V125H332" stroke="currentColor" fill="none" />
      <polyline
        points={xy.map((p) => p.x + ',' + p.y).join(' ')}
        stroke="var(--green)"
        strokeWidth="2"
        fill="none"
      />
      {xy.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="4" fill="currentColor">
          <title>
            {p.day} · {shown(p.value)}
          </title>
        </circle>
      ))}
    </svg>
  );
}

function WeightHistory({ rows, currentId }: { rows: WeightPoint[]; currentId: string }) {
  const [metric, setMetric] = useState<WeightMetric>('weight');
  if (!rows.length) return <p>لا توجد قياسات محفوظة أو مدخلة لهذه الزيارة.</p>;
  const ordered = [...rows].sort(byDay);
  const label = metrics.find(([key]) => key === metric)!;
  let initial: number | undefined, previous: number | undefined;
  return (
    <div className="form">
      <p>حساب BMI يعتمد على الوزن بالكيلوغرام والطول بالسنتيمتر من العلامات الحيوية.</p>
      <label className="field">
        <span>مقياس منحنى المتابعة</span>
        <select value={metric} onChange={(event) => setMetric(event.target.value as WeightMetric)}>
          {metrics.map(([key, name, unit]) => (
            <option value={key} key={key}>
              {name} ({unit})
            </option>
          ))}
        </select>
      </label>
      <WeightChart rows={ordered} metric={metric} label={label[1]} />
      <div className="table-wrap" tabIndex={0} role="region" aria-label="جدول متابعة القياسات">
        <table>
          <thead>
            <tr>
              <th>التاريخ والمصدر</th>
              {metrics.map(([key, name, unit]) => (
                <th key={key}>
                  {name} ({unit})
                </th>
              ))}
              <th>الفرق عن السابق ({label[2]})</th>
              <th>الفرق عن أول قياس معروض ({label[2]})</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((row, i) => {
              const value = row[metric];
              const fromPrevious =
                value === undefined || previous === undefined ? undefined : value - previous;
              const fromFirst =
                value === undefined || initial === undefined ? undefined : value - initial;
              if (value !== undefined) {
                initial ??= value;
                previous = value;
              }
              return (
                <tr key={i}>
                  <td>
                    {row.day} · {row.visitId === currentId ? 'الزيارة المعروضة' : 'زيارة سابقة'}
                  </td>
                  {metrics.map(([key]) => (
                    <td key={key}>{shown(row[key])}</td>
                  ))}
                  <td>{shown(fromPrevious)}</td>
                  <td>{shown(fromFirst)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BloodHistory({ rows, currentId }: { rows: BloodPoint[]; currentId: string }) {
  const [selected, setSelected] = useState('');
  if (!rows.length) return <p>لا توجد قياسات دموية مؤرخة للمقارنة.</p>;
  const groupKey = (row: BloodPoint) => row.metric + ' · ' + row.unit;
  const groups = [...new Set(rows.map(groupKey))];
  const group = groups.includes(selected) ? selected : groups[0];
  const series = rows.filter((row) => groupKey(row) === group).sort(byDay);
  return (
    <div className="form">
      <label className="field">
        <span>المؤشر والوحدة</span>
        <select value={group} onChange={(event) => setSelected(event.target.value)}>
          {groups.map((key) => (
            <option key={key}>{key}</option>
          ))}
        </select>
      </label>
      <table>
        <thead>
          <tr>
            <th>التاريخ</th>
            <th>القيمة</th>
            <th>المصدر</th>
          </tr>
        </thead>
        <tbody>
          {series.map((row, i) => (
            <tr key={i}>
              <td>{row.day}</td>
              <td>
                {shown(row.value)} {row.unit}
              </td>
              <td>{row.visitId === currentId ? 'الزيارة المعروضة' : 'زيارة سابقة'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SpecialtyTrackingPanel({
  definition,
  values,
  tracking,
}: {
  definition: MedicalFormDefinition;
  values: MedicalValues;
  tracking?: SpecialtyTracking;
}) {
  const smoking = definition.fields.some((field) => field.id === 'smokingHistory');
  if (!tracking && !smoking) return null;
  return (
    <>
      {smoking && (
        <p>
          <b>Pack-years </b>
          <output>{shown(cigarettePackYears(values.cigarettesPerDay, values.smokingYears))}</output>
          <small> · عدد السجائر يومياً ÷ ٢٠ × سنوات تدخين السجائر.</small>
        </p>
      )}
      {tracking?.weights && (
        <details>
          <summary>القياسات ومتابعة التقدّم</summary>
          <WeightHistory
            currentId={tracking.visitId}
            rows={[
              ...tracking.weights,
              ...weightPoints(definition, values, tracking.day, tracking.visitId),
            ]}
          />
        </details>
      )}
      {tracking?.blood && (
        <details>
          <summary>مقارنة نتائج الدم حسب التاريخ والوحدة</summary>
          <BloodHistory
            currentId={tracking.visitId}
            rows={[...tracking.blood, ...bloodPoints(definition, values, tracking.visitId)]}
          />
        </details>
      )}
    </>
  );
}
