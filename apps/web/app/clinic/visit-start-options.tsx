'use client';

import MedicalFormPicker from './forms/picker';
import { ErrorBox, useLoad, money, type Actions } from './shared';

export default function VisitStartOptions({
  actions,
  serviceName,
  setServiceName,
  formAssignmentId,
  setFormAssignmentId,
}: {
  actions: Actions;
  serviceName: string;
  setServiceName: (value: string) => void;
  formAssignmentId?: string;
  setFormAssignmentId: (value: string | undefined) => void;
}) {
  const { value: services, error } = useLoad<{ name: string; price?: number }[]>(
    actions.api,
    'services',
    actions.tick,
  );
  return (
    <details className="clinic-visit-start-options">
      <summary>اختيار خدمة أو قالب للكشف</summary>
      <ErrorBox message={error} />
      <label className="field">
        <span>الخدمة للزيارة الجديدة</span>
        <select
          aria-label="الخدمة للزيارة الجديدة"
          value={serviceName}
          onChange={(e) => setServiceName(e.target.value)}
        >
          <option value="">الكشف بالأجرة الافتراضية</option>
          {services?.map((s) => (
            <option key={s.name} value={s.name}>
              {s.name}
              {s.price === undefined ? '' : ' · ' + money(s.price)}
            </option>
          ))}
        </select>
      </label>
      {actions.can('forms.view') && actions.can('forms.use') && (
        <MedicalFormPicker
          api={actions.api}
          value={formAssignmentId ?? 'default'}
          onChange={(value) => setFormAssignmentId(value === 'default' ? undefined : value)}
        />
      )}
    </details>
  );
}
