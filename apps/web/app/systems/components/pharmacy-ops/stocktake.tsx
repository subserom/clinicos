'use client';

import { useEffect, useState } from 'react';
import type { PharmacyDraft } from '../../../../../../packages/contracts/src/pharmacy-operations';
import type { OpsProps } from './context';
import { api, date, Empty, number, Stats } from '../shared';

type CountLine = { batchId: string; expected: number; counted: number };
type CountPayload = { reason: string; lines: CountLine[] };
type Draft = PharmacyDraft<CountPayload>;

export default function StockCount({ a, base }: { a: OpsProps; base: string }) {
  const batches = a.data.products.flatMap((product) =>
    product.batches.map((batch) => ({ ...batch, name: product.name, unit: product.unit })),
  );
  const [batchId, selectBatch] = useState('');
  const [lines, setLines] = useState<CountLine[]>([]);
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState<{ id: string; version?: number }>();
  const [available, setAvailable] = useState<Draft[]>([]);
  const [history, setHistory] = useState<
    { id: string; createdAt: string; reason: string; lines: CountLine[] }[]
  >([]);
  const [historical, selectHistorical] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const path = base + '/operations/drafts/count';
  useEffect(() => {
    const controller = new AbortController();
    void api(path, undefined, 'GET', controller.signal)
      .then((rows: Draft[]) => setAvailable(rows))
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [path]);

  useEffect(() => {
    const controller = new AbortController();
    void api(base + '/operations/counts', undefined, 'GET', controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setHistory(rows);
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [base, a.data]);
  const archive = history.find((record) => record.id === historical);
  const reset = () => {
    setLines([]);
    setReason('');
    setDraft(undefined);
    setNotice('');
  };
  const selected = batches.find((batch) => batch.id === batchId);
  const differences = lines.filter((line) => line.expected !== line.counted);
  const conflict = lines.some(
    (line) => batches.find((batch) => batch.id === line.batchId)?.quantity !== line.expected,
  );
  const valid =
    lines.length > 0 &&
    reason.trim().length >= 3 &&
    lines.every(
      ({ counted }) => Number.isInteger(counted) && counted >= 0 && counted <= 1000000000,
    );

  return (
    <>
      <Stats
        items={[
          { label: 'التشغيلات المشمولة', value: lines.length },
          { label: 'الأرصدة المطابقة', value: lines.length - differences.length },
          { label: 'الأرصدة المختلفة', value: differences.length, warning: differences.length > 0 },
          {
            label: 'صافي الفرق',
            value: number(lines.reduce((sum, line) => sum + line.counted - line.expected, 0)),
          },
        ]}
      />
      <div className="pharmacy-split">
        <section className="ui-card control-stack">
          <h2>تفاصيل الجرد الحالي</h2>
          <div className="actions">
            <button
              className="ui-button secondary"
              type="button"
              disabled={saving}
              onClick={() => {
                if (!lines.length || window.confirm('بدء جرد جديد وإغلاق الجرد المفتوح؟')) reset();
              }}
            >
              بدء جرد جديد
            </button>
            {draft?.version !== undefined && (
              <span className="special-badge warn">مسودة محفوظة</span>
            )}
          </div>
          <label className="field">
            تشغيلة الجرد
            <select
              aria-label="تشغيلة الجرد"
              value={batchId}
              onChange={(event) => selectBatch(event.target.value)}
            >
              <option value="">اختر تشغيلة</option>
              {batches
                .filter((batch) => !lines.some((line) => line.batchId === batch.id))
                .map((batch) => (
                  <option key={batch.id} value={batch.id}>
                    {batch.name} — {batch.batch}
                  </option>
                ))}
            </select>
          </label>
          <button
            className="ui-button secondary"
            type="button"
            disabled={!selected || lines.length >= 100 || saving}
            onClick={() => {
              if (!selected) return;
              setLines([
                ...lines,
                { batchId: selected.id, expected: selected.quantity, counted: selected.quantity },
              ]);
              selectBatch('');
            }}
          >
            إضافة تشغيلة للجرد
          </button>
          <label className="field">
            سبب تسوية المخزون
            <input
              dir="auto"
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <h3>المسودات المحفوظة</h3>
          {available.length ? (
            available.map((row) => (
              <button
                key={row.id}
                className="ui-button secondary"
                type="button"
                disabled={saving}
                onClick={() => {
                  if (lines.length && !window.confirm('فتح هذه المسودة وإغلاق الجرد الحالي؟'))
                    return;
                  setLines(row.payload.lines);
                  setReason(row.payload.reason);
                  setDraft({ id: row.id, version: row.version });
                }}
              >
                {date(row.updatedAt)} · {row.payload.reason}
              </button>
            ))
          ) : (
            <p>لا توجد مسودات جرد.</p>
          )}
          <h3>آخر الجرد المعتمد</h3>
          <select
            aria-label="سجل الجرد المعتمد"
            value={historical}
            onChange={(e) => selectHistorical(e.target.value)}
          >
            <option value="">اختر جردًا معتمدًا</option>
            {history.map((row) => (
              <option key={row.id} value={row.id}>
                {date(row.createdAt)} · {row.reason}
              </option>
            ))}
          </select>
          {archive && (
            <ul>
              {archive.lines.map((line) => {
                const batch = batches.find((candidate) => candidate.id === line.batchId);
                return (
                  <li key={line.batchId}>
                    {batch?.name || 'تشغيلة تاريخية'} · <bdi>{batch?.batch}</bdi> · الفرق{' '}
                    {number(line.counted - line.expected)}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="ui-card control-stack">
          <h2>مراجعة الكميات</h2>
          {lines.length ? (
            <div className="special-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>الصنف والتشغيلة</th>
                    <th>رصيد النظام</th>
                    <th>الرصيد الفعلي</th>
                    <th>الفرق</th>
                    <th>الإجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, index) => {
                    const batch = batches.find((value) => value.id === line.batchId);
                    const changed = batch?.quantity !== line.expected;
                    return (
                      <tr key={line.batchId}>
                        <td>
                          {batch?.name || 'تشغيلة غير متاحة'}
                          <small>
                            <bdi>{batch?.batch}</bdi>
                          </small>
                        </td>
                        <td>
                          {number(line.expected)}
                          {changed && <small>الحالي {batch ? number(batch.quantity) : '—'}</small>}
                        </td>
                        <td>
                          <input
                            aria-label={'الكمية الفعلية بالجرد ' + (batch?.batch || '')}
                            type="number"
                            min={0}
                            max={1000000000}
                            value={line.counted}
                            onChange={(event) => {
                              setLines(
                                lines.map((other, i) =>
                                  i !== index
                                    ? other
                                    : { ...other, counted: Number(event.target.value) },
                                ),
                              );
                            }}
                          />
                        </td>
                        <td>{number(line.counted - line.expected)}</td>
                        <td>
                          <div className="actions compact">
                            {batch && changed && (
                              <button
                                className="ui-button secondary"
                                type="button"
                                onClick={() => {
                                  setLines(
                                    lines.map((other) =>
                                      other === line
                                        ? { ...line, expected: batch.quantity }
                                        : other,
                                    ),
                                  );
                                }}
                              >
                                اعتماد الرصيد المعروض بعد المراجعة
                              </button>
                            )}
                            <button
                              className="ui-button secondary"
                              type="button"
                              onClick={() => setLines(lines.filter((other) => other !== line))}
                            >
                              إزالة من الجرد
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>أضف التشغيلات التي تريد جردها.</Empty>
          )}
          {conflict && (
            <p className="special-notice" role="alert">
              تغيّر رصيد تشغيلة أثناء الجرد. راجع رصيدها المعروض قبل الاعتماد.
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {error && (
            <p className="ui-error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button
              type="button"
              className="ui-button secondary"
              disabled={!valid || saving}
              onClick={async () => {
                setSaving(true);
                setError('');
                const ref = draft || { id: crypto.randomUUID() };
                setDraft(ref);
                try {
                  const saved: Draft = await api(path, { ...ref, payload: { reason, lines } });
                  setDraft({ id: saved.id, version: saved.version });
                  setAvailable((old) => [saved, ...old.filter((item) => item.id !== saved.id)]);
                  setNotice('تم حفظ مسودة الجرد.');
                } catch (failure) {
                  setError((failure as Error).message);
                } finally {
                  setSaving(false);
                }
              }}
            >
              حفظ المسودة
            </button>
            <button
              type="button"
              className="ui-button"
              disabled={!valid || conflict || saving}
              onClick={async () => {
                if (!window.confirm('اعتماد الجرد وتسجيل فروقات المخزون؟')) return;
                const ref = draft?.version !== undefined ? draft : undefined;
                if (await a.run('counts', { lines, reason, draft: ref })) {
                  setAvailable((rows) => rows.filter((row) => row.id !== ref?.id));
                  reset();
                }
              }}
            >
              اعتماد التسوية
            </button>
          </div>
        </section>
      </div>
    </>
  );
}
