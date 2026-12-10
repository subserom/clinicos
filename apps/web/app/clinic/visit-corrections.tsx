'use client';
import { type Actions, type Visit, date } from './shared';
export default function VisitCorrections({
  visit,
  actions: a,
  refresh,
}: {
  visit: Visit;
  actions: Actions;
  refresh: () => void;
}) {
  return (
    <>
      {visit.completedAt && (
        <>
          <p className="notice success">
            تم إكمال الزيارة وتحديث الدور والمخزون. التعديلات التالية تُحفظ كتصحيح موثّق.
          </p>
          {visit.corrections.map((c) => (
            <div className="clinic-correction" key={c.id}>
              <b>
                {c.doctorName} · {date(c.createdAt)}
              </b>
              <p>{c.text}</p>
            </div>
          ))}
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const text = String(new FormData(form).get('text'));
              void a.run(async () => {
                await a.api(`visits/${visit.id}/corrections`, { text });
                form.reset();
                refresh();
              });
            }}
          >
            <label className="field">
              <span>إضافة تصحيح مع حفظ الأصل</span>
              <textarea
                dir="auto"
                rows={1}
                aria-label="إضافة تصحيح مع حفظ الأصل"
                name="text"
                required
                minLength={2}
                maxLength={4000}
              />
            </label>
            <button
              className="button secondary"
              disabled={a.busy || (!!visit.mentalHealth && !a.can('clinical.mental.write'))}
            >
              حفظ التصحيح الموثّق
            </button>
          </form>
        </>
      )}
    </>
  );
}
