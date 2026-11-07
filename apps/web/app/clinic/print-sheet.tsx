'use client';
import { X, Printer } from 'lucide-react';
import {
  type Visit,
  type Profile,
  type Payment,
  type Patient,
  money,
  num,
  date,
  Age,
} from './shared';
export default function PrintSheet({
  visit,
  receipt,
  clinic,
  patient,
  close,
}: {
  visit?: Visit;
  receipt?: Payment;
  clinic: Profile;
  patient: Patient;
  close: () => void;
}) {
  return (
    <div className="clinic-dialog-backdrop">
      <section
        role="dialog"
        aria-modal="true"
        aria-label={receipt ? 'معاينة الوصل' : 'معاينة الوصفة'}
        className="clinic-dialog print-dialog"
      >
        <div className="card-heading no-print">
          <h2>{receipt ? 'معاينة الوصل' : 'معاينة الوصفة'}</h2>
          <button className="icon-button" aria-label="إغلاق المعاينة" onClick={close}>
            <X />
          </button>
        </div>
        <article className="clinic-print">
          <header>
            {clinic.logo && <img src={clinic.logo} alt="شعار العيادة" />}
            <h1>{clinic.name || clinic.clinicName}</h1>
            <h2>{clinic.doctorName || visit?.doctorName}</h2>
            <p>{clinic.specialty}</p>
            <p>
              {clinic.address} · {clinic.phone}
            </p>
          </header>
          <div className="print-patient">
            <b>{patient.name}</b>
            <span>ملف {num(patient.fileNumber)}</span>
            <span>
              <Age patient={patient} />
            </span>
          </div>
          <h2>{receipt ? 'وصل استلام' : 'وصفة طبية'}</h2>
          {receipt ? (
            <>
              <p>
                المبلغ المقبوض: <strong>{money(receipt.amount)}</strong>
              </p>
              <p>تاريخ الاستلام: {date(receipt.receivedOn)}</p>
              <p>
                طريقة الدفع:{' '}
                {
                  ({ cash: 'نقداً', card: 'بطاقة', transfer: 'تحويل' } as Record<string, string>)[
                    receipt.method
                  ]
                }
              </p>
              <p className="print-reference">رقم الوصل: {receipt.id}</p>
            </>
          ) : (
            <>
              {!visit?.completedAt && (
                <p className="draft-watermark">مسودة للمعاينة · لم يتم إكمال الزيارة</p>
              )}
              <p>تاريخ الكشف: {visit ? date(visit.completedAt || visit.createdAt) : ''}</p>
              <div className="prescription-content">
                {visit?.prescription || 'لا توجد وصفة مسجّلة لهذه الزيارة.'}
              </div>
              {visit?.corrections.map((c) => (
                <div className="print-correction" key={c.id}>
                  <b>
                    تصحيح موثّق · {c.doctorName} · {date(c.createdAt)}
                  </b>
                  <p>{c.text}</p>
                </div>
              ))}
              <p>الطبيب: {visit?.doctorName}</p>
            </>
          )}
          <footer>{clinic.printFooter}</footer>
        </article>
        <button
          className="button primary no-print"
          disabled={!receipt && !visit?.completedAt}
          onClick={() => window.print()}
        >
          <Printer size={17} />
          طباعة
        </button>
      </section>
    </div>
  );
}
