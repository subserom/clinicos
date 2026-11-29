'use client';
import { useState } from 'react';
import WorkScheduleFields from '../components/ui/work-schedule';
import {
  destinationLabels,
  type ComplexData,
  type ComplexDestination,
} from '../../../../packages/contracts/src/complex';
import { EntryDialog, api } from '../systems/components/shared';
export default function DestinationDialog({
  modal,
  data,
  selected,
  base,
  onClose,
  onDone,
}: {
  modal: string;
  data: ComplexData;
  selected: ComplexDestination | null;
  base: string;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [workSchedule, setWorkSchedule] = useState(selected?.workSchedule || null);
  return (
    <EntryDialog
      title={
        modal === 'doctor'
          ? 'إضافة طبيب'
          : modal === 'department'
            ? 'إضافة قسم'
            : 'تعديل الدوام والغرفة'
      }
      fields={[
        { name: 'name', label: 'الاسم', value: selected?.name },
        { name: 'room', label: 'الغرفة', required: false, value: selected?.room },
        { name: 'schedule', label: 'الدوام', required: false, value: selected?.schedule },
        { name: 'specialty', label: 'الاختصاص', required: false, value: selected?.specialty },
        ...(modal === 'editDestination'
          ? [
              {
                name: 'active',
                label: 'حالة العمل',
                value: String(selected?.active),
                options: [
                  { value: 'true', label: 'مفعّل' },
                  { value: 'false', label: 'متوقف' },
                ],
              },
            ]
          : []),
        ...(modal === 'doctor'
          ? [
              {
                name: 'memberId',
                label: 'حساب الطبيب',
                value: '',
                options: [
                  { value: '', label: 'غير معيّن بعد' },
                  ...data.staff
                    .filter(
                      (m) =>
                        m.role.permissions.includes('clinical.manage') &&
                        m.role.systemKey !== 'owner',
                    )
                    .map((m) => ({ value: m.id, label: m.user.name })),
                ],
                required: false,
              },
            ]
          : modal === 'department'
            ? [
                {
                  name: 'kind',
                  label: 'نوع القسم',
                  options: Object.entries(destinationLabels)
                    .filter(([k]) => k !== 'doctor')
                    .map(([value, label]) => ({ value, label })),
                },
              ]
            : []),
      ]}
      onClose={onClose}
      onSave={async (d) => {
        await api(
          base + '/destinations' + (modal === 'editDestination' ? '/' + selected!.id : ''),
          {
            ...d,
            workSchedule,
            ...(selected ? { version: selected.version || 0 } : {}),
            ...(modal === 'doctor' ? { kind: 'doctor', memberId: d.memberId || null } : {}),
            active: modal === 'editDestination' ? d.active === 'true' : true,
          },
          modal === 'editDestination' ? 'PATCH' : 'POST',
        );
        await onDone();
      }}
    >
      <WorkScheduleFields value={workSchedule} onChange={setWorkSchedule} />
    </EntryDialog>
  );
}
