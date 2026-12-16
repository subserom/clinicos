import { useState } from 'react';
import { api, money } from './shared';
import { downloadDataFile } from '../../components/ui/data-export';
import {
  transferStates,
  type TransferRow,
} from '../../../../../packages/contracts/src/system-connections';
import type { SpecialistData } from '../../../../../packages/contracts/src/specialist';
import type { LabOperationsData } from '../../../../../packages/contracts/src/laboratory';
export default function IncomingRow({
  row,
  base,
  data,
  catalog,
  can,
  run,
  go,
}: {
  row: TransferRow;
  base: string;
  data: SpecialistData;
  catalog: LabOperationsData['catalog'];
  can: (p: string) => boolean;
  run: (row: TransferRow, action: string, extra?: Record<string, unknown>) => Promise<void>;
  go: (view: string) => void;
}) {
  const [service, setService] = useState(''),
    [invoice, setInvoice] = useState(''),
    [confirmed, setConfirmed] = useState(false),
    [downloading, setDownloading] = useState(false),
    [downloadError, setDownloadError] = useState('');
  const services = catalog.filter((s) => s.active).flatMap((s) => s.versions.slice(0, 1)),
    selected = services.find((s) => s.id === service),
    request = data.requests.find((r) => r.id === row.labRequestId);
  const payload = row.payload,
    rx = row.kind === 'pharmacy';
  return (
    <article className="ui-card">
      <h3>{payload?.order?.title || (rx ? 'وصفة واردة' : 'طلب فحص وارد')}</h3>
      <p>
        {row.sourceName} — {transferStates[row.status]}
      </p>
      <p dir="ltr">{row.reference}</p>
      {payload && (
        <>
          <p>
            المريض: {payload.patient.name} —{' '}
            {payload.patient.sex === 'female'
              ? 'أنثى'
              : payload.patient.sex === 'male'
                ? 'ذكر'
                : 'غير محدد'}{' '}
            — العمر المسجل: {payload.patient.ageValue ?? 'غير متاح'}{' '}
            {payload.patient.ageUnit === 'months'
              ? 'شهر'
              : payload.patient.ageUnit === 'days'
                ? 'يوم'
                : payload.patient.ageUnit
                  ? 'سنة'
                  : ''}
          </p>
          <p>الطبيب: {payload.doctorName}</p>
          {payload.order && <p className="preserve-lines">{payload.order.details}</p>}
          {payload.items?.map((item) => (
            <div key={item.id}>
              <b>
                {item.name} · {item.form} · {item.strength}
              </b>
              <p>
                الجرعة المكتوبة: {item.dose} · التكرار: {item.frequency} · المدة: {item.duration}
              </p>
              <p>{item.instructions}</p>
            </div>
          ))}
          {payload.legacyText && (
            <p className="preserve-lines">الوصفة النصية الأصلية: {payload.legacyText}</p>
          )}
        </>
      )}
      {rx && payload && data.pharmacyBranding?.prescriptionTemplateName &&
        ['accepted', 'completed'].includes(row.status) && (
        <div className="control-stack">
          <button
            type="button"
            className="ui-button secondary"
            disabled={downloading}
            onClick={async () => {
              setDownloading(true);
              setDownloadError('');
              try {
                const { document } = await api(base + '/transfers/' + row.id + '/prescription-document');
                const bytes = Uint8Array.from(atob(document), (value) => value.charCodeAt(0));
                downloadDataFile(
                  new Blob([bytes], {type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}),
                  `prescription-${row.id}.docx`,
                );
              } catch (failure) {
                setDownloadError((failure as Error).message);
              } finally {
                setDownloading(false);
              }
            }}
          >
            تنزيل الوصفة بصيغة Word
          </button>
          {downloadError && <p role="alert" className="ui-error">{downloadError}</p>}
        </div>
      )}
      {row.status === 'sent' &&
        (rx || (can('lab.requests') && (can('lab.results') || can('lab.approve')))) && (
          <div className="ui-form">
            {!rx && (
              <label>
                خدمة المختبر المطابقة
                <select
                  aria-label={'خدمة التحويل ' + row.reference}
                  value={service}
                  onChange={(e) => {
                    setService(e.target.value);
                    setConfirmed(false);
                  }}
                >
                  <option value="">اختر الخدمة المطابقة يدوياً</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {money(s.price)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!rx && selected && (
              <p>
                ينشأ طلب من إصدار هذه الخدمة، وفاتورة مستحقة بقيمة {money(selected.price)}، بدون
                تسجيل دفعة تلقائية.
              </p>
            )}
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {rx
                ? 'أؤكد استلام الوصفة لهذا المريض. لا يتم صرف أو خصم مخزون تلقائياً.'
                : 'أؤكد مطابقة الخدمة المطلوبة وإنشاء الطلب والفاتورة المحلية.'}
            </label>
            <button
              type="button"
              className="ui-button"
              disabled={!confirmed || (!rx && !service)}
              onClick={() =>
                void run(row, 'accept', rx ? {} : { serviceVersionId: service, confirmed: true })
              }
            >
              {rx ? 'استلام الوصفة' : 'قبول وإنشاء طلب الفحص'}
            </button>
            <button
              type="button"
              className="ui-button secondary"
              onClick={() => {
                if (window.confirm('رفض التحويل؟ يبقى سجل الإرسال محفوظاً.'))
                  void run(row, 'reject');
              }}
            >
              رفض التحويل
            </button>
          </div>
        )}
      {row.status === 'accepted' && !rx && (
        <div className="control-stack">
          <p>
            طلب المختبر: {row.reference} — {request?.status || 'مستلم'}
          </p>
          <div className="actions compact">
            <button type="button" className="ui-button secondary" onClick={() => go('requests')}>
              فتح قائمة الفحوص
            </button>
            {can('lab.approve') && (
              <button
                type="button"
                className="ui-button"
                disabled={!request || !['approved', 'delivered'].includes(request.status)}
                onClick={() => {
                  if (window.confirm('إرسال نسخة النتيجة المعتمدة إلى الطبيب صاحب التحويل؟'))
                    void run(row, 'publish');
                }}
              >
                إرسال النتيجة المعتمدة للطبيب
              </button>
            )}
          </div>
          <p>المرفقات لا تُرسل عبر الربط حالياً؛ تُرسل الحقول والنتائج النصية المعتمدة فقط.</p>
        </div>
      )}
      {row.status === 'accepted' && rx && (
        <div className="ui-form">
          <p>
            أنجز البيع من واجهة الصيدلية الحالية، واختر العميل:{' '}
            {data.contacts.find((c) => c.id === row.targetContactId)?.name || payload?.patient.name}
            . الكميات والأسعار يحددها الصيدلي، ولا نستنتجها من الجرعات.
          </p>
          <button type="button" className="ui-button secondary" onClick={() => go('sales')}>
            فتح البيع
          </button>
          <label>
            فاتورة صرف الوصفة
            <select
              aria-label={'فاتورة التحويل ' + row.reference}
              value={invoice}
              onChange={(e) => {
                setInvoice(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="">اختر فاتورة المريض</option>
              {data.invoices
                .filter((i) => i.kind === 'sale' && i.contactId === row.targetContactId)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.reference}
                  </option>
                ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            أؤكد أن الفاتورة تخص هذا المريض والوصفة المصروفة، بعد مراجعة الأدوية والكميات.
          </label>
          <button
            type="button"
            className="ui-button"
            disabled={!invoice || !confirmed}
            onClick={() => void run(row, 'complete', { invoiceId: invoice, confirmed: true })}
          >
            توثيق صرف الوصفة وإبلاغ الطبيب
          </button>
          <button
            type="button"
            className="ui-button secondary"
            onClick={() => {
              if (window.confirm('رفض الوصفة المستلمة بدون تغيير فواتير البيع أو المخزون؟'))
                void run(row, 'reject');
            }}
          >
            رفض الوصفة المستلمة
          </button>
        </div>
      )}
    </article>
  );
}
