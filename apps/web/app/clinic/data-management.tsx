'use client';
import { useState } from 'react';
import DataExport from '../components/ui/data-export';
import ConnectedTransfers from './connected-transfers';
import {
  type Actions,
  type Visit,
  type VisitRow,
  Panel,
  Field,
  ErrorBox,
  Pages,
  useLoad,
  num,
  date,
} from './shared';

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

export default function ClinicDataManagement({
  organizationId,
  actions,
}: {
  organizationId: string;
  actions: Actions;
}) {
  const [preview, setPreview] = useState<BackupPreview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      <DataExport organizationId={organizationId} />
      <Panel title="استيراد البيانات">
        <p>
          افتح نسخة JSON من ClinicOS لمعاينة الجهة وتاريخ النسخة وعدد السجلات والمرفقات. المعاينة
          تتم على جهازك.
        </p>
        <label className="field">
          <span>ملف نسخة ClinicOS</span>
          <input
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
        </label>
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
      </Panel>
      {actions.can('clinical.manage') && (
        <Panel title="نقل البيانات">
          <p>اختر الزيارة لإرسال وصفة معتمدة إلى صيدلية مرتبطة أو طلب فحص إلى مختبر مرتبط.</p>
          <button
            type="button"
            className="button secondary"
            aria-expanded={choosing}
            onClick={() => setChoosing(true)}
          >
            اختيار زيارة للنقل
          </button>
          {choosing && <TransferVisit actions={actions} />}
        </Panel>
      )}
    </>
  );
}

function TransferVisit({ actions: a }: { actions: Actions }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState('');
  const [sending, setSending] = useState(false);
  const {
    value: visits,
    error,
    loading,
  } = useLoad<VisitRow[]>(a.api, `visits?q=${encodeURIComponent(query)}&page=${page}`, a.tick);
  const visit = useLoad<Visit>(a.api, selected ? `visits/${selected}` : '');
  return (
    <>
      <Field
        label="بحث عن زيارة بالاسم أو رقم الملف"
        value={query}
        maxLength={120}
        disabled={sending}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(1);
          setSelected('');
        }}
      />
      <ErrorBox message={error || visit.error} />
      {loading && <p role="status">جارٍ تحميل الزيارات…</p>}
      {visits?.length ? (
        <>
          <label className="field">
            <span>الزيارة</span>
            <select
              aria-label="الزيارة للنقل"
              value={selected}
              disabled={sending}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">اختر زيارة</option>
              {visits.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.patient.name} · ملف {num(item.patient.fileNumber)} · {date(item.createdAt)}{' '}
                  · {item.completedAt ? 'مكتملة' : 'مفتوحة'}
                </option>
              ))}
            </select>
          </label>
          {!sending && (
            <Pages
              page={page}
              count={visits.length}
              setPage={(next) => {
                setPage(next);
                setSelected('');
              }}
            />
          )}
        </>
      ) : (
        visits && <p>لا توجد زيارات مطابقة.</p>
      )}
      {selected && visit.loading && <p role="status">جارٍ فتح تفاصيل الزيارة…</p>}
      {visit.value && (
        <ConnectedTransfers
          key={visit.value.id}
          api={a.api}
          visit={visit.value}
          can={a.can}
          onPending={setSending}
        />
      )}
    </>
  );
}
