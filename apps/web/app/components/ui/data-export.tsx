'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { baghdadDay } from '../../../../../packages/config/src/clinic-time';
export function downloadDataFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export default function DataExport({
  organizationId,
  platform = false,
}: {
  organizationId?: string;
  platform?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [saved, setSaved] = useState(false);
  return (
    <section className="ui-card data-export">
      <h2>تصدير البيانات</h2>
      <p>
        {platform
          ? 'تنزيل بيانات الجهات والاشتراكات والتحصيل فقط.'
          : 'تنزيل نسخة من بيانات جهتك وسجلاتها ومرفقاتها بصيغة JSON.'}{' '}
        يگدر المسؤول يحتفظ بالملف على جهاز أو هارد خارجي أو يشاركه. يحتوي معلومات خاصة؛ شاركه مع
        الأشخاص المخوّلين فقط. كلمات المرور ورموز الدخول لا تُصدّر.
      </p>
      <button
        type="button"
        className="ui-button"
        disabled={busy}
        onClick={async () => {
          setError('');
          setSaved(false);
          setBusy(true);
          try {
            const r = await fetch(
              platform ? '/api/platform/export' : `/api/organizations/${organizationId}/export`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
                body: '{}',
              },
            );
            if (!r.ok)
              throw Error(
                r.status === 403
                  ? 'التصدير متاح لمالك الجهة فقط.'
                  : 'تعذّر تصدير البيانات. حاول مجدداً.',
              );
            downloadDataFile(
              await r.blob(),
              `clinicos-${platform ? 'platform' : organizationId}-${baghdadDay()}.json`,
            );
            setSaved(true);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'تعذّر تنزيل الملف');
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download size={18} />
        {busy ? 'جارٍ تجهيز الملف…' : 'تنزيل ملف البيانات'}
      </button>
      {error && (
        <p role="alert" className="ui-error">
          {error}
        </p>
      )}
      {saved && <p role="status">تم تجهيز التنزيل. يمكنك نقل الملف إلى الهارد أو مشاركته.</p>}
    </section>
  );
}
