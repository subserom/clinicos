'use client';
import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import DataExport from '../components/ui/data-export';
import ClinicDataCopies from './data-copies';
import { ErrorBox, num, date } from './shared';

const maxPreviewBytes = 128 * 1024 * 1024;
const countLabels: Record<string, string> = {
  branch: 'المواقع',
  patient: 'المرضى',
  visit: 'الزيارات',
  queueEntry: 'الحجوزات',
  clinicPrescription: 'الوصفات',
  clinicalOrder: 'الفحوص',
  clinicPayment: 'الدفعات',
  clinicalAttachment: 'المرفقات الطبية',
};
type BackupPreview = {
  source: string;
  exportedAt: string;
  groups: { name: string; count: number }[];
};
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function readBackup(value: unknown): BackupPreview {
  if (
    !record(value) ||
    value.format !== 'ClinicOS-data-export' ||
    value.version !== 1 ||
    !record(value.organization) ||
    value.organization.system !== 'ClinicOS' ||
    typeof value.organization.name !== 'string' ||
    typeof value.exportedAt !== 'string' ||
    !Number.isFinite(Date.parse(value.exportedAt)) ||
    !record(value.tables) ||
    !Object.keys(countLabels).every((key) =>
      Array.isArray((value.tables as Record<string, unknown>)[key]),
    ) ||
    Object.values(value.tables).some((rows) => !Array.isArray(rows) || !rows.every(record))
  )
    throw new Error('اختر نسخة JSON صالحة مصدّرة من ClinicOS بالإصدار ١.');
  return {
    source: value.organization.name,
    exportedAt: value.exportedAt,
    groups: Object.entries(countLabels).map(([key, name]) => ({
      name,
      count: (value.tables as Record<string, unknown[]>)[key].length,
    })),
  };
}

export default function ClinicDataManagement({ organizationId }: { organizationId: string }) {
  const [preview, setPreview] = useState<BackupPreview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const filePicker = useRef<HTMLInputElement>(null);
  return (
    <>
      <DataExport organizationId={organizationId} />
      <section className="ui-card data-export">
        <h2>استيراد البيانات</h2>
        <p>
          افتح نسخة JSON من ClinicOS لمعاينة الجهة وتاريخ النسخة وعدد السجلات والمرفقات. المعاينة
          تتم على جهازك.
        </p>
        <button
          type="button"
          className="ui-button"
          disabled={busy}
          onClick={() => filePicker.current?.click()}
        >
          <Upload size={18} aria-hidden="true" />
          اختيار ملف البيانات
        </button>
        <input
          ref={filePicker}
          hidden
          aria-label="ملف نسخة ClinicOS"
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={async (event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            setPreview(undefined);
            setError('');
            if (file.size > maxPreviewBytes) {
              setError('الملف أكبر من حد المعاينة الحالي، وهو ١٢٨ ميبيبايت.');
              return;
            }
            setBusy(true);
            try {
              setPreview(readBackup(JSON.parse(await file.text())));
            } catch (failure) {
              setError(
                failure instanceof SyntaxError
                  ? 'تعذّر قراءة ملف JSON.'
                  : failure instanceof Error
                    ? failure.message
                    : 'تعذّرت معاينة النسخة.',
              );
            } finally {
              setBusy(false);
            }
          }}
        />
        <ErrorBox message={error} />
        {busy && <p role="status">جارٍ قراءة النسخة…</p>}
        {preview && (
          <>
            <p role="status">
              معاينة نسخة {preview.source} · {date(preview.exportedAt)}
            </p>
            <ul>
              {preview.groups.map(({ name, count }) => (
                <li key={name}>
                  {name} · {num(count)}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <ClinicDataCopies organizationId={organizationId} />
    </>
  );
}
