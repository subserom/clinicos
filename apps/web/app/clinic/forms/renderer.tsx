'use client';
import { SpecialtyTrackingPanel } from './specialty-tracking';
import type { SpecialtyTracking } from '../../../../../packages/contracts/src/specialty-tracking';
import { useId, useEffect } from 'react';
import SpecialtyWidget from './specialty-widgets';
import { useFormDraft } from './use-form-draft';
import {
  type MedicalField,
  type MedicalFormDefinition,
  type MedicalValues,
  vitalMetrics,
  generalTemplateId,
} from '../../../../../packages/contracts/src/medical-forms';
import { type Api, ErrorBox } from '../shared';
type Attachment = { id: string; filename: string; mime?: string; url?: string };
export function MedicalFormRenderer({
  definition,
  values,
  onChange,
  disabled = false,
  attachments = [],
  clinicalActionsSeparate = false,
  growthHistory,
  tracking,
  language = 'ar',
  expandedGroups,
  readOnlyFields,
}: {
  definition: MedicalFormDefinition;
  values: MedicalValues;
  onChange: (v: MedicalValues) => void;
  disabled?: boolean;
  attachments?: Attachment[];
  clinicalActionsSeparate?: boolean;
  tracking?: SpecialtyTracking;
  growthHistory?: import('../../../../../packages/contracts/src/specialty-fields').GrowthValue;
  language?: 'ar' | 'en';
  expandedGroups?: ReadonlySet<string>;
  readOnlyFields?: ReadonlySet<string>;
}) {
  const prefix = useId();
  const groups: { heading?: Extract<MedicalField, { type: 'note' }>; fields: MedicalField[] }[] = [{ fields: [] }];
  for (const field of definition.fields) {
    if (field.hidden ||
        (clinicalActionsSeparate && ['prescription', 'followUpDay', 'followUpPeriod'].includes(field.legacyKey || '')))
      continue;
    if (field.type === 'note' && field.collapsible) groups.push({ heading: field, fields: [] });
    else groups.at(-1)!.fields.push(field);
  }
  const content = (fields: MedicalField[]) => fields.map((field) => (
    <div key={field.id}>
      {render(field, values[field.id], (value) => onChange({ ...values, [field.id]: value }),
        disabled || !!readOnlyFields?.has(field.id), attachments, prefix + '-' + field.id, growthHistory, language)}
    </div>
  ));
  return (
    <div className="form" aria-label={definition.title}>
      {groups.map(({ heading, fields }) => heading ? (
        <details key={heading.id} open={expandedGroups?.has(heading.id)}>
          <summary>{heading.label}</summary>
          <div className="form">
            {heading.text && <p>{heading.text}</p>}
            {content(fields)}
          </div>
        </details>
      ) : content(fields))}
      <SpecialtyTrackingPanel definition={definition} values={values} tracking={tracking} />
    </div>
  );
}
function render(
  f: MedicalField,
  value: unknown,
  change: (v: unknown) => void,
  disabled: boolean,
  attachments: Attachment[],
  id: string,
  growthHistory?: import('../../../../../packages/contracts/src/specialty-fields').GrowthValue,
  language: 'ar' | 'en' = 'ar',
): React.ReactNode {
  const input = { id, 'aria-label': f.label, disabled };
  const t = (ar: string, en: string) => language === 'ar' ? ar : en;
  const number = (v: string) => (v === '' ? null : Number(v));
  const label = (node: React.ReactNode) => (
    <label className="field" htmlFor={id}>
      <span>
        {f.label}
        {f.required ? ' *' : ''}
      </span>
      {node}
      {f.description && <small>{f.description}</small>}
    </label>
  );
  switch (f.type) {
    case 'dental_chart':
    case 'body_map':
    case 'growth_chart':
    case 'pregnancy_dates':
    case 'image_pair':
      return (
        <SpecialtyWidget
          id={id}
          label={f.label}
          type={f.type}
          value={value}
          disabled={disabled}
          onChange={change}
          attachments={attachments}
          history={growthHistory}
          language={language}
        />
      );
    case 'note':
      return (
        <section>
          <h3>{f.label}</h3>
          <p>{f.text}</p>
        </section>
      );
    case 'short_text':
      return label(
        <input
          dir="auto"
          {...input}
          maxLength={Math.min(f.maxLength, f.legacyKey === 'followUpPeriod' ? 120 : 4000)}
          value={String(value ?? '')}
          onChange={(e) => change(e.target.value)}
        />,
      );
    case 'long_text':
      return label(
        <textarea
          dir="auto"
          {...input}
          rows={1}
          maxLength={Math.min(f.maxLength, f.legacyKey === 'followUpPeriod' ? 120 : 4000)}
          value={String(value ?? '')}
          onChange={(e) => change(e.target.value)}
        />,
      );
    case 'number':
      return label(
        <input
          {...input}
          type="number"
          step="any"
          min={f.min}
          max={f.max}
          value={value == null ? '' : Number(value)}
          onChange={(e) => change(number(e.target.value))}
        />,
      );
    case 'date':
    case 'time':
      return label(
        <input
          {...input}
          type={f.type}
          value={String(value ?? '')}
          onChange={(e) => change(e.target.value || null)}
        />,
      );
    case 'checkbox':
      return (
        <label className="clinic-check">
          <input
            {...input}
            type="checkbox"
            checked={value === true}
            onChange={(e) => change(e.target.checked)}
          />
          {f.label}
        </label>
      );
    case 'select':
      return label(
        <select
          {...input}
          value={String(value ?? '')}
          onChange={(e) => change(e.target.value || null)}
        >
          <option value="">{t('اختر', 'Select')}</option>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>,
      );
    case 'multi_select':
      return label(
        <select
          {...input}
          multiple
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={(e) => change(Array.from(e.target.selectedOptions, (o) => o.value))}
        >
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>,
      );
    case 'radio':
      return (
        <fieldset disabled={disabled}>
          <legend>{f.label}</legend>
          {f.options.map((o) => (
            <label className="clinic-check" key={o.value}>
              <input
                type="radio"
                name={id}
                value={o.value}
                checked={value === o.value}
                onChange={() => change(o.value)}
              />
              {o.label}
            </label>
          ))}
        </fieldset>
      );
    case 'measurement': {
      const v = value as { value: number; unit: string } | null;
      return (
        <fieldset disabled={disabled}>
          <legend>
            {f.label}
            {f.required ? ' *' : ''}
          </legend>
          <div className="clinic-form-grid">
            <label className="field">
              <span>{t('القيمة', 'Value')}</span>
              <input
                aria-label={f.label + ' — ' + t('القيمة', 'Value')}
                type="number"
                step="any"
                min={f.min}
                max={f.max}
                value={v?.value ?? ''}
                onChange={(e) =>
                  change(
                    e.target.value === ''
                      ? null
                      : { value: Number(e.target.value), unit: v?.unit || f.units[0] },
                  )
                }
              />
            </label>
            <label className="field">
              <span>{t('الوحدة', 'Unit')}</span>
              <select
                aria-label={f.label + ' — ' + t('الوحدة', 'Unit')}
                disabled={v?.value == null}
                value={v?.unit || f.units[0]}
                onChange={(e) => change({ ...v, unit: e.target.value })}
              >
                {f.units.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>
      );
    }
    case 'vitals':
      return (
        <fieldset disabled={disabled}>
          <legend>{f.label}</legend>
          <div className="clinic-form-grid">
            {f.metrics.map((k) => {
              const m = vitalMetrics[k],
                v = (value || {}) as Record<string, number>;
              return (
                <label className="field" key={k}>
                  <span>
                    {m.label} ({m.unit})
                  </span>
                  <input
                    type="number"
                    step="any"
                    aria-label={f.label + ' — ' + m.label}
                    min={m.min}
                    max={m.max}
                    value={v[k] ?? ''}
                    onChange={(e) => {
                      const next = { ...v };
                      if (e.target.value === '') delete next[k];
                      else next[k] = Number(e.target.value);
                      change(next);
                    }}
                  />
                </label>
              );
            })}
          </div>
        </fieldset>
      );
    case 'attachment': {
      const selected = attachments.find((asset) => asset.id === value);
      return <> {label(
        <select
          {...input}
          value={String(value ?? '')}
          onChange={(e) => change(e.target.value || null)}
        >
          <option value="">بدون مرفق</option>
          {attachments.map((a) => (
            <option key={a.id} value={a.id}>
              {a.filename}
            </option>
          ))}
        </select>,
      )}
      {selected?.url?.startsWith('/api/organizations/') && (
        <a className="text-button" href={selected.url}>فتح المرفق · {selected.filename}</a>
      )}
      </>;
    }
    case 'repeating_table': {
      const rows = (Array.isArray(value) ? value : []) as MedicalValues[];
      return (
        <fieldset className="control-stack" disabled={disabled}>
          <legend>{f.label}</legend>
          {rows.map((row, i) => (
            <section className="clinic-card" key={i}>
              <div className="clinic-form-grid">
                {f.columns.map((c) => (
                  <div key={c.id}>
                    {render(
                      { ...c, label: `${c.label} · ${i + 1}` },
                      row[c.id],
                      (v) => change(rows.map((r, n) => (n === i ? { ...r, [c.id]: v } : r))),
                      disabled,
                      attachments,
                      id + '-' + i + '-' + c.id,
                      undefined,
                      language,
                    )}
                  </div>
                ))}
              </div>
              {!disabled && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => change(rows.filter((_, n) => n !== i))}
                >
                  {t('حذف الصف', 'Remove row')} {i + 1}
                </button>
              )}
            </section>
          ))}
          {!disabled && (
            <button
              type="button"
              className="button secondary"
              disabled={rows.length >= f.maxRows}
              onClick={() => change([...rows, {}])}
            >
              {t('إضافة صف', 'Add row')} — {f.label}
            </button>
          )}
        </fieldset>
      );
    }
    case 'custom':
      return f.widget === 'segmented' ? (
        <fieldset disabled={disabled}>
          <legend>{f.label}</legend>
          <div className="clinic-actions">
            {f.options!.map((o) => (
              <button
                key={o.value}
                type="button"
                className="button secondary"
                aria-pressed={value === o.value}
                onClick={() => change(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </fieldset>
      ) : f.widget === 'rating' ? (
        label(
          <input
            {...input}
            type="number"
            min={0}
            max={10}
            step={1}
            value={value == null ? '' : Number(value)}
            onChange={(e) => change(number(e.target.value))}
          />,
        )
      ) : (
        label(
          <input
            dir="auto"
            {...input}
            maxLength={4000}
            value={String(value ?? '')}
            onChange={(e) => change(e.target.value)}
          />,
        )
      );
  }
}
export default function VisitMedicalFormPanel({
  api,
  visitId,
  completed,
  onSaved,
  onDirtyChange,
  savingOtherChanges = false,
  visitVersion,
  registerSave,
  coreFieldsSeparate = false,
}: {
  api: Api;
  visitId: string;
  completed: boolean;
  onSaved: () => void | Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
  savingOtherChanges?: boolean;
  visitVersion?: number;
  registerSave?: (save: (() => Promise<void>) | null) => void;
  coreFieldsSeparate?: boolean;
}) {
  const draft = useFormDraft(api, visitId, completed, visitVersion, onSaved, onDirtyChange);
  const { data, values, status, error, remote } = draft;
  useEffect(() => {
    registerSave?.(draft.save);
    return () => registerSave?.(null);
  }, [registerSave, draft.save]);
  if (data?.form.templateId === generalTemplateId) return null;
  const definition = data?.form.definitionSnapshot;
  const filtered = coreFieldsSeparate && definition?.fields.some((field) =>
    field.type === 'note' && field.collapsible,
  ) ? {
    ...definition,
    fields: definition.fields.filter((field) =>
      !field.legacyKey && field.id !== 'visitSection' && field.id !== 'specialtySection',
    ),
  } : definition;
  return (
    <section className="dynamic-medical-form">
      <h3>{data?.form.definitionSnapshot.title || 'النموذج الطبي'}</h3>
      <p role="status">
        {
          {
            loading: 'جارٍ تحميل النموذج…',
            pending: 'تغييرات معلقة — لم يؤكد الخادم حفظها بعد',
            saving: 'جارٍ الحفظ…',
            saved: 'تم الحفظ',
            error: 'فشل الحفظ — تغييراتك باقية في هذه الصفحة',
            conflict: 'تعارض بالإصدار — لم نستبدل تعديل التبويب الآخر',
          }[status]
        }
      </p>
      {draft.recovered && (
        <p className="notice">
          استُرجعت آخر مسودة أكد الخادم حفظها. كانت هناك تغييرات معلقة قبل التحديث؛ راجع السجل قبل
          المتابعة.
        </p>
      )}
      <ErrorBox message={error} />
      {data && filtered && (
        <MedicalFormRenderer
          clinicalActionsSeparate
          growthHistory={data.growthHistory}
          tracking={data.tracking}
          definition={filtered}
          values={values}
          onChange={draft.change}
          disabled={
            completed || status === 'loading' || savingOtherChanges || status === 'conflict'
          }
          attachments={data.attachments}
        />
      )}
      {remote && (
        <details>
          <summary>مراجعة النسخة المحفوظة في الخادم</summary>
          <MedicalFormRenderer
            definition={remote.form.definitionSnapshot}
            values={remote.form.values}
            onChange={() => {}}
            disabled
            attachments={remote.attachments}
          />
        </details>
      )}
      <div className="clinic-actions">
        {!completed && data && (
          <button
            type="button"
            className="button primary"
            disabled={status === 'loading' || savingOtherChanges || status === 'conflict'}
            onClick={() => void draft.save()}
          >
            {status === 'error' ? 'إعادة محاولة الحفظ' : 'حفظ النموذج الطبي'}
          </button>
        )}
        <button
          type="button"
          className="button secondary"
          disabled={status === 'saving'}
          onClick={draft.acceptRemote}
        >
          إعادة تحميل النموذج
        </button>
        {!data && (
          <button className="button secondary" onClick={() => void draft.load()}>
            إعادة المحاولة
          </button>
        )}
      </div>
      {!completed && (
        <small>
          الحفظ تلقائي. عند التعارض راجع نسخة الخادم قبل إعادة تحميلها؛ التحديث يسترجع آخر مسودة
          مؤكدة، وقد تفقد التعديلات المعلقة إذا تجاهلت تنبيه المغادرة.
        </small>
      )}
    </section>
  );
}
