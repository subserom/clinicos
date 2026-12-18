'use client';
import { specialtyGroups } from '../../../../../packages/contracts/src/specialty-fields';
import { useEffect, useState } from 'react';
import { type Actions, Panel, Field, ErrorBox, describeError } from '../shared';
import { MedicalFormRenderer } from './renderer';
import {
  medicalFormSchema,
  type MedicalFormDefinition,
  type MedicalField,
} from '../../../../../packages/contracts/src/medical-forms';
import { moveField, newField, moveSection } from './template-tools';
type Template = {
  sensitivity?: string;
  id: string;
  name: string;
  builtInKey: string | null;
  groupKey?: string | null;
};
type Version = {
  id: string;
  status: string;
  number: number;
  revision: number;
  definition: MedicalFormDefinition;
};
const types: Record<MedicalField['type'], string> = {
  dental_chart: 'مخطط الأسنان',
  body_map: 'خريطة الجسم',
  growth_chart: 'منحنيات النمو',
  pregnancy_dates: 'حساب LMP التقويمي',
  image_pair: 'صور قبل وبعد',
  short_text: 'نص قصير',
  long_text: 'نص طويل',
  number: 'رقم',
  date: 'تاريخ',
  time: 'وقت',
  select: 'قائمة اختيار',
  multi_select: 'اختيار متعدد',
  checkbox: 'Checkbox',
  radio: 'Radio',
  measurement: 'قياس مع وحدة',
  vitals: 'علامات حيوية',
  repeating_table: 'جدول متكرر',
  note: 'عنوان قسم أو ملاحظة',
  attachment: 'مرجع مرفق',
  custom: 'حقل مرئي آمن',
};
export default function TemplateManager(a: Actions) {
  const [templates, setTemplates] = useState<Template[]>(),
    [selected, setSelected] = useState<Template>(),
    [versions, setVersions] = useState<Version[]>([]),
    [version, setVersion] = useState<Version>(),
    [definition, setDefinition] = useState<MedicalFormDefinition>(),
    [name, setName] = useState('قالب العيادة'),
    [type, setType] = useState<MedicalField['type']>('short_text'),
    [label, setLabel] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [preview, setPreview] = useState(false),
    [message, setMessage] = useState(''),
    [dirty, setDirty] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };
  const load = async () => setTemplates(await a.api<Template[]>('medical-forms/templates'));
  useEffect(() => {
    void run(load);
  }, [a.api]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const chooseVersion = (v: Version) => {
    setVersion(v);
    setDefinition(v.definition);
    setDirty(false);
    setMessage('');
  };
  const choose = async (t: Template) => {
    const rows = await a.api<Version[]>(`medical-forms/templates/${t.id}/versions`);
    setSelected(t);
    setVersions(rows);
    if (rows[0]) chooseVersion(rows[0]);
  };
  const update = (d: MedicalFormDefinition) => {
    setDefinition(d);
    setDirty(true);
    setMessage('تعديلات قالب غير محفوظة');
  };
  const restricted = selected?.sensitivity === 'mental_health' && !a.can('clinical.mental.write');
  const edit = !!version && version.status === 'draft' && a.can('forms.edit') && !restricted;
  const save = async () => {
    const parsed = medicalFormSchema.safeParse(definition);
    if (!parsed.success) throw new Error('Invalid medical form schema');
    const v = await a.api<Version>(
      `medical-forms/versions/${version!.id}`,
      { revision: version!.revision, definition: parsed.data },
      'PATCH',
    );
    setVersion(v);
    setDefinition(v.definition);
    setDirty(false);
    setMessage('تم حفظ مسودة القالب');
    return v;
  };
  return (
    <Panel title="إدارة القوالب الطبية">
      <ErrorBox message={error} />
      <p role="status">{busy ? 'جارٍ تنفيذ العملية…' : message}</p>
      {error && (
        <button className="button secondary" onClick={() => void run(load)}>
          إعادة المحاولة
        </button>
      )}
      {!templates && !error && <p>جارٍ تحميل القوالب…</p>}
      <p>
        المريض والطبيب وتاريخ الزيارة وحالة السجل بيانات ثابتة خارج القالب ولا يمكن إخفاؤها. القالب
        المنشور محفوظ؛ التخصيص يبدأ بنسخة أو إصدار جديد.
      </p>
      <label className="field">
        القالب
        <select
          aria-label="إدارة القالب"
          disabled={busy}
          value={selected?.id || ''}
          onChange={(e) => {
            if (dirty && !window.confirm('إلغاء تعديلات القالب غير المحفوظة؟')) return;
            const t = templates?.find((t) => t.id === e.target.value);
            if (t) void run(() => choose(t));
          }}
        >
          <option value="">اختر قالباً</option>
          {Object.entries(specialtyGroups).map(([group, label]) => (
            <optgroup key={group} label={label}>
              {templates
                ?.filter((t) => t.groupKey === group)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </optgroup>
          ))}
          {templates
            ?.filter((t) => !t.groupKey)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
        </select>
      </label>
      {selected && (
        <>
          <label className="field">
            الإصدار
            <select
              aria-label="إصدار القالب"
              value={version?.id || ''}
              onChange={(e) => {
                if (dirty && !window.confirm('إلغاء التعديلات غير المحفوظة؟')) return;
                const v = versions.find((v) => v.id === e.target.value);
                if (v) chooseVersion(v);
              }}
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.number} · {v.status === 'draft' ? 'مسودة' : 'منشور'}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="اسم النسخة الجديدة"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="clinic-actions">
            {a.can('forms.edit') && !restricted && version?.status === 'published' && (
              <button
                className="button secondary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const t = await a.api<Template>(
                      `medical-forms/templates/${selected.id}/clone`,
                      { name, versionId: version.id },
                    );
                    await load();
                    await choose(t);
                  })
                }
              >
                إنشاء نسخة مخصصة
              </button>
            )}
            {a.can('forms.edit') &&
              !restricted &&
              !selected.builtInKey &&
              version?.status === 'published' && (
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const v = await a.api<Version>(
                        `medical-forms/templates/${selected.id}/versions`,
                        { sourceVersionId: version.id },
                      );
                      setVersions((vs) => [v, ...vs]);
                      chooseVersion(v);
                    })
                  }
                >
                  إنشاء إصدار جديد
                </button>
              )}
            <button className="button secondary" onClick={() => setPreview((p) => !p)}>
              معاينة القالب
            </button>
          </div>
          {definition && (
            <>
              <fieldset className="control-stack" disabled={!edit || busy}>
                <Field
                  label="عنوان النموذج"
                  value={definition.title}
                  onChange={(e) => update({ ...definition, title: e.target.value })}
                />
                {definition.fields.map((f, i) => (
                  <div className="clinic-card" key={f.id}>
                    <Field
                      label={'عنوان الحقل ' + (i + 1)}
                      value={f.label}
                      onChange={(e) =>
                        update({
                          ...definition,
                          fields: definition.fields.map((v, j) =>
                            j === i ? { ...v, label: e.target.value } : v,
                          ),
                        })
                      }
                    />
                    <small>
                      {types[f.type]}
                      {f.legacyKey ? ' · مرتبط بالسجل الحالي' : ''}
                    </small>
                    <label className="clinic-check">
                      <input
                        type="checkbox"
                        aria-label={'مطلوب — ' + f.label}
                        disabled={f.type === 'note'}
                        checked={f.required}
                        onChange={(e) =>
                          update({
                            ...definition,
                            fields: definition.fields.map((v, j) =>
                              j === i
                                ? {
                                    ...v,
                                    required: e.target.checked,
                                    hidden: e.target.checked ? false : v.hidden,
                                  }
                                : v,
                            ),
                          })
                        }
                      />
                      حقل مطلوب
                    </label>
                    <label className="clinic-check">
                      <input
                        type="checkbox"
                        aria-label={'إخفاء — ' + f.label}
                        disabled={f.required}
                        checked={!!f.hidden}
                        onChange={(e) =>
                          update({
                            ...definition,
                            fields: definition.fields.map((v, j) =>
                              j === i ? { ...v, hidden: e.target.checked } : v,
                            ),
                          })
                        }
                      />
                      إخفاء الحقل الاختياري
                    </label>
                    {'options' in f && f.options && (
                      <Field
                        label={'خيارات — ' + f.label}
                        value={f.options.map((o) => o.label).join('|')}
                        onChange={(e) =>
                          update({
                            ...definition,
                            fields: definition.fields.map((v, j) =>
                              j === i
                                ? ({
                                    ...v,
                                    options: e.target.value
                                      .split('|')
                                      .map((label, n) => ({ value: 'option' + n, label })),
                                  } as MedicalField)
                                : v,
                            ),
                          })
                        }
                      />
                    )}
                    {f.type === 'measurement' && (
                      <Field
                        label={'الوحدات — ' + f.label}
                        value={f.units.join('|')}
                        onChange={(e) =>
                          update({
                            ...definition,
                            fields: definition.fields.map((v, j) =>
                              j === i
                                ? ({ ...v, units: e.target.value.split('|') } as MedicalField)
                                : v,
                            ),
                          })
                        }
                      />
                    )}
                    {f.type === 'note' && (
                      <Field
                        label={'محتوى — ' + f.label}
                        value={f.text}
                        onChange={(e) =>
                          update({
                            ...definition,
                            fields: definition.fields.map((v, j) =>
                              j === i ? ({ ...v, text: e.target.value } as MedicalField) : v,
                            ),
                          })
                        }
                      />
                    )}
                    {f.type === 'note' && (
                      <div className="clinic-actions">
                        <button
                          className="text-button"
                          onClick={() => update(moveSection(definition, i, -1))}
                        >
                          نقل القسم للأعلى — {f.label}
                        </button>
                        <button
                          className="text-button"
                          onClick={() => update(moveSection(definition, i, 1))}
                        >
                          نقل القسم للأسفل — {f.label}
                        </button>
                      </div>
                    )}
                    <div className="clinic-actions">
                      <button
                        className="text-button"
                        disabled={i === 0}
                        onClick={() => update(moveField(definition, i, -1))}
                      >
                        نقل للأعلى — {f.label}
                      </button>
                      <button
                        className="text-button"
                        disabled={i === definition.fields.length - 1}
                        onClick={() => update(moveField(definition, i, 1))}
                      >
                        نقل للأسفل — {f.label}
                      </button>
                    </div>
                  </div>
                ))}
                <label className="field">
                  نوع الحقل
                  <select
                    aria-label="نوع الحقل الجديد"
                    value={type}
                    onChange={(e) => setType(e.target.value as MedicalField['type'])}
                  >
                    {Object.entries(types).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  label="اسم الحقل الجديد"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
                <button
                  className="button secondary"
                  disabled={!label.trim() || definition.fields.length >= 80}
                  onClick={() => {
                    update({
                      ...definition,
                      fields: [
                        ...definition.fields,
                        newField(type, 'field' + crypto.randomUUID().replaceAll('-', ''), label),
                      ],
                    });
                    setLabel('');
                  }}
                >
                  إضافة حقل
                </button>
              </fieldset>
              <div className="actions compact">
                {edit && (
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await save();
                      })
                    }
                  >
                    حفظ مسودة القالب
                  </button>
                )}
                {a.can('forms.publish') && !restricted && version?.status === 'draft' && (
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const v = dirty ? await save() : version;
                        const published = await a.api<Version>(
                          `medical-forms/versions/${v.id}/publish`,
                          { revision: v.revision },
                        );
                        chooseVersion(published);
                        setVersions((vs) => vs.map((x) => (x.id === published.id ? published : x)));
                        setMessage('تم نشر إصدار جديد؛ الزيارات القديمة باقية بنسختها');
                      })
                    }
                  >
                    نشر إصدار جديد
                  </button>
                )}
                {version?.status === 'published' &&
                  !restricted &&
                  a.can('forms.publish') &&
                  a.can('forms.use') && (
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const me = await fetch('/api/auth/me').then((r) => r.json());
                          const assignments = await a.api<
                            {
                              id: string;
                              templateId: string;
                              doctorId: string | null;
                              active: boolean;
                              revision: number;
                            }[]
                          >('medical-forms/assignments');
                          const existing = assignments.find(
                            (x) =>
                              x.templateId === selected.id && x.doctorId === me.user.id && x.active,
                          );
                          const assignment = existing
                            ? await a.api<{ id: string }>(
                                'medical-forms/assignments/' + existing.id,
                                { revision: existing.revision, versionId: version.id },
                                'PATCH',
                              )
                            : await a.api<{ id: string }>('medical-forms/assignments', {
                                versionId: version.id,
                                doctorId: me.user.id,
                              });
                          await a.api(
                            'medical-forms/preference',
                            { assignmentId: assignment.id },
                            'PATCH',
                          );
                          setMessage('تم حفظ القالب المفضل لحسابك في هذه العيادة');
                        })
                      }
                    >
                      حفظ قالب مفضل وتفعيله لي
                    </button>
                  )}
                {version?.status === 'published' && !restricted && a.can('forms.publish') && (
                  <button className="button secondary" disabled={busy} onClick={() =>
                    void run(async () => {
                      const assignments = await a.api<{ doctorId: string | null; versionId: string; active: boolean }[]>(
                        'medical-forms/assignments?available=1',
                      );
                      const current = assignments.find((assignment) => assignment.active && !assignment.doctorId);
                      if (current?.versionId !== version.id)
                        await a.api('medical-forms/assignments', { versionId: version.id, doctorId: null });
                      setMessage('تم تعيين القالب للزيارات الجديدة في هذه العيادة');
                    })
                  }>
                    اعتماد القالب للعيادة
                  </button>
                )}
              </div>
              {preview && (
                <div role="region" aria-label="معاينة القالب">
                  <MedicalFormRenderer
                    definition={definition}
                    values={{}}
                    onChange={() => {}}
                    disabled
                  />
                </div>
              )}
            </>
          )}
        </>
      )}
    </Panel>
  );
}
