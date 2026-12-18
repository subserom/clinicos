'use client';
import { maxAttachmentBytes } from '../../../../../../packages/contracts/src/attachments';
import { useEffect, useRef, useState } from 'react';
import { useRequestIntent } from '../../../components/ui/use-request-intent';
import { api } from '../shared';
type FileInfo = { id: string; filename: string; mime: string; byteSize: number };
export default function LabFiles({
  base,
  specialty,
  requestId,
  editable,
}: {
  base: string;
  specialty: string;
  requestId: string;
  editable: boolean;
}) {
  const [rows, setRows] = useState<FileInfo[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    intent = useRequestIntent(),
    flight = useRef(false),
    input = useRef<HTMLInputElement>(null),
    url = (id = '') =>
      base + '/requests/' + requestId + '/files' + (id ? '/' + id : '') + '?specialty=' + specialty;
  useEffect(() => {
    let alive = true;
    api(url())
      .then((v) => {
        if (alive) setRows(v);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [base, specialty, requestId]);
  const download = async (id: string) => {
    setError('');
    try {
      const f = await api(url(id)),
        bytes = Uint8Array.from(atob(f.contentBase64), (c: string) => c.charCodeAt(0)),
        href = URL.createObjectURL(new Blob([bytes], { type: f.mime })),
        a = document.createElement('a');
      a.href = href;
      a.download = f.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <section className="ui-card">
      <h3>ملفات الطلب الخاصة</h3>
      <p className="special-help">
        PDF وPNG وJPEG حتى ٥ ميبيبايت لكل ملف. الملفات متاحة للمختص المخوّل فقط؛ التقرير المعتمد
        يمنع إضافة ملفات.
      </p>
      {rows.map((f) => (
        <p key={f.id}>
          {f.filename} · {f.byteSize} بايت{' '}
          <button
            className="ui-button secondary"
            type="button"
            disabled={busy}
            onClick={() => download(f.id)}
          >
            تنزيل {f.filename}
          </button>
        </p>
      ))}
      {editable && (
        <form className="control-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (flight.current) return;
            const file = input.current?.files?.[0];
            if (!file) return;
            setError('');
            if (file.size > maxAttachmentBytes) {
              setError('حجم الملف يتجاوز ٥ ميبيبايت.');
              return;
            }
            flight.current = true;
            setBusy(true);
            try {
              const contentBase64 = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result).split(',')[1]);
                reader.onerror = () => reject(Error('تعذّر قراءة الملف.'));
                reader.readAsDataURL(file);
              });
              const body = { filename: file.name, mime: file.type, contentBase64 };
              await api(url(), { ...body, requestKey: intent(body).requestKey });
              setRows(await api(url()));
              intent.reset();
              if (input.current) input.current.value = '';
            } catch (e) {
              setError((e as Error).message + ' أعد رفع الملف نفسه لإعادة المحاولة.');
            } finally {
              flight.current = false;
              setBusy(false);
            }
          }}
        >
          <label>
            ملف نتيجة أو صورة
            <input
              ref={input}
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              required
              disabled={busy}
            />
          </label>
          <button className="ui-button secondary" disabled={busy}>
            {busy ? 'جارٍ الرفع…' : 'رفع ملف خاص'}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="ui-error">
          {error}
        </p>
      )}
    </section>
  );
}
