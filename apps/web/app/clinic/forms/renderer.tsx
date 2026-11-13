'use client';
import { useEffect, useId, useState } from 'react';
import {
  type MedicalField,
  type MedicalFormDefinition,
  type MedicalValues,
  vitalMetrics,
  generalTemplateId,
} from '../../../../../packages/contracts/src/medical-forms';
import { type Api, ErrorBox, describeError } from '../shared';
type Attachment = { id: string; filename: string };
export function MedicalFormRenderer({
  definition,
  values,
  onChange,
  disabled = false,
  attachments = [],
}: {
  definition: MedicalFormDefinition;
  values: MedicalValues;
  onChange: (v: MedicalValues) => void;
  disabled?: boolean;
  attachments?: Attachment[];
}) {
  const prefix = useId();
  return (
    <div className="form" aria-label={definition.title}>
      {definition.fields.map((f) => (
        <div key={f.id}>
          {render(
            f,
            values[f.id],
            (v) => onChange({ ...values, [f.id]: v }),
            disabled,
            attachments,
            prefix + '-' + f.id,
          )}
        </div>
      ))}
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
): React.ReactNode {
  const input = { id, 'aria-label': f.label, disabled };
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
          {...input}
          maxLength={Math.min(f.maxLength, f.legacyKey === 'followUpPeriod' ? 120 : 4000)}
          value={String(value ?? '')}
          onChange={(e) => change(e.target.value)}
        />,
      );
    case 'long_text':
      return label(
        <textarea
          {...input}
          rows={3}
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
          <option value="">اختر</option>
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
              <span>القيمة</span>
              <input
                aria-label={f.label + ' — القيمة'}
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
              <span>الوحدة</span>
              <select
                aria-label={f.label + ' — الوحدة'}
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
    case 'attachment':
      return label(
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
      );
    case 'repeating_table': {
      const rows = (Array.isArray(value) ? value : []) as MedicalValues[];
      return (
        <fieldset disabled={disabled}>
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
                  حذف الصف {i + 1}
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
              إضافة صف — {f.label}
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
            {...input}
            maxLength={4000}
            value={String(value ?? '')}
            onChange={(e) => change(e.target.value)}
          />,
        )
      );
  }
}
type Loaded = {
  form: {
    templateId: string;
    definitionSnapshot: MedicalFormDefinition;
    values: MedicalValues;
    revision: number;
  };
  visitVersion: number;
  completed: boolean;
  attachments: Attachment[];
};
export default function VisitMedicalFormPanel({
  api,
  visitId,
  completed,
  onSaved,
  onDirtyChange,
  savingOtherChanges = false,
  visitVersion,
}: {
  api: Api;
  visitId: string;
  completed: boolean;
  onSaved: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  savingOtherChanges?: boolean;
  visitVersion?: number;
}) {
  const [data, setData] = useState<Loaded>(),
    [values, setValues] = useState<MedicalValues>({}),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const v = await api<Loaded>(`visits/${visitId}/medical-form`);
      setData(v);
      setValues(v.form.values);
      setError('');
      onDirtyChange?.(false);
    } catch (e) {
      setError(describeError(e));
    }
  };
  useEffect(() => {
    let alive = true;
    onDirtyChange?.(!completed);
    void api<Loaded>(`visits/${visitId}/medical-form`)
      .then((v) => {
        if (alive) {
          setData(v);
          setValues(v.form.values);
          setError('');
          onDirtyChange?.(false);
        }
      })
      .catch((e) => {
        if (alive) setError(describeError(e));
      });
    return () => {
      alive = false;
    };
  }, [api, visitId, onDirtyChange]);
  if (data?.form.templateId === generalTemplateId) return null;
  return (
    <section className="dynamic-medical-form">
      <h3>{data?.form.definitionSnapshot.title || 'النموذج الطبي'}</h3>
      <ErrorBox message={error} />
      {data && (
        <MedicalFormRenderer
          definition={data.form.definitionSnapshot}
          values={values}
          onChange={(v) => {
            setValues(v);
            onDirtyChange?.(true);
          }}
          disabled={completed || busy || savingOtherChanges}
          attachments={data.attachments}
        />
      )}
      <div className="clinic-actions">
        {!completed && data && (
          <button
            type="button"
            disabled={busy || savingOtherChanges}
            className="button primary"
            onClick={async () => {
              setBusy(true);
              onDirtyChange?.(true);
              setError('');
              try {
                const r = await api<{ form: Loaded['form']; visitVersion: number }>(
                  `visits/${visitId}/medical-form`,
                  {
                    revision: data.form.revision,
                    visitVersion: visitVersion ?? data.visitVersion,
                    values,
                  },
                  'PATCH',
                );
                setData({ ...data, ...r });
                onDirtyChange?.(false);
                onSaved();
              } catch (e) {
                setError(describeError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            حفظ النموذج الطبي
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          className="button secondary"
          onClick={() => void load()}
        >
          إعادة تحميل النموذج
        </button>
      </div>
      {!completed && (
        <small>
          احفظ إجابات النموذج قبل إكمال الزيارة. إعادة التحميل تستبدل التعديلات غير المحفوظة.
        </small>
      )}
    </section>
  );
}
