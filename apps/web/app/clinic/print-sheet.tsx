'use client';
import { useCallback, useEffect, useState } from 'react';
import { BookingQr } from './booking-ticket';
import { createPortal } from 'react-dom';
import type { PrescriptionDocument } from './documents-types';
import PrescriptionLines from './prescription-lines';
import PrescriptionWordPreview from './prescription-word-preview';
import { X, Printer } from 'lucide-react';
import {
  type Visit,
  type Api,
  describeError,
  ErrorBox,
  type Profile,
  type Payment,
  type Patient,
  money,
  num,
  date,
  Age,
} from './shared';
export default function PrintSheet({
  api,
  visit,
  receipt,
  clinic: initialClinic,
  patient: initialPatient,
  close,
  printOnReady = false,
}: {
  api?: Api;
  visit?: Visit;
  receipt?: Payment;
  clinic: Profile;
  patient: Patient;
  close: () => void;
  printOnReady?: boolean;
}) {
  const [document, setDocument] = useState<PrescriptionDocument>(),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0),
    [mounted, setMounted] = useState(false),
    [wordResult, setWordResult] = useState<{ file: string; rendered: boolean }>();
  const wordRendered = useCallback(
    (file: string, rendered: boolean) => setWordResult({ file, rendered }),
    [],
  );
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!api || !visit) return;
    let active = true;
    setDocument(undefined);
    setError('');
    void api<PrescriptionDocument>(`visits/${visit.id}/prescription/print`)
      .then((d) => {
        if (active) setDocument(d);
      })
      .catch((e) => {
        if (active) setError(describeError(e));
      });
    return () => {
      active = false;
    };
  }, [api, visit?.id, visit?.completedAt, retry]);
  const clinic = document?.context.clinic || initialClinic,
    patient = document?.context.patient || initialPatient;
  const word = !receipt ? document?.wordDocument : undefined;
  const wordFailed = !!word && wordResult?.file === word && !wordResult.rendered;
  const ready = (!api || !!document) && (!word || wordResult?.file === word);
  useEffect(() => {
    if (!printOnReady || !ready || !mounted) return;
    let active = true;
    const frame = requestAnimationFrame(async () => {
      await window.document.fonts.ready;
      await window.document
        .querySelector<HTMLImageElement>('.clinic-print header img')
        ?.decode()
        .catch(() => {});
      if (active) window.print();
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [printOnReady, ready, mounted]);
  const legacyText = document?.legacyText ?? visit?.prescription;
  const printVisit = document?.context.visit || visit;
  const booking = receipt?.visit?.queue;
  const sheet = (
    <div className="clinic-dialog-backdrop clinic-print-root">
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
        <ErrorBox message={error} />
        {api && !document && !error && <p role="status">جارٍ تحميل النسخة المحفوظة للطباعة…</p>}
        {word && !ready && <p role="status">جارٍ تجهيز قالب Word…</p>}
        {(document?.wordTemplateError || wordFailed) && (
          <p role="status">تعذّر عرض قالب Word. تعرض المعاينة تصميم الوصفة الافتراضي.</p>
        )}
        {error && (
          <button className="button secondary no-print" onClick={() => setRetry((v) => v + 1)}>
            إعادة تحميل الوصفة للطباعة
          </button>
        )}
        {word && !wordFailed && (
          <article className="clinic-print clinic-word-print" aria-busy={!ready}>
            <PrescriptionWordPreview file={word} onRendered={wordRendered} />
          </article>
        )}
        {ready && (!word || wordFailed) && (
          <article className="clinic-print">
            <header>
              {clinic.logo && <img src={clinic.logo} alt="شعار العيادة" />}
              <h1>{clinic.name || clinic.clinicName}</h1>
              <h2>{printVisit?.doctorName || clinic.doctorName}</h2>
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
                {booking && receipt.organizationId && receipt.branchId && (
                  <div>
                    <p>
                      موعد الكشف · {date(booking.day)} <bdi>{booking.appointmentTime}</bdi> · رقم
                      الدور {num(booking.number)}
                    </p>
                    <div className="booking-ticket-qr">
                      <BookingQr
                        value={
                          new URL(
                            '/clinic?' +
                              new URLSearchParams({
                                org: receipt.organizationId,
                                branch: receipt.branchId,
                                view: 'queue',
                                day: booking.day,
                                entry: booking.id,
                              }),
                            window.location.origin,
                          ).href
                        }
                      />
                    </div>
                  </div>
                )}
                <p className="print-reference">رقم الوصل: {receipt.id}</p>
              </>
            ) : (
              <>
                {!visit?.completedAt && (
                  <p className="draft-watermark">مسودة للمعاينة · لم يتم إكمال الزيارة</p>
                )}
                <p>
                  تاريخ الكشف:{' '}
                  {printVisit ? date(printVisit.completedAt || printVisit.createdAt) : ''}
                </p>
                {(legacyText || !document?.original?.items.length) && (
                  <div
                    className={`prescription-content ${document?.original?.items.length ? 'structured-legacy-text' : ''}`}
                  >
                    {legacyText ||
                      (!document?.original?.items.length
                        ? 'لا توجد وصفة نصية مسجّلة لهذه الزيارة.'
                        : '')}
                  </div>
                )}
                {!!document?.original?.items.length && (
                  <section>
                    <h3>الوصفة المنظمة الأصلية</h3>
                    <PrescriptionLines items={document.original.items} />
                  </section>
                )}
                {document?.changes
                  .filter((c) => c.kind === 'correction')
                  .map((c) => (
                    <section className="print-correction" key={c.id}>
                      <h3>
                        تصحيح مستقل للوصفة · {c.actorName} · {date(c.createdAt)}
                      </h3>
                      <p>سبب التصحيح: {c.reason}</p>
                      <PrescriptionLines items={c.items} />
                    </section>
                  ))}
                {visit?.corrections.map((c) => (
                  <div className="print-correction" key={c.id}>
                    <b>
                      تصحيح موثّق · {c.doctorName} · {date(c.createdAt)}
                    </b>
                    <p>{c.text}</p>
                  </div>
                ))}
                <p>الطبيب: {printVisit?.doctorName}</p>
              </>
            )}
            <footer>{clinic.printFooter}</footer>
          </article>
        )}
        <button
          className="button primary no-print"
          disabled={!ready || (!receipt && !visit?.completedAt)}
          onClick={() => window.print()}
        >
          <Printer size={17} />
          طباعة
        </button>
      </section>
    </div>
  );
  return mounted ? createPortal(sheet, window.document.body) : sheet;
}
