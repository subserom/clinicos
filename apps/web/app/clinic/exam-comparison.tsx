'use client';

import { useState } from 'react';
import { orderKinds } from '../../../../packages/contracts/src/clinical-documents';
import { type Actions, ErrorBox, Panel, useLoad } from './shared';

type Result = {
  id: string;
  visitId: string;
  kind: keyof typeof orderKinds;
  title: string;
  createdAt: string;
  text: string;
  numericValue: number | null;
  unit: string | null;
  hasAttachment: boolean;
};
const resultTime = new Intl.DateTimeFormat('ar-IQ', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Baghdad',
});
const formatTime = (value: string) => resultTime.format(new Date(value));
const resultNumber = (value: number) =>
  value.toLocaleString('ar-IQ', { maximumSignificantDigits: 15 });

export default function ExamComparison({
  patientId,
  actions: a,
}: {
  patientId: string;
  actions: Actions;
}) {
  const { value, error, loading } = useLoad<Result[]>(
    a.api,
    `patients/${patientId}/exam-results`,
    a.tick,
  );
  const [kind, setKind] = useState('');
  const [olderId, setOlder] = useState('');
  const [newerId, setNewer] = useState('');
  const groups = new Map<string, Result[]>();
  for (const result of value ?? []) {
    const key = JSON.stringify([result.kind, result.title.trim()]);
    const items = groups.get(key);
    if (items) items.push(result);
    else groups.set(key, [result]);
  }
  const comparable = [...groups].filter(([, results]) => results.length >= 2);
  const selected = comparable.find(([key]) => key === kind) ?? comparable[0];
  const choices = selected?.[1] ?? [];
  const newer = choices.find((row) => row.id === newerId) ?? choices[0];
  const older =
    choices.find((row) => row.id !== newer?.id && row.id === olderId) ??
    choices.find((row) => row.id !== newer?.id);
  const canCompare =
    older?.numericValue != null &&
    newer?.numericValue != null &&
    !!older.unit &&
    older.unit === newer.unit;

  return (
    <Panel title="مقارنة نتائج الفحوص">
      <ErrorBox message={error} />
      {loading && <p role="status">جارٍ تحميل النتائج…</p>}
      {value && !selected && <p>تتوفر المقارنة عند تسجيل نتيجتين للفحص نفسه.</p>}
      {selected && newer && older && (
        <>
          <div className="clinic-form-grid">
            <label className="field">
              <span>الفحص</span>
              <select
                value={selected[0]}
                onChange={(event) => {
                  setKind(event.target.value);
                  setNewer('');
                  setOlder('');
                }}
              >
                {comparable.map(([key, results]) => (
                  <option key={key} value={key}>
                    {results[0].title} · {orderKinds[results[0].kind]}
                  </option>
                ))}
              </select>
            </label>
            {[
              { label: 'النتيجة الأولى', current: older, other: newer, pick: setOlder },
              { label: 'النتيجة الثانية', current: newer, other: older, pick: setNewer },
            ].map(({ label, current, other, pick }) => (
              <label className="field" key={label}>
                <span>{label}</span>
                <select value={current.id} onChange={(event) => pick(event.target.value)}>
                  {choices.map((row, index) => (
                    <option key={row.id} value={row.id} disabled={row.id === other.id}>
                      {formatTime(row.createdAt)} · {index + 1}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>تاريخ النتيجة</th>
                  <th>القيمة والوحدة</th>
                  <th>التقرير</th>
                </tr>
              </thead>
              <tbody>
                {[older, newer].map((row) => (
                  <tr key={row.id}>
                    <td>{formatTime(row.createdAt)}</td>
                    <td>
                      {row.numericValue != null && row.unit ? (
                        <bdi>
                          {resultNumber(row.numericValue)} {row.unit}
                        </bdi>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <span className="preserve-lines">{row.text || '—'}</span>
                      {row.hasAttachment && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() =>
                            a.openVisit(
                              row.visitId,
                              a.viewResultInWorkbench ? { resultId: row.id } : undefined,
                            )
                          }
                        >
                          عرض المرفق في الزيارة
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canCompare ? (
            <p>
              الفرق (الثانية − الأولى):{' '}
              <bdi>
                {resultNumber(newer.numericValue! - older.numericValue!)} {newer.unit}
              </bdi>
            </p>
          ) : (
            <p>يتطلب حساب الفرق قيمتين رقميتين بوحدة قياس متطابقة.</p>
          )}
        </>
      )}
    </Panel>
  );
}
