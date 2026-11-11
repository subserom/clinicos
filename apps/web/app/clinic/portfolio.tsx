'use client';
import { useEffect, useState } from 'react';
import { baghdadDay } from '../../../../packages/config/src/clinic-time';
type Row = {
  id: string;
  organizationId: string;
  name: string;
  address: string;
  patients: number;
  bookings: number;
  completed: number;
  received: number;
  expenses: number;
  completionRate: number;
  staff: { name: string; username: string; role: string }[];
};
const n = (v: number) => new Intl.NumberFormat('ar-IQ').format(v);
export default function PortfolioPanel() {
  const [data, setData] = useState<Row[]>([]),
    [selected, setSelected] = useState<string[] | null>(null),
    [tab, setTab] = useState('المقارنة'),
    [error, setError] = useState(''),
    [from, setFrom] = useState(baghdadDay().slice(0, 7) + '-01'),
    [to, setTo] = useState(baghdadDay());
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetch(`/api/clinic-portfolio?from=${from}&to=${to}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        setData((await r.json()).rows);
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setError('تعذّر تحميل ملخص العيادات.');
      });
    return () => controller.abort();
  }, [from, to]);
  const rows = data.filter((r) => selected === null || selected.includes(r.id));
  return (
    <aside className="ui-card clinic-portfolio">
      <h2>متابعة العيادات</h2>
      <p>ملخص عياداتك المصرّح بها. اختر العيادات والفترة للمقارنة.</p>
      <div className="portfolio-period">
        <label>
          من
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          إلى
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <fieldset>
        <legend>عيادات المقارنة</legend>
        {data.map((r) => (
          <label key={r.id}>
            <input
              type="checkbox"
              checked={selected === null || selected.includes(r.id)}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...(selected ?? data.map((r) => r.id)), r.id]
                    : (selected ?? data.map((r) => r.id)).filter((id) => id !== r.id),
                )
              }
            />
            {r.name} — {r.address}
          </label>
        ))}
      </fieldset>
      <div className="tabs">
        {['المقارنة', 'الحسابات', 'الموظفون', 'المراجعون'].map((t) => (
          <button key={t} aria-selected={t === tab} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {!data.length && !error && <p>لا يوجد ملخص متاح حالياً.</p>}
      {data.length > 0 && !rows.length && <p>اختر عيادة لعرض التفاصيل.</p>}
      {rows.map((r) => (
        <article key={r.id}>
          <h3>{r.name}</h3>
          <small>{r.address}</small>
          {tab === 'الحسابات' ? (
            <p>
              المقبوض {n(r.received)} د.ع · المصروف {n(r.expenses)} د.ع · الصافي النقدي{' '}
              {n(r.received - r.expenses)} د.ع
            </p>
          ) : tab === 'الموظفون' ? (
            r.staff.map((s, i) => (
              <p key={i}>
                {s.name} —{' '}
                {(
                  {
                    Owner: 'مالك العيادة',
                    Doctor: 'الطبيب',
                    Receptionist: 'السكرتير',
                    Administrator: 'المسؤول',
                    Auditor: 'مدقق',
                  } as Record<string, string>
                )[s.role] || s.role}
              </p>
            ))
          ) : tab === 'المراجعون' ? (
            <p>
              {n(r.patients)} ملف مراجع · {n(r.bookings)} حجز ضمن الفترة
            </p>
          ) : (
            <p>
              {n(r.completed)} زيارة مكتملة · {n(r.completionRate)}٪ من حجوزات الفترة مكتملة ·{' '}
              {n(r.staff.length)} عضو فريق
            </p>
          )}
          {tab !== 'المقارنة' && (
            <a
              className="text-button"
              href={
                '/clinic?org=' +
                r.organizationId +
                '&branch=' +
                r.id +
                '&view=' +
                (tab === 'الحسابات' ? 'accounts' : tab === 'المراجعون' ? 'patients' : 'settings')
              }
            >
              {tab === 'الموظفون' ? 'إدارة موظفي العيادة' : 'فتح التفاصيل في العيادة'}
            </a>
          )}
        </article>
      ))}
    </aside>
  );
}
