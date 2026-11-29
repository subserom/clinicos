'use client';
import { useEffect, useState } from 'react';
import { Clock3, Maximize, ArrowRight } from 'lucide-react';
import { SystemIcon } from '../components/ui/system-icon';
import './screen.css';
type DisplayData = {
  system: string;
  title: string;
  specialty: string;
  rows: {
    id: string;
    number: number;
    name: string;
    current: boolean;
    called?: boolean;
    calledAt?: string | null;
    destination: string;
    room: string;
  }[];
};
export default function WaitingDisplay({
  initial,
  endpoint,
  back,
  combined,
}: {
  initial: DisplayData;
  endpoint: string;
  back: string;
  combined: boolean;
}) {
  const [data, setData] = useState(initial),
    [now, setNow] = useState<Date | null>(null),
    [page, setPage] = useState(0),
    [error, setError] = useState(''),
    [denied, setDenied] = useState(false);
  useEffect(() => {
    setNow(new Date());
    const clock = setInterval(() => setNow(new Date()), 1000),
      abort = new AbortController();
    let pending = false;
    const update = async () => {
      if (pending) return;
      pending = true;
      try {
        const r = await fetch(endpoint, {
          cache: 'no-store',
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(8000)]),
        });
        if (r.status === 401 || r.status === 403) {
          setDenied(true);
          setData((d) => ({ ...d, rows: [] }));
          setError('انتهت صلاحية عرض البيانات. سجّل الدخول بحساب مخوّل.');
          return;
        }
        if (!r.ok) throw Error();
        setDenied(false);
        setData(await r.json());
        setError('');
      } catch (e) {
        if (!abort.signal.aborted) setError('تعذّر التحديث — تظهر آخر بيانات متاحة');
      } finally {
        pending = false;
      }
    };
    const poll = setInterval(() => void update(), 10000),
      rotate = setInterval(() => setPage((p) => p + 1), 15000);
    return () => {
      clearInterval(clock);
      clearInterval(poll);
      clearInterval(rotate);
      abort.abort();
    };
  }, [endpoint]);
  const count = Math.max(1, Math.ceil(data.rows.length / 14)),
    items = data.rows.slice((page % count) * 14, (page % count) * 14 + 14),
    n = (v: number) => new Intl.NumberFormat('ar-IQ').format(v).padStart(2, '٠');
  return (
    <main className="waiting-screen" dir="rtl">
      <header className="waiting-header">
        <div className="waiting-brand">
          <SystemIcon system={data.system} />
          <span dir="ltr">{data.system}</span>
        </div>
        <div className="waiting-title">
          <h1>{data.title}</h1>
          <p>{data.specialty}</p>
        </div>
        <time dateTime={now?.toISOString()}>
          <Clock3 />
          {now
            ? new Intl.DateTimeFormat('ar-IQ', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Asia/Baghdad',
              }).format(now)
            : 'توقيت بغداد'}
        </time>
      </header>
      <section className="waiting-grid" aria-label="تسلسل المراجعين">
        {items.map((r) => (
          <article
            className={'waiting-person' + (r.current ? ' current' : r.called ? ' called' : '')}
            key={r.id}
          >
            <strong>{n(r.number)}</strong>
            <div>
              <h2>{r.name}</h2>
              {r.called && (
                <p className="waiting-called" key={r.calledAt}>
                  تم النداء
                </p>
              )}
              {combined && (
                <p>
                  {r.destination}
                  {r.room ? ' · ' + r.room : ''}
                </p>
              )}
            </div>
            {r.current && <span className="sr-only">حان دوره</span>}
          </article>
        ))}
      </section>
      {!items.length && (
        <p className="waiting-empty">
          {denied
            ? 'انتهت صلاحية العرض. افتح التطبيق وسجّل الدخول بحساب مخوّل.'
            : 'لا يوجد مراجعين في الانتظار'}
        </p>
      )}
      <footer className="waiting-controls">
        <a href={back} aria-label="العودة لمساحة العمل">
          <ArrowRight />
        </a>
        <button
          type="button"
          aria-label="ملء الشاشة"
          onClick={() => {
            void document.documentElement
              .requestFullscreen?.()
              .catch(() => setError('استخدم زر ملء الشاشة في المتصفح.'));
          }}
        >
          <Maximize />
        </button>
        <span>
          {error || (count > 1 ? `صفحة ${(page % count) + 1} / ${count}` : 'تحديث تلقائي')}
        </span>
      </footer>
    </main>
  );
}
