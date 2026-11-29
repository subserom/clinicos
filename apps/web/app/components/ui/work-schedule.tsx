'use client';
import type { WorkSchedule } from '../../../../../packages/contracts/src/schedules';
export const weekdayLabels = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];
export const defaultWorkSchedule: WorkSchedule = {
  slotMinutes: 30,
  capacity: 1,
  windows: [{ weekday: 0, start: '09:00', end: '17:00' }],
};
export default function WorkScheduleFields({
  value,
  onChange,
  disabled = false,
}: {
  value: WorkSchedule | null;
  onChange: (v: WorkSchedule | null) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="ui-form special-schedule" disabled={disabled}>
      <legend>الدوام وسعة الحجز — توقيت بغداد</legend>
      <label className="full">
        <input
          type="checkbox"
          checked={!!value}
          onChange={(e) => onChange(e.target.checked ? structuredClone(defaultWorkSchedule) : null)}
        />
        تفعيل مواعيد محددة بالسعة
      </label>
      {value && (
        <>
          <label>
            مدة الموعد بالدقائق
            <input
              aria-label="مدة الموعد بالدقائق"
              type="number"
              min={5}
              max={240}
              required
              value={value.slotMinutes}
              onChange={(e) => onChange({ ...value, slotMinutes: Number(e.target.value) })}
            />
          </label>
          <label>
            سعة كل موعد
            <input
              aria-label="سعة كل موعد"
              type="number"
              min={1}
              max={100}
              required
              value={value.capacity}
              onChange={(e) => onChange({ ...value, capacity: Number(e.target.value) })}
            />
          </label>
          <div className="full">
            {value.windows.map((w, i) => (
              <div className="special-schedule-row" key={i}>
                <label>
                  اليوم
                  <select
                    aria-label={'يوم الدوام ' + (i + 1)}
                    value={w.weekday}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        windows: value.windows.map((x, j) =>
                          j === i ? { ...x, weekday: Number(e.target.value) } : x,
                        ),
                      })
                    }
                  >
                    {weekdayLabels.map((d, n) => (
                      <option value={n} key={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  من
                  <input
                    type="time"
                    aria-label={'بداية الدوام ' + (i + 1)}
                    value={w.start}
                    required
                    onChange={(e) =>
                      onChange({
                        ...value,
                        windows: value.windows.map((x, j) =>
                          j === i ? { ...x, start: e.target.value } : x,
                        ),
                      })
                    }
                  />
                </label>
                <label>
                  إلى
                  <input
                    type="time"
                    aria-label={'نهاية الدوام ' + (i + 1)}
                    value={w.end}
                    required
                    onChange={(e) =>
                      onChange({
                        ...value,
                        windows: value.windows.map((x, j) =>
                          j === i ? { ...x, end: e.target.value } : x,
                        ),
                      })
                    }
                  />
                </label>
                <button
                  className="ui-button secondary"
                  type="button"
                  disabled={value.windows.length <= 1}
                  onClick={() =>
                    onChange({ ...value, windows: value.windows.filter((_, j) => j !== i) })
                  }
                >
                  حذف فترة الدوام {i + 1}
                </button>
              </div>
            ))}
          </div>
          <button
            className="ui-button secondary"
            type="button"
            disabled={value.windows.length >= 21}
            onClick={() =>
              onChange({
                ...value,
                windows: [
                  ...value.windows,
                  {
                    weekday: (value.windows.at(-1)!.weekday + 1) % 7,
                    start: '09:00',
                    end: '17:00',
                  },
                ],
              })
            }
          >
            إضافة فترة دوام
          </button>
        </>
      )}
      <p className="special-help full">
        لا تتداخل فترات اليوم الواحد. تغيير الدوام لا ينقل الحجوزات السابقة؛ يجب معالجة أي حجز
        متعارض أولاً.
      </p>
    </fieldset>
  );
}
