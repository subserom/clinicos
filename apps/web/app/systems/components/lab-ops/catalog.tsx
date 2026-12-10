'use client';
import { useState } from 'react';
import {
  labDefinition,
  type LabCatalogEntry,
} from '../../../../../../packages/contracts/src/laboratory';
import { labFields } from '../../../../../../packages/contracts/src/specialist';
import type { MedicalFormDefinition } from '../../../../../../packages/contracts/src/medical-forms';
import { MedicalFormRenderer } from '../../../clinic/forms/renderer';
import { money } from '../shared';
import type { LabOps } from './use-operations';
export default function Catalog({
  ops,
  specialty,
}: {
  ops: LabOps;
  specialty: keyof typeof labFields;
}) {
  const [id, setId] = useState('new'),
    entry = ops.data?.catalog.find((v) => v.id === id);
  return (
    <section className="ui-card">
      <h2>الخدمات وقوالب التقارير</h2>
      <p>
        كل حفظ ينشر إصداراً مستقلاً. الطلبات السابقة تحتفظ بقالبها ونتائجها الأصلية. المجالات
        المرجعية تُكتب من المختص ولا تُولّد تلقائياً.
      </p>
      <label>
        قالب الخدمة
        <select aria-label="قالب الخدمة" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="new">إنشاء خدمة</option>
          {ops.data?.catalog.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} — {money(c.price)} {c.active ? '' : '(مؤرشفة)'}
            </option>
          ))}
        </select>
      </label>
      <CatalogEditor
        key={id + ':' + (entry?.version || 0)}
        entry={entry}
        specialty={specialty}
        ops={ops}
      />
    </section>
  );
}
function CatalogEditor({
  entry,
  specialty,
  ops,
}: {
  entry?: LabCatalogEntry;
  specialty: keyof typeof labFields;
  ops: LabOps;
}) {
  const [definition, setDefinition] = useState<MedicalFormDefinition>(
      entry?.versions[0]?.definition || {
        schemaVersion: 1,
        title: 'تقرير الخدمة',
        fields: labFields[specialty].map((f) => ({
          id: f.key,
          label: f.label,
          type: 'long_text',
          maxLength: 4000,
          required: false,
        })),
      },
    ),
    [preview, setPreview] = useState(false),
    [values, setValues] = useState<Record<string, unknown>>({}),
    [localError, setLocalError] = useState('');
  const change = (i: number, field: MedicalFormDefinition['fields'][number]) =>
    setDefinition((d) => ({ ...d, fields: d.fields.map((f, n) => (n === i ? field : f)) }));
  return (
    <>
      <form
        className="ui-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setLocalError('');
          const parsed = labDefinition.safeParse(definition);
          if (!parsed.success) {
            setLocalError(
              'راجع مفاتيح الحقول وأنواعها ووحداتها؛ يجب أن تكون المفاتيح الإنجليزية فريدة وثابتة.',
            );
            return;
          }
          const f = new FormData(e.currentTarget);
          await ops.run(entry ? '/catalog/' + entry.id + '/versions' : '/catalog', {
            code: String(f.get('code')),
            name: String(f.get('name')),
            price: Number(f.get('price')),
            definition: parsed.data,
            ...(entry ? { expectedVersion: entry.version } : {}),
          });
        }}
      >
        <fieldset className="ui-form full" disabled={ops.busy}>
          <label>
            رمز الخدمة
            <input
              name="code"
              aria-label="رمز الخدمة"
              defaultValue={entry?.code || ''}
              readOnly={!!entry}
              required
              pattern="[A-Za-z0-9_-]{2,40}"
            />
          </label>
          <label>
            اسم الخدمة
            <input
              dir="auto"
              name="name"
              aria-label="اسم الخدمة"
              defaultValue={entry?.name || ''}
              required
              minLength={2}
              maxLength={160}
            />
          </label>
          <label>
            السعر الافتراضي (د.ع)
            <input
              name="price"
              aria-label="السعر الافتراضي (د.ع)"
              defaultValue={entry?.price || 0}
              type="number"
              min={0}
              max={1000000000}
              required
            />
          </label>
          <label>
            عنوان التقرير
            <input
              dir="auto"
              aria-label="عنوان التقرير"
              value={definition.title}
              onChange={(e) => setDefinition({ ...definition, title: e.target.value })}
              required
              maxLength={160}
            />
          </label>
          <div className="full">
            {definition.fields.map((f, i) => (
              <fieldset className="ui-form" key={i}>
                <legend>الحقل {i + 1}</legend>
                <label>
                  المفتاح الإنجليزي
                  <input
                    dir="auto"
                    value={f.id}
                    aria-label={'مفتاح الحقل ' + (i + 1)}
                    pattern="[A-Za-z][A-Za-z0-9_]{0,63}"
                    required
                    onChange={(e) => change(i, { ...f, id: e.target.value })}
                  />
                </label>
                <label>
                  عنوان الحقل
                  <input
                    dir="auto"
                    value={f.label}
                    required
                    maxLength={160}
                    onChange={(e) => change(i, { ...f, label: e.target.value })}
                  />
                </label>
                <label>
                  نوع الحقل
                  <select
                    aria-label={'نوع الحقل ' + (i + 1)}
                    value={f.type}
                    onChange={(e) => {
                      const type = e.target.value;
                      change(i, {
                        id: f.id,
                        label: f.label,
                        required: f.required,
                        ...(type === 'measurement'
                          ? { type: 'measurement', units: ['وحدة'] }
                          : type === 'number'
                            ? { type: 'number' }
                            : { type: type as 'short_text' | 'long_text', maxLength: 4000 }),
                      });
                    }}
                  >
                    <option value="short_text">نص قصير</option>
                    <option value="long_text">نص طويل</option>
                    <option value="number">رقم</option>
                    <option value="measurement">قياس بوحدة</option>
                    {!['short_text', 'long_text', 'number', 'measurement'].includes(f.type) && (
                      <option value={f.type}>{f.type}</option>
                    )}
                  </select>
                </label>
                {f.type === 'measurement' && (
                  <label>
                    وحدة القياس
                    <input
                      dir="auto"
                      aria-label={'وحدة الحقل ' + (i + 1)}
                      value={f.units[0]}
                      required
                      onChange={(e) => change(i, { ...f, units: [e.target.value] })}
                    />
                  </label>
                )}
                <label>
                  المجال المرجعي أو وصف الحقل
                  <input
                    dir="auto"
                    value={f.description || ''}
                    maxLength={500}
                    onChange={(e) => change(i, { ...f, description: e.target.value })}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={f.required}
                    onChange={(e) => change(i, { ...f, required: e.target.checked })}
                  />
                  مطلوب للاعتماد
                </label>
                <div className="actions">
                  <button
                    className="ui-button secondary"
                    type="button"
                    disabled={i === 0}
                    onClick={() =>
                      setDefinition((d) => {
                        const fields = [...d.fields];
                        [fields[i - 1], fields[i]] = [fields[i], fields[i - 1]];
                        return { ...d, fields };
                      })
                    }
                  >
                    نقل الحقل للأعلى
                  </button>
                  <button
                    className="ui-button secondary"
                    type="button"
                    disabled={definition.fields.length <= 1}
                    onClick={() =>
                      setDefinition((d) => ({ ...d, fields: d.fields.filter((_, j) => j !== i) }))
                    }
                  >
                    حذف الحقل من الإصدار الجديد
                  </button>
                </div>
              </fieldset>
            ))}
          </div>
          <button
            className="ui-button secondary"
            type="button"
            disabled={definition.fields.length >= 80}
            onClick={() =>
              setDefinition((d) => ({
                ...d,
                fields: [
                  ...d.fields,
                  {
                    id: 'field_' + crypto.randomUUID().slice(0, 8),
                    label: 'حقل جديد',
                    type: 'short_text',
                    maxLength: 4000,
                    required: false,
                  },
                ],
              }))
            }
          >
            إضافة حقل تقرير
          </button>
          <button
            className="ui-button secondary"
            type="button"
            onClick={() => setPreview(!preview)}
          >
            معاينة القالب
          </button>
          <button className="ui-button">
            {entry ? 'نشر إصدار جديد' : 'حفظ الخدمة ونشر قالبها'}
          </button>
        </fieldset>
      </form>
      {localError && (
        <p className="ui-error" role="alert">
          {localError}
        </p>
      )}
      {preview && (
        <MedicalFormRenderer definition={definition} values={values} onChange={setValues} />
      )}
      {entry && (
        <>
          <p>الإصدارات المنشورة: {entry.versions.map((v) => v.number).join('، ')}</p>
          <button
            className="ui-button secondary"
            disabled={ops.busy}
            onClick={() =>
              ops.run(
                '/catalog/' + entry.id,
                { version: entry.version, active: !entry.active },
                'PATCH',
              )
            }
          >
            {entry.active ? 'أرشفة الخدمة' : 'إعادة تفعيل الخدمة'}
          </button>
        </>
      )}
    </>
  );
}
