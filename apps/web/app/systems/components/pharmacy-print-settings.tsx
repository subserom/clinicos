'use client';
import { useEffect, useState } from 'react';

// A local preference per branch and browser/device; it is not a company-wide policy.
const keyFor = (branchId: string) => 'pharmaOS:autoPrintAfterSale:' + branchId;
export function shouldAutoPrint(branchId: string): boolean {
  try {
    return (
      typeof window !== 'undefined' && window.localStorage.getItem(keyFor(branchId)) === 'true'
    );
  } catch {
    return false;
  }
}
export default function PharmacyPrintSettings({ branchId }: { branchId: string }) {
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setEnabled(shouldAutoPrint(branchId));
    setLoaded(true);
  }, [branchId]);
  return (
    <section className="ui-card" aria-label="إعدادات طباعة فواتير البيع">
      <h2>البيع والطباعة</h2>
      <p>خيارات طباعة فواتير الصيدلية على هذا الجهاز.</p>
      <label className="check">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!loaded}
          onChange={(event) => {
            const next = event.target.checked;
            try {
              window.localStorage.setItem(keyFor(branchId), String(next));
              setEnabled(next);
            } catch {
              // Do not claim a saved setting when storage is blocked.
              setEnabled(shouldAutoPrint(branchId));
            }
          }}
        />
        طباعة الفاتورة تلقائياً بعد إتمام البيع
      </label>
      <p className="special-help">
        الخيار معطّل افتراضياً، ويُحفظ على هذا المتصفح لهذا الفرع فقط. إذا كان مفعّلاً، يُفتح معاينة
        الوصل ويُطلب الطبع من المتصفح بعد نجاح البيع. قد تحتاج السماح للطباعة واختيار الطابعة.
      </p>
    </section>
  );
}
