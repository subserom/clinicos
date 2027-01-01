'use client';
import { useRef, useState } from 'react';

export default function ProductImageEditor({
  image,
  change,
  busy,
  setBusy,
}: {
  busy: boolean;
  setBusy: (value: boolean) => void;
  image: string;
  change: (value: string) => void;
}) {
  const epoch = useRef(0);
  const [error, setError] = useState('');
  function choose(value: string) {
    epoch.current++;
    setBusy(false);
    setError('');
    change(value);
  }
  async function upload(file?: File) {
    if (!file) return;
    const request = ++epoch.current;
    setError('');
    setBusy(true);
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8_000_000)
        throw Error();
      const bitmap = await createImageBitmap(file);
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 160 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL('image/jpeg', 0.76);
        if (url.length > 24000) throw Error();
        if (request === epoch.current) choose(url);
      } finally {
        bitmap.close();
      }
    } catch {
      if (request === epoch.current)
        setError('تعذّرت قراءة الصورة. اختر صورة JPG أو PNG أو WebP أصغر من ٨ ميغابايت.');
    } finally {
      if (request === epoch.current) setBusy(false);
    }
  }
  return (
    <fieldset className="full">
      <legend>صورة الصنف</legend>
      {(image.startsWith('https://') || image.startsWith('data:image/jpeg;base64,')) && (
        <img
          key={image}
          src={image}
          alt="معاينة صورة الصنف"
          width="72"
          height="72"
          referrerPolicy="no-referrer"
          style={{ objectFit: 'contain' }}
          onError={() => setError('تعذّر عرض الصورة. اختر ملفاً أو رابط صورة مباشر.')}
        />
      )}
      <label>
        رابط الصورة
        <input
          type="url"
          dir="ltr"
          pattern="https://.*"
          maxLength={2048}
          placeholder="https://"
          value={image.startsWith('data:') ? '' : image}
          onChange={(e) => choose(e.target.value)}
        />
      </label>
      <label>
        رفع صورة من الجهاز
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void upload(e.target.files?.[0])}
        />
      </label>
      {busy && <p role="status">جارٍ تجهيز الصورة…</p>}
      {error && <p role="alert">{error}</p>}
      {image && (
        <button type="button" className="ui-button secondary" onClick={() => choose('')}>
          حذف الصورة
        </button>
      )}
    </fieldset>
  );
}
