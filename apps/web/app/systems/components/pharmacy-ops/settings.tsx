'use client';

import { useEffect, useRef, useState } from 'react';
import { pharmacyDocumentTypes } from '../../../../../../packages/contracts/src/specialist';
import { api } from '../shared';

type DocumentType = (typeof pharmacyDocumentTypes)[number];
type Settings = {
  logo: string;
  shareDocuments: DocumentType[];
  lowStockAlerts: boolean;
  expiryAlertDays: number;
};
const labels: Record<DocumentType, string> = {
  receipt: 'وصل بيع الصيدلية',
  prescription: 'الوصفة الطبية الواردة',
};

export default function PharmacySettings({
  base,
  section,
  refresh,
  openAlerts,
}: {
  base: string;
  section: 'logo' | 'communication' | 'alerts';
  refresh?: () => Promise<void>;
  openAlerts?: () => void;
}) {
  const path = base + '/settings';
  const [saved, setSaved] = useState<Settings>();
  const [logo, setLogo] = useState<string>();
  const [documents, setDocuments] = useState<DocumentType[]>();
  const [alerts, setAlerts] = useState<Pick<Settings, 'lowStockAlerts' | 'expiryAlertDays'>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const isLogo = section === 'logo';
  const isAlerts = section === 'alerts';
  const heading = isLogo ? 'شعار الصيدلية' : isAlerts ? 'إعدادات الإشعارات' : 'إعدادات التواصل';
  const preview = logo ?? saved?.logo ?? '';
  const checked = documents ?? saved?.shareDocuments ?? [];
  const alertOptions = alerts ?? saved;

  useEffect(() => {
    let active = true;
    void api(path)
      .then((data: Settings) => {
        if (active) setSaved(data);
      })
      .catch((failure: Error) => {
        if (active) setError(failure.message);
      });
    return () => {
      active = false;
    };
  }, [path]);

  return (
    <section className="ui-card">
      <h2>{heading}</h2>
      <form
        className="ui-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setError('');
          setStatus('');
          setBusy(true);
          try {
            const update = isLogo
              ? { logo: preview }
              : isAlerts
                ? alerts
                : { shareDocuments: checked };
            setSaved(await api(path, update, 'PATCH'));
            setLogo(undefined);
            setDocuments(undefined);
            setAlerts(undefined);
            if (input.current) input.current.value = '';
            await refresh?.();
            setStatus(`تم حفظ ${heading}.`);
          } catch (failure) {
            setError((failure as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {isLogo ? (
          <>
            <label>
              ملف شعار الصيدلية
              <input
                type="file"
                ref={input}
                disabled={busy || !saved}
                accept="image/png,image/jpeg"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (!file) return;
                  setStatus('');
                  setError('');
                  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 13000) {
                    event.currentTarget.value = '';
                    setError('اختر صورة PNG أو JPEG لا تتجاوز ١٣ كيلوبايت.');
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => setLogo(String(reader.result));
                  reader.onerror = () => setError('تعذّر قراءة ملف الشعار.');
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            {preview && (
              <div className="actions compact">
                <img src={preview} alt="شعار الصيدلية" className="pharmacy-invoice-logo" />
                <button
                  className="ui-button secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => setLogo('')}
                >
                  إزالة الشعار
                </button>
              </div>
            )}
          </>
        ) : isAlerts ? (
          alertOptions && (
            <fieldset disabled={busy}>
              <legend>تنبيهات المخزون</legend>
              <label className="check">
                <input
                  type="checkbox"
                  checked={alertOptions.lowStockAlerts}
                  onChange={(event) =>
                    setAlerts({
                      lowStockAlerts: event.target.checked,
                      expiryAlertDays: alertOptions.expiryAlertDays,
                    })
                  }
                />
                تشغيل تنبيهات انخفاض المخزون
              </label>
              <label>
                تنبيه انتهاء الصلاحية قبل أيام
                <input
                  type="number"
                  min={0}
                  max={365}
                  required
                  value={alertOptions.expiryAlertDays}
                  onChange={(event) =>
                    setAlerts({
                      lowStockAlerts: alertOptions.lowStockAlerts,
                      expiryAlertDays: Number(event.target.value),
                    })
                  }
                />
              </label>
              <small>الصفر يعطّل تنبيهات الصلاحية.</small>
            </fieldset>
          )
        ) : (
          <>
            <p>حدّد الوثائق التي تريد إتاحتها للمشاركة. يُحدّد أسلوب الإرسال لاحقًا.</p>
            <fieldset disabled={busy || !saved}>
              <legend>الوثائق المتاحة للمشاركة</legend>
              {pharmacyDocumentTypes.map((type) => (
                <label className="check" key={type}>
                  <input
                    type="checkbox"
                    checked={checked.includes(type)}
                    onChange={(event) => {
                      setStatus('');
                      setDocuments(
                        event.target.checked
                          ? [...checked, type]
                          : checked.filter((item) => item !== type),
                      );
                    }}
                  />
                  {labels[type]}
                </label>
              ))}
            </fieldset>
          </>
        )}
        <div className="actions compact">
          <button
            className="ui-button"
            type="submit"
            disabled={
              busy || !saved || (isLogo ? logo === undefined : isAlerts ? !alerts : !documents)
            }
          >
            {isLogo ? 'حفظ الشعار' : `حفظ ${heading}`}
          </button>
          {isAlerts && openAlerts && (
            <button className="ui-button secondary" type="button" onClick={openAlerts}>
              عرض الإشعارات
            </button>
          )}
        </div>
        {error && (
          <p className="ui-error" role="alert">
            {error}
          </p>
        )}
        {status && (
          <p className="ui-success" role="status">
            {status}
          </p>
        )}
      </form>
    </section>
  );
}
