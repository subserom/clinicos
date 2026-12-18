'use client';
import { useState } from 'react';
import {
  toothStatuses,
  bodyRegions,
  pregnancyEstimate,
  type DentalValue,
  type BodyValue,
  type GrowthValue,
} from '../../../../../packages/contracts/src/specialty-fields';
import { baghdadDay } from '../../../../../packages/config/src/clinic-time';
export type PrivateImage = { id: string; filename: string; mime?: string; url?: string };
type Props = {
  id: string;
  label: string;
  type: string;
  value: unknown;
  disabled: boolean;
  onChange: (v: unknown) => void;
  attachments: PrivateImage[];
  history?: GrowthValue;
  language?: 'ar' | 'en';
};
/** Mirror the posterior view so patient right stays anatomically right, not viewer right. */
export function bodyRegionX(x: number, width: number, view: 'front' | 'back') {
  return view === 'back' ? 110 - x - width : x;
}
export function GrowthPlots({ rows }: { rows: GrowthValue }) {
  const metrics = [
    ['weightKg', 'الوزن (kg)'],
    ['heightCm', 'الطول (cm)'],
    ['headCm', 'محيط الرأس (cm)'],
  ] as const;
  return (
    <div className="clinic-form-grid">
      {metrics.map(([key, label]) => {
        const points = rows
          .filter((r) => r[key] !== null)
          .sort((a, b) => a.ageMonths - b.ageMonths);
        if (!points.length) return <p key={key}>{label}: لا قياسات بعد.</p>;
        const minX = Math.min(...points.map((p) => p.ageMonths)),
          maxX = Math.max(minX + 1, ...points.map((p) => p.ageMonths)),
          minY = Math.min(...points.map((p) => p[key]!)),
          maxY = Math.max(minY + 1, ...points.map((p) => p[key]!));
        const xy = (p: (typeof points)[number]) => [
          35 + ((p.ageMonths - minX) / (maxX - minX)) * 280,
          160 - ((p[key]! - minY) / (maxY - minY)) * 130,
        ];
        return (
          <figure key={key}>
            <figcaption>{label}</figcaption>
            <svg
              role="img"
              aria-label={'منحنى ' + label}
              viewBox="0 0 360 205"
              style={{ width: '100%', color: 'var(--ink)' }}
            >
              <path d="M35 20V160H325" fill="none" stroke="currentColor" />
              <polyline
                points={points.map((p) => xy(p).join(',')).join(' ')}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              />
              {points.map((p, i) => (
                <circle key={i} cx={xy(p)[0]} cy={xy(p)[1]} r="4" fill="currentColor">
                  <title>
                    {p.day}: {p[key]} · {p.ageMonths} شهر
                  </title>
                </circle>
              ))}
              <text x="35" y="180" fill="currentColor" fontSize="10">
                {minX} شهر / {minY}
              </text>
              <text x="240" y="195" fill="currentColor" fontSize="10">
                {maxX} شهر / {maxY}
              </text>
            </svg>
          </figure>
        );
      })}
    </div>
  );
}
export default function SpecialtyWidget(p: Props) {
  const [tooth, setTooth] = useState('11'),
    [view, setView] = useState<'front' | 'back'>('front');
  if (p.type === 'pregnancy_dates') {
    const v = p.value as { lmp: string; asOf: string } | null,
      estimate = v ? pregnancyEstimate(v.lmp, v.asOf) : null;
    return (
      <fieldset disabled={p.disabled}>
        <legend>{p.label}</legend>
        <label className="field">
          LMP — أول يوم لآخر دورة
          <input
            aria-label={p.label + ' — LMP'}
            type="date"
            value={v?.lmp || ''}
            onChange={(e) =>
              p.onChange(
                e.target.value ? { lmp: e.target.value, asOf: v?.asOf || baghdadDay() } : null,
              )
            }
          />
        </label>
        <label className="field">
          تاريخ التقييم
          <input
            aria-label={p.label + ' — تاريخ التقييم'}
            type="date"
            value={v?.asOf || baghdadDay()}
            onChange={(e) => v && p.onChange({ ...v, asOf: e.target.value })}
          />
        </label>
        {estimate && (
          <p role="status">
            عمر الحمل التقديري: {estimate.weeks} أسبوع و{estimate.extraDays} يوم · موعد الولادة
            المتوقع: {estimate.estimatedDueDay}
          </p>
        )}
        <small>
          حساب تقويمي تقديري من LMP + 280 يوماً؛ لا يؤكد الحمل ولا يستبدل تقييم الاختصاصي أو تأريخ
          السونار. لا يقترح أي إجراء.
        </small>
      </fieldset>
    );
  }
  if (p.type === 'dental_chart') {
    const rows = (p.value || []) as DentalValue,
      selected = rows.find((r) => r.tooth === tooth),
      current = selected || {
        tooth,
        status: 'other' as const,
        note: '',
        procedure: '',
        costIqd: 0,
      };
    const update = (r: typeof current) => p.onChange([...rows.filter((v) => v.tooth !== tooth), r]);
    const arches = [
      [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
      [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
      [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
      [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
    ];
    return (
      <fieldset style={{ minWidth: 0 }}>
        <legend>{p.label}</legend>
        <p>ترقيم FDI — جهة اليمين واليسار تخص المريض. الحالة المدخلة من الطبيب فقط.</p>
        {arches.map((arch, i) => (
          <div key={i}>
            <small>
              {i < 2 ? 'الأسنان الدائمة' : 'الأسنان اللبنية'} ·{' '}
              {i % 2 ? 'الفك السفلي' : 'الفك العلوي'}
            </small>
            <div dir="ltr" style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {arch.map((n) => (
                <button
                  type="button"
                  className="button secondary"
                  key={n}
                  aria-label={'السن ' + n}
                  aria-pressed={tooth === String(n)}
                  onClick={() => setTooth(String(n))}
                  title={
                    rows.find((r) => r.tooth === String(n))
                      ? toothStatuses[rows.find((r) => r.tooth === String(n))!.status]
                      : 'غير موثق'
                  }
                  style={{
                    padding: 8,
                    borderWidth: rows.some((r) => r.tooth === String(n)) ? 3 : 1,
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        ))}
        <fieldset disabled={p.disabled}>
          <legend>توثيق السن</legend>
          <h4>السن {tooth}</h4>
          <label className="field">
            الحالة
            <select
              aria-label={'حالة السن ' + tooth}
              value={selected?.status || ''}
              onChange={(e) =>
                e.target.value
                  ? update({ ...current, status: e.target.value as typeof current.status })
                  : p.onChange(rows.filter((r) => r.tooth !== tooth))
              }
            >
              <option value="">غير موثق</option>
              {Object.entries(toothStatuses).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            الإجراء
            <input
              dir="auto"
              aria-label={'إجراء السن ' + tooth}
              value={current.procedure}
              maxLength={1000}
              onChange={(e) => update({ ...current, procedure: e.target.value })}
            />
          </label>
          <label className="field">
            ملاحظة
            <input
              dir="auto"
              aria-label={'ملاحظة السن ' + tooth}
              value={current.note}
              maxLength={1000}
              onChange={(e) => update({ ...current, note: e.target.value })}
            />
          </label>
          <label className="field">
            الكلفة المسجلة (د.ع)
            <input
              aria-label={'كلفة السن ' + tooth}
              type="number"
              min={0}
              max={1e9}
              value={current.costIqd}
              onChange={(e) => update({ ...current, costIqd: Number(e.target.value) })}
            />
          </label>
        </fieldset>
        <p>مجموع الكلف المدخلة: {rows.reduce((n, r) => n + r.costIqd, 0)} د.ع — لا ينشئ فاتورة.</p>
        <ul>
          {rows.map((r) => (
            <li key={r.tooth}>
              السن {r.tooth}: {toothStatuses[r.status]} · {r.procedure} · {r.note} · {r.costIqd} د.ع
            </li>
          ))}
        </ul>
        {!p.disabled && selected && (
          <button
            type="button"
            className="text-button"
            onClick={() => p.onChange(rows.filter((r) => r.tooth !== tooth))}
          >
            مسح توثيق السن {tooth}
          </button>
        )}
      </fieldset>
    );
  }
  if (p.type === 'body_map') {
    const rows = (p.value || []) as BodyValue;
    const regions = [
      ['head', 45, 5, 20, 20],
      ['neck', 49, 27, 12, 10],
      ['chest', 36, 39, 38, 28],
      ['abdomen', 36, 69, 38, 27],
      ['back', 36, 39, 38, 57],
      ['right_arm', 12, 40, 20, 58],
      ['left_arm', 78, 40, 20, 58],
      ['right_leg', 34, 100, 20, 73],
      ['left_leg', 58, 100, 20, 73],
    ] as const;
    return (
      <fieldset>
        <legend>{p.label}</legend>
        <div className="clinic-actions">
          {(['front', 'back'] as const).map((v) => (
            <button
              type="button"
              className="button secondary"
              aria-pressed={view === v}
              key={v}
              onClick={() => setView(v)}
            >
              {v === 'front' ? 'أمام الجسم' : 'خلف الجسم'}
            </button>
          ))}
        </div>
        <svg
          viewBox="0 0 110 180"
          role="group"
          aria-label="خريطة مواضع الجسم"
          style={{ height: 280, width: '100%', color: 'var(--ink)' }}
        >
          {regions
            .filter((r) =>
              view === 'back' ? !['chest', 'abdomen'].includes(r[0]) : r[0] !== 'back',
            )
            .map(([region, x, y, w, h]) => (
              <g
                role="button"
                tabIndex={p.disabled ? -1 : 0}
                aria-disabled={p.disabled}
                aria-label={'موضع ' + bodyRegions[region]}
                key={region}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !p.disabled && rows.length < 50)
                    p.onChange([...rows, { id: crypto.randomUUID(), region, view, note: '' }]);
                }}
                onClick={() => {
                  if (!p.disabled && rows.length < 50)
                    p.onChange([...rows, { id: crypto.randomUUID(), region, view, note: '' }]);
                }}
              >
                <rect
                  x={bodyRegionX(x, w, view)}
                  y={y}
                  width={w}
                  height={h}
                  rx="7"
                  stroke="currentColor"
                  fill={
                    rows.some((r) => r.region === region && r.view === view)
                      ? 'var(--ink)'
                      : 'var(--surface)'
                  }
                  opacity="0.65"
                />
                <title>{bodyRegions[region]}</title>
              </g>
            ))}
        </svg>
        <small>رسم مواضع تقريبي، ليس تحديداً تشريحياً دقيقاً. اختر موضعاً ثم اكتب وصفه.</small>
        {rows.map((r, i) => (
          <div className="clinic-card" key={r.id}>
            <label className="field">
              {bodyRegions[r.region]} · {r.view === 'front' ? 'أمام' : 'خلف'}
              <textarea
                dir="auto"
                rows={1}
                aria-label={'وصف الموضع ' + (i + 1)}
                disabled={p.disabled}
                maxLength={1000}
                value={r.note}
                onChange={(e) =>
                  p.onChange(rows.map((v) => (v.id === r.id ? { ...v, note: e.target.value } : v)))
                }
              />
            </label>
            {!p.disabled && (
              <button
                type="button"
                className="text-button"
                onClick={() => p.onChange(rows.filter((v) => v.id !== r.id))}
              >
                حذف الموضع {i + 1}
              </button>
            )}
          </div>
        ))}
      </fieldset>
    );
  }
  if (p.type === 'growth_chart') {
    const rows = (p.value || []) as GrowthValue;
    return (
      <fieldset disabled={p.disabled}>
        <legend>{p.label}</legend>
        <p>
          منحنيات قياسات المريض فقط، بدون مرجع سكاني أو نسب مئينية أو تفسير آلي. العمر مدخل بالأشهر
          والوحدات ثابتة.
        </p>
        <GrowthPlots rows={[...(p.history || []), ...rows]} />
        {(p.history?.length || 0) > 0 && (
          <small>يتضمن العرض قياسات الزيارات المكتملة السابقة المصرح بها حتى هذه الزيارة.</small>
        )}
        {rows.map((r, i) => (
          <div className="clinic-card" key={i}>
            <div className="clinic-form-grid">
              <label className="field">
                التاريخ
                <input
                  type="date"
                  aria-label={'تاريخ قياس ' + (i + 1)}
                  value={r.day}
                  onChange={(e) =>
                    p.onChange(rows.map((v, n) => (n === i ? { ...v, day: e.target.value } : v)))
                  }
                />
              </label>
              {(
                [
                  ['ageMonths', 'العمر بالأشهر'],
                  ['weightKg', 'الوزن kg'],
                  ['heightCm', 'الطول cm'],
                  ['headCm', 'محيط الرأس cm'],
                ] as const
              ).map(([k, l]) => (
                <label className="field" key={k}>
                  {l}
                  <input
                    type="number"
                    step="any"
                    aria-label={l + ' ' + (i + 1)}
                    value={r[k] ?? ''}
                    onChange={(e) =>
                      p.onChange(
                        rows.map((v, n) =>
                          n === i
                            ? {
                                ...v,
                                [k]:
                                  e.target.value === ''
                                    ? k === 'ageMonths'
                                      ? 0
                                      : null
                                    : Number(e.target.value),
                              }
                            : v,
                        ),
                      )
                    }
                  />
                </label>
              ))}
            </div>
            {!p.disabled && (
              <button
                type="button"
                className="text-button"
                onClick={() => p.onChange(rows.filter((_, n) => n !== i))}
              >
                حذف القياس {i + 1}
              </button>
            )}
          </div>
        ))}
        {!p.disabled && (
          <button
            type="button"
            className="button secondary"
            disabled={rows.length >= 100}
            onClick={() =>
              p.onChange([
                ...rows,
                { day: baghdadDay(), ageMonths: 0, weightKg: null, heightCm: null, headCm: null },
              ])
            }
          >
            إضافة قياس نمو
          </button>
        )}
      </fieldset>
    );
  }
  if (p.type === 'image_pair') {
    const en = p.language === 'en';
    const v = (p.value || { beforeId: null, afterId: null, note: '' }) as {
      beforeId: string | null;
      afterId: string | null;
      note: string;
    };
    return (
      <fieldset disabled={p.disabled}>
        <legend>{p.label}</legend>
        <div className="clinic-form-grid">
          {(['beforeId', 'afterId'] as const).map((k) => {
            const file = p.attachments.find((a) => a.id === v[k]);
            const phase = k === 'beforeId' ? (en ? 'Before' : 'قبل') : (en ? 'After' : 'بعد');
            return (
              <div key={k}>
                <label className="field">
                  {phase}
                  <select
                    aria-label={p.label + ' — ' + phase}
                    value={v[k] || ''}
                    onChange={(e) => p.onChange({ ...v, [k]: e.target.value || null })}
                  >
                    <option value="">{en ? 'No image' : 'بدون صورة'}</option>
                    {p.attachments
                      .filter((a) => a.mime?.startsWith('image/'))
                      .map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.filename}
                        </option>
                      ))}
                  </select>
                </label>
                {file?.url && (
                  <img
                    alt={en ? phase + ' image' : 'الصورة ' + phase}
                    src={file.url}
                    style={{ maxWidth: '100%', maxHeight: 240 }}
                  />
                )}
              </div>
            );
          })}
        </div>
        <label className="field">
          {en ? 'Image notes' : 'ملاحظات الصور'}
          <input
            dir="auto"
            value={v.note}
            maxLength={1000}
            onChange={(e) => p.onChange({ ...v, note: e.target.value })}
          />
        </label>
      </fieldset>
    );
  }
  return null;
}
