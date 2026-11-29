'use client';
import { useState } from 'react';
import { type Actions, type Visit, Panel, Field, ErrorBox, useLoad, num } from './shared';

export default function VisitsPanel(a: Actions) {
  const [q, setQ] = useState(''),
    [day, setDay] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1);
  const { value, error } = useLoad<Visit[]>(
    a.api,
    `visits?q=${encodeURIComponent(q)}${day ? `&day=${day}` : ''}${status ? `&status=${status}` : ''}&page=${page}`,
    a.tick,
  );
  return (
    <Panel title="سجل الزيارات">
      <div className="clinic-filters">
        <Field
          label="بحث بالاسم أو رقم الملف"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <Field
          label="تاريخ الزيارة"
          type="date"
          value={day}
          onChange={(e) => {
            setDay(e.target.value);
            setPage(1);
          }}
        />
        <label className="field">
          <span>الحالة</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">الكل</option>
            <option value="draft">مسودة</option>
            <option value="completed">مكتملة</option>
          </select>
        </label>
      </div>
      <ErrorBox message={error} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>المريض / الملف</th>
              <th>تاريخ الكشف</th>
              <th>الحالة</th>
              <th>الإجراء</th>
            </tr>
          </thead>
          <tbody>
            {value?.map((v) => (
              <tr key={v.id}>
                <td>
                  {v.patient.name}
                  <small>ملف {num(v.patient.fileNumber)}</small>
                </td>
                <td>
                  {new Intl.DateTimeFormat('ar-IQ', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                    timeZone: 'Asia/Baghdad',
                  }).format(new Date(v.completedAt || v.createdAt))}
                </td>
                <td>{v.completedAt ? 'مكتملة' : 'مسودة'}</td>
                <td>
                  <button className="button secondary" onClick={() => a.openVisit(v.id)}>
                    {v.completedAt ? 'تفاصيل الزيارة' : 'إكمال المسودة'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!value?.length && <p className="clinic-empty">لا توجد زيارات مطابقة.</p>}
      <PagesLocal page={page} setPage={setPage} count={value?.length || 0} />
    </Panel>
  );
}
function PagesLocal({
  page,
  setPage,
  count,
}: {
  page: number;
  setPage: (n: number) => void;
  count: number;
}) {
  return (
    <div className="pagination">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>
        السابق
      </button>
      <span>{num(page)}</span>
      <button disabled={count < 50} onClick={() => setPage(page + 1)}>
        التالي
      </button>
    </div>
  );
}
