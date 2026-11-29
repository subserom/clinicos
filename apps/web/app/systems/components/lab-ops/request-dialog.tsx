'use client';
import { useState } from 'react';
import { labLabels } from '../../../../../../packages/contracts/src/platform';
import type { LabOperationsData } from '../../../../../../packages/contracts/src/laboratory';
import { api, EntryDialog } from '../shared';
export default function LabRequestDialog({
  base,
  specialty,
  ops,
  booking,
  onClose,
  onDone,
}: {
  base: string;
  specialty: keyof typeof labLabels;
  ops: LabOperationsData | null;
  booking?: LabOperationsData['appointments'][number];
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [versionId, setVersionId] = useState(booking?.serviceVersionId || ''),
    versions =
      ops?.catalog.flatMap((c) => c.versions.map((v) => ({ ...v, active: c.active }))) || [],
    version = versions.find((v) => v.id === versionId),
    [service, setService] = useState(version?.name || ''),
    [price, setPrice] = useState(version?.price || 0);
  return (
    <EntryDialog
      title={'طلب جديد — ' + labLabels[specialty]}
      fields={[
        { name: 'reference', label: 'اسم أو رمز المراجع', value: booking?.reference },
        { name: 'paid', label: 'المبلغ المقبوض (د.ع)', type: 'number', value: 0 },
        {
          name: 'method',
          label: 'طريقة الدفع',
          value: 'cash',
          options: [
            { value: 'cash', label: 'نقداً' },
            { value: 'card', label: 'بطاقة' },
            { value: 'transfer', label: 'تحويل' },
          ],
        },
      ]}
      onClose={onClose}
      onSave={async (d, requestKey) => {
        await api(base + '/requests?specialty=' + specialty, {
          reference: d.reference,
          service,
          price,
          paid: Number(d.paid),
          method: d.method,
          requestKey,
          ...(versionId ? { serviceVersionId: versionId } : {}),
          ...(booking ? { appointmentId: booking.id } : {}),
        });
        await onDone();
      }}
    >
      <label className="full">
        قالب الخدمة للطلب
        <select
          aria-label="قالب الخدمة للطلب"
          disabled={!!booking}
          value={versionId}
          onChange={(e) => {
            setVersionId(e.target.value);
            const v = versions.find((v) => v.id === e.target.value);
            setService(v?.name || '');
            setPrice(v?.price || 0);
          }}
        >
          <option value="">خدمة نصية — النموذج السابق</option>
          {ops?.catalog
            .filter((c) => c.active || c.versions.some((v) => v.id === booking?.serviceVersionId))
            .map((c) => (
              <optgroup key={c.id} label={c.name}>
                {c.versions
                  .filter((_, i) => i === 0 || c.versions[i].id === booking?.serviceVersionId)
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · إصدار {v.number}
                    </option>
                  ))}
              </optgroup>
            ))}
        </select>
      </label>
      <label>
        الخدمة المطلوبة
        <input
          name="service"
          aria-label="الخدمة المطلوبة"
          required
          minLength={2}
          maxLength={160}
          readOnly={!!version}
          value={service}
          onChange={(e) => setService(e.target.value)}
        />
      </label>
      <label>
        سعر الخدمة (د.ع)
        <input
          name="price"
          aria-label="سعر الخدمة (د.ع)"
          required
          type="number"
          min={0}
          max={1000000000}
          value={price}
          onChange={(e) => setPrice(Number(e.target.value))}
        />
      </label>
      <p className="special-help full">
        يحفظ الطلب إصدار القالب المختار. السعر النهائي أعلاه خاص بهذه الفاتورة ولا يغيّر سعر
        الكتالوج.
      </p>
    </EntryDialog>
  );
}
