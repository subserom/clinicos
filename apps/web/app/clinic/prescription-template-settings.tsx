'use client';
import { useRef, useState } from 'react';
import { type Api, describeError, ErrorBox, useLoad } from './shared';

const path = 'prescription-template';
const maxBytes = 512 * 1024;
type Template = { name: string | null };

async function base64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function PrescriptionTemplateSettings({
  api,
  disabled,
  incoming = false,
  onSaved,
}: {
  api: Api;
  disabled: boolean;
  incoming?: boolean;
  onSaved?: () => Promise<void>;
}) {
  const { value, error: loadError, loading } = useLoad<Template>(api, path);
  const [saved, setSaved] = useState<Template>();
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const template = saved ?? value;

  async function update() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const updated = file
        ? await api<Template>(path, { name: file.name, file: await base64(file) }, 'POST')
        : await api<Template>(path, {}, 'DELETE');
      setSaved(updated);
      await onSaved?.();
      setStatus(updated.name ? 'تم حفظ قالب الوصفة.' : 'تمت استعادة تصميم الوصفة الافتراضي.');
      setFile(undefined);
      if (input.current) input.current.value = '';
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : '';
      setError(
        /^(?:ضع \{patient\}|تعذّر قراءة قالب Word|الحد الأقصى لحجم قالب الوصفة)/.test(message)
          ? message
          : describeError(failure),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={disabled || busy || loading} className="form">
      <legend>{incoming ? 'قالب Word للوصفة الواردة' : 'تخصيص الوصفة الطبية'}</legend>
      <p>
        ارفع قالب Word بصيغة DOCX حتى ٥١٢ كيلوبايت.{' '}
        {incoming
          ? 'يُستخدم لتنزيل الوصفة الواردة بعد استلامها في الصيدلية.'
          : 'يُستخدم تصميمه في معاينة وصفات هذه العيادة وطباعتها.'}
      </p>
      <p>
        ضع <bdi dir="ltr">{'{patient}'}</bdi> لاسم المريض و<bdi dir="ltr">{'{prescription}'}</bdi>{' '}
        لمحتوى الوصفة. الحقول الاختيارية هي{' '}
        <bdi dir="ltr">
          {incoming
            ? '{clinic}, {doctor}, {date}'
            : '{clinic}, {doctor}, {fileNumber}, {date}, {footer}'}
        </bdi>
        .
      </p>
      <label className="field">
        <span>ملف قالب الوصفة</span>
        <input
          ref={input}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={(event) => {
            const selected = event.target.files?.[0];
            setStatus('');
            setError('');
            if (selected && (!/\.docx$/i.test(selected.name) || selected.size > maxBytes)) {
              event.target.value = '';
              setFile(undefined);
              setError('اختر ملف DOCX لا يتجاوز ٥١٢ كيلوبايت.');
            } else setFile(selected);
          }}
        />
      </label>
      {template?.name && (
        <small>
          القالب الحالي <bdi>{template.name}</bdi>
        </small>
      )}
      <div className="actions">
        <button
          type="button"
          className="button secondary"
          disabled={!file}
          onClick={() => void update()}
        >
          حفظ قالب الوصفة
        </button>
        {template?.name && !file && (
          <button type="button" className="button secondary" onClick={() => void update()}>
            استخدام التصميم الافتراضي
          </button>
        )}
      </div>
      <ErrorBox message={error || loadError} />
      {(status || busy) && <p role="status">{busy ? 'جارٍ تحديث قالب الوصفة…' : status}</p>}
    </fieldset>
  );
}
