'use client';
import type { ReactNode } from 'react';
import { Field, type Patient } from './shared';
export function registrationValues(f: FormData) {
  const age = String(f.get('ageValue') || '');
  return {
    name: String(f.get('name') || ''),
    phone: String(f.get('phone') || ''),
    ageValue: age === '' ? null : Number(age),
    ageUnit: age === '' ? null : String(f.get('ageUnit')),
    sex: String(f.get('sex') || 'unspecified'),
    maritalStatus: f.get('maritalStatus') || null,
    occupation: f.get('occupation') || null,
    address: String(f.get('address') || ''),
    registrationNotes: String(f.get('registrationNotes') || ''),
  };
}
export default function RegistrationFields({
  patient,
  nameLabel = 'الاسم الكامل',
  phoneRequired = true,
  onPhoneChange,
  phoneFeedback,
}: {
  patient?: Patient;
  nameLabel?: string;
  phoneRequired?: boolean;
  onPhoneChange?: (value: string) => void;
  phoneFeedback?: ReactNode;
}) {
  return (
    <div className="clinic-form-grid reception-patient-fields">
      <Field
        label={nameLabel}
        name="name"
        required
        minLength={2}
        maxLength={120}
        defaultValue={patient?.name}
        autoComplete="name"
      />
      <Field
        label="رقم الهاتف"
        name="phone"
        type="tel"
        required={phoneRequired}
        pattern={phoneRequired ? '.*\\S.*' : undefined}
        maxLength={40}
        defaultValue={patient?.phone}
        autoComplete="tel"
        onChange={onPhoneChange ? (event) => onPhoneChange(event.currentTarget.value) : undefined}
      />
      {phoneFeedback && <div className="reception-wide">{phoneFeedback}</div>}
      <div className="reception-age">
        <Field
          label="العمر"
          name="ageValue"
          type="number"
          min={0}
          max={1500}
          step={1}
          defaultValue={patient?.ageValue ?? ''}
        />
        <label className="field">
          <span>وحدة العمر</span>
          <select aria-label="وحدة العمر" name="ageUnit" defaultValue={patient?.ageUnit || 'years'}>
            <option value="years">سنة</option>
            <option value="months">شهر</option>
          </select>
        </label>
      </div>
      <label className="field">
        <span>الجنس</span>
        <select aria-label="الجنس" name="sex" defaultValue={patient?.sex || 'unspecified'}>
          <option value="unspecified">غير مسجّل</option>
          <option value="male">ذكر</option>
          <option value="female">أنثى</option>
        </select>
      </label>
      <label className="field">
        <span>الحالة الاجتماعية</span>
        <select
          aria-label="الحالة الاجتماعية"
          name="maritalStatus"
          defaultValue={patient?.maritalStatus || ''}
        >
          <option value="">اختر الحالة</option>
          <option value="single">أعزب</option>
          <option value="married">متزوج</option>
        </select>
      </label>
      <label className="field">
        <span>الحالة المهنية</span>
        <select
          aria-label="الحالة المهنية"
          name="occupation"
          defaultValue={patient?.occupation || ''}
        >
          <option value="">اختر الحالة</option>
          <option value="student">طالب</option>
          <option value="employee">موظف</option>
          <option value="self_employed">كاسب</option>
          <option value="unemployed">عاطل</option>
        </select>
      </label>
      <div className="reception-wide">
        <Field label="العنوان" name="address" maxLength={300} defaultValue={patient?.address} />
      </div>
      <label className="field reception-wide">
        <span>ملاحظات التسجيل (اختياري)</span>
        <textarea
          dir="auto"
          name="registrationNotes"
          rows={1}
          maxLength={4000}
          defaultValue={patient?.registrationNotes || ''}
        />
      </label>
      {patient?.birthDate && (
        <small className="reception-wide">
          تاريخ الميلاد السابق محفوظ في الملف. العمر المدخل يُحفظ كتقدير بتاريخ التسجيل.
        </small>
      )}
    </div>
  );
}
