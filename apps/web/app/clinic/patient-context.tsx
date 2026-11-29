'use client';
import { useEffect, useState } from 'react';
import { type Api, type Visit, Panel, ErrorBox, describeError, date, num } from './shared';
export default function PatientContext({
  api,
  visit,
  open,
}: {
  api: Api;
  visit: Visit;
  open: (v: Visit) => void;
}) {
  const [history, setHistory] = useState<{
      total: number;
      rows: { id: string; createdAt: string; completedAt: string | null; doctorName: string }[];
    }>(),
    [page, setPage] = useState(1),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0),
    [now, setNow] = useState(Date.now());
  useEffect(() => setPage(1), [visit.id]);
  useEffect(() => {
    let alive = true;
    setError('');
    setHistory(undefined);
    void api<any>(`visits/${visit.id}/patient-history?page=${page}`)
      .then((v) => {
        if (alive) setHistory(v);
      })
      .catch((e) => {
        if (alive) setError(describeError(e));
      });
    return () => {
      alive = false;
    };
  }, [api, visit.id, page, retry]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const q = visit.queue as any;
  const minutes = q?.arrivedAt
    ? Math.max(
        0,
        Math.floor(
          ((q.startedAt ? Date.parse(q.startedAt) : now) - Date.parse(q.arrivedAt)) / 60000,
        ),
      )
    : null;
  return (
    <Panel title="زيارات المريض والدور">
      <p>عدد الزيارات الكلي: {history ? num(history.total) : 'جارٍ التحميل…'}</p>
      <p>
        التسلسل: {q?.number ? num(q.number) : 'غير متاح'} · مدة الانتظار:{' '}
        {minutes === null ? 'غير متاحة' : num(minutes) + ' دقيقة'}
      </p>
      <ErrorBox message={error} />
      {error && (
        <button className="button secondary" onClick={() => setRetry((v) => v + 1)}>
          إعادة المحاولة
        </button>
      )}
      {!history && !error && <p role="status">جارٍ تحميل الزيارات…</p>}
      {history?.rows
        .filter((v) => v.id !== visit.id)
        .map((v) => (
          <button
            className="button secondary"
            key={v.id}
            onClick={() =>
              void api<Visit>(`visits/${v.id}`)
                .then(open)
                .catch((e) => setError(describeError(e)))
            }
          >
            {date(v.createdAt)} · {v.doctorName} · {v.completedAt ? 'مكتملة' : 'مسودة'}
          </button>
        ))}
      {history?.total === 1 && <p>لا توجد زيارات سابقة.</p>}
      <div className="clinic-actions">
        <button className="text-button" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
          السابق
        </button>
        <button
          className="text-button"
          disabled={!history || page * 10 >= history.total}
          onClick={() => setPage((p) => p + 1)}
        >
          المزيد من الزيارات
        </button>
      </div>
    </Panel>
  );
}
