'use client';
import { useState } from 'react';
import ClinicalDocumentsPanel from './clinical-documents-panel';
import PrintSheet from './print-sheet';
import { X } from 'lucide-react';
import { type Api, type Visit, date } from './shared';
import VisitMedicalFormPanel from './forms/renderer';
const fields = [
  ['reason', 'سبب الزيارة'],
  ['examination', 'الفحص'],
  ['diagnosis', 'التشخيص'],
  ['plan', 'خطة العلاج'],
  ['prescription', 'الوصفة'],
] as const;
export default function VisitHistoryDialog({
  api,
  visit: previous,
  canViewForm,
  enableDocuments,
  can,
  close,
}: {
  api: Api;
  visit: Visit;
  canViewForm: boolean;
  enableDocuments?: boolean;
  can?: (p: string) => boolean;
  close: () => void;
}) {
  const [pending, setPending] = useState(false),
    [preview, setPreview] = useState(false);
  const safeClose = () => {
    if (!pending || window.confirm('تغييرات معلقة لم تُحفظ. مغادرة تفاصيل الزيارة؟')) close();
  };
  return (
    <div className="clinic-dialog-backdrop">
      <section
        className="clinic-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="تفاصيل آخر زيارة"
      >
        <div className="card-heading">
          <h2>تفاصيل الزيارة · {date(previous.completedAt || previous.createdAt)}</h2>
          <button className="icon-button" aria-label="إغلاق آخر زيارة" onClick={safeClose}>
            <X />
          </button>
        </div>
        <p>مسودة الكشف الحالية باقية في الخلفية.</p>
        {previous.medicalForm &&
          previous.medicalForm.template.builtInKey !== 'general-v1' &&
          canViewForm && (
            <VisitMedicalFormPanel api={api} visitId={previous.id} completed coreFieldsSeparate onSaved={() => {}} />
          )}
        {enableDocuments && can && (
          <ClinicalDocumentsPanel
            api={api}
            visit={previous}
            can={can}
            onPending={setPending}
            blockWhileLoading={false}
          />
        )}
        {enableDocuments && (
          <button className="button secondary" onClick={() => setPreview(true)}>
            معاينة وصفة الزيارة السابقة
          </button>
        )}
        {preview && (
          <PrintSheet
            api={enableDocuments ? api : undefined}
            visit={previous}
            clinic={previous.clinic}
            patient={previous.patient}
            close={() => setPreview(false)}
          />
        )}
        {fields.map(([key, label]) => (
          <div className="clinic-history-field" key={key}>
            <h3>{label}</h3>
            <p className="preserve-lines">{previous[key] || 'غير مسجّل'}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
