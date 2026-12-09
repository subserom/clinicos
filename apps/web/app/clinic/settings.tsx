'use client';
import TemplateManager from './forms/template-manager';
import SecretarySettings from './secretary-settings';
import { SiteManagement } from './sites';
import { useState } from 'react';
import DataExport from '../components/ui/data-export';
import ConnectionSettings from '../components/connections/settings';
import PasswordChange from '../components/ui/password-change';
import SettingsTabs from '../components/ui/settings-tabs';
import { type Actions, type Profile, Panel, Field, ErrorBox, useLoad, money } from './shared';
const weekday = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export default function ClinicSettings(
  a: Actions & { organizationId: string; branchId: string; clinicOS: boolean; owner?: boolean },
) {
  const canManage = a.can('settings.manage');
  return (
    <SettingsTabs
      label="تبويبات إعدادات العيادات"
      tabs={[
        ...(canManage
          ? [
              {
                id: 'profile',
                label: 'العيادة والدوام والأسعار',
                content: <ClinicProfile actions={a} clinicOS={a.clinicOS} />,
              },
            ]
          : []),
        ...(a.can('clinical.manage') && a.can('forms.view')
          ? [{ id: 'templates', label: 'القوالب الطبية', content: <TemplateManager {...a} /> }]
          : []),
        ...(a.clinicOS && a.can('staff.manage')
          ? [
              {
                id: 'staff',
                label: 'الفريق والدعوات',
                content: (
                  <SecretarySettings
                    key={a.organizationId + a.branchId}
                    organizationId={a.organizationId}
                    branchId={a.branchId}
                  />
                ),
              },
            ]
          : []),
        ...(a.clinicOS && canManage
          ? [
              {
                id: 'sites',
                label: 'إدارة العيادات',
                content: <SiteManagement organizationId={a.organizationId} />,
              },
            ]
          : []),
        ...(canManage && a.owner
          ? [
              {
                id: 'connections',
                label: 'الربط مع الأنظمة',
                content: (
                  <ConnectionSettings org={a.organizationId} branch={a.branchId} mode="source" />
                ),
              },
              {
                id: 'export',
                label: 'تصدير البيانات',
                content: <DataExport organizationId={a.organizationId} />,
              },
            ]
          : []),
        { id: 'security', label: 'الحساب والأمان', content: <PasswordChange /> },
      ]}
    />
  );
}

function ClinicProfile({ actions, clinicOS }: { actions: Actions; clinicOS: boolean }) {
  const { value: profile, error } = useLoad<Profile>(actions.api, 'profile');
  return (
    <>
      <ErrorBox message={error} />
      {profile && (
        <SettingsForm
          key={profile.version}
          initial={profile}
          actions={actions}
          clinicOS={clinicOS}
        />
      )}
    </>
  );
}

function SettingsForm({
  initial,
  actions: a,
  clinicOS,
}: {
  initial: Profile;
  actions: Actions;
  clinicOS: boolean;
}) {
  const [profile, setProfile] = useState(initial),
    [saved, setSaved] = useState(false);
  const [holidaysText, setHolidaysText] = useState(initial.holidays.join('\n'));
  const update = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setSaved(false);
    setProfile((p) => ({ ...p, [key]: value }));
  };
  return (
    <>
      <Panel title="العيادة والطبيب والدوام">
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            void a.run(async () => {
              const { clinicName: _, name: __, branchName: ___, ...body } = profile;
              const result = await a.api<Profile>(
                'profile',
                {
                  doctorName: body.doctorName,
                  specialty: body.specialty,
                  address: body.address,
                  phone: body.phone,
                  logo: body.logo,
                  workdays: body.workdays,
                  opensAt: body.opensAt,
                  closesAt: body.closesAt,
                  holidays: body.holidays,
                  capacity: body.capacity,
                  waitingAlertMinutes: body.waitingAlertMinutes ?? 30,
                  debtAlertDays: body.debtAlertDays ?? 1,
                  latePriority: body.latePriority,
                  defaultFee: body.defaultFee,
                  services: body.services,
                  printFooter: body.printFooter,
                  version: body.version,
                },
                'PATCH',
              );
              setProfile((p) => ({ ...p, ...result }));
              setSaved(true);
            });
          }}
        >
          <div className="clinic-form-grid">
            {clinicOS && (
              <>
                <Field
                  label="تنبيه الانتظار بعد دقائق"
                  type="number"
                  min={0}
                  max={1440}
                  value={profile.waitingAlertMinutes ?? 30}
                  onChange={(e) => update('waitingAlertMinutes', Number(e.target.value))}
                />
                <Field
                  label="تنبيه المستحقات بعد أيام"
                  type="number"
                  min={0}
                  max={365}
                  value={profile.debtAlertDays ?? 1}
                  onChange={(e) => update('debtAlertDays', Number(e.target.value))}
                />
                <p>
                  الصفر يعطّل التنبيه. المستحقات حسب الأيام التقويمية بتوقيت بغداد. القراءة والأرشفة
                  محفوظتان لكل حساب.
                </p>
              </>
            )}
            <Field
              label="اسم الطبيب"
              maxLength={120}
              value={profile.doctorName}
              onChange={(e) => update('doctorName', e.target.value)}
            />
            <Field
              label="الاختصاص"
              maxLength={120}
              value={profile.specialty}
              onChange={(e) => update('specialty', e.target.value)}
            />
            <Field
              label="عنوان العيادة"
              maxLength={300}
              value={profile.address}
              onChange={(e) => update('address', e.target.value)}
            />
            <Field
              label="هاتف العيادة"
              maxLength={40}
              value={profile.phone}
              onChange={(e) => update('phone', e.target.value)}
            />
            <Field
              label="بداية الاستقبال"
              type="time"
              required
              value={profile.opensAt}
              onChange={(e) => update('opensAt', e.target.value)}
            />
            <Field
              label="نهاية الاستقبال"
              type="time"
              required
              value={profile.closesAt}
              onChange={(e) => update('closesAt', e.target.value)}
            />
            <Field
              label="السعة اليومية"
              type="number"
              min={1}
              max={500}
              required
              value={profile.capacity}
              onChange={(e) => update('capacity', Number(e.target.value))}
            />
            <label className="field">
              <span>أولوية المريض المتأخر</span>
              <select
                value={profile.latePriority}
                onChange={(e) => update('latePriority', e.target.value)}
              >
                <option value="number">أصغر رقم حاضر (الافتراضي)</option>
                <option value="arrival">الأسبق في الوصول الفعلي</option>
              </select>
            </label>
          </div>
          <fieldset className="clinic-weekdays">
            <legend>أيام الدوام</legend>
            {weekday.map((d, i) => (
              <label className="clinic-check" key={d}>
                <input
                  type="checkbox"
                  checked={profile.workdays.includes(i)}
                  onChange={(e) =>
                    update(
                      'workdays',
                      e.target.checked
                        ? [...profile.workdays, i]
                        : profile.workdays.filter((v) => v !== i),
                    )
                  }
                />
                {d}
              </label>
            ))}
          </fieldset>
          <label className="field">
            <span>العطل: تاريخ بكل سطر بصيغة YYYY-MM-DD</span>
            <textarea
              rows={3}
              value={holidaysText}
              onChange={(e) => {
                setHolidaysText(e.target.value);
                update('holidays', e.target.value.split(/\s+/).filter(Boolean));
              }}
            />
          </label>
          <label className="field">
            <span>شعار العيادة (PNG/JPEG صغير، حتى ١٣ كيلوبايت)</span>
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                void a.run(async () => {
                  if (f.size > 13000) throw new Error('Logo too large');
                  const value = await new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(String(reader.result));
                    reader.onerror = reject;
                    reader.readAsDataURL(f);
                  });
                  update('logo', value);
                });
              }}
            />
            {profile.logo && (
              <>
                <img src={profile.logo} alt="شعار العيادة" className="clinic-logo-preview" />
                <button type="button" className="text-button" onClick={() => update('logo', '')}>
                  إزالة الشعار
                </button>
              </>
            )}
          </label>
          <h3>الخدمات والأسعار</h3>
          <p>تطبّق الأسعار على الزيارات الجديدة فقط. أجرة الزيارة السابقة تبقى محفوظة.</p>
          <Field
            label="أجرة الكشف الافتراضية بالدينار"
            type="number"
            min={0}
            max={1000000000}
            required
            value={profile.defaultFee}
            onChange={(e) => update('defaultFee', Number(e.target.value))}
          />
          {profile.services.map((s, i) => (
            <div className="clinic-form-grid" key={i}>
              <Field
                label={`اسم الخدمة ${i + 1}`}
                value={s.name}
                required
                minLength={2}
                maxLength={120}
                onChange={(e) =>
                  update(
                    'services',
                    profile.services.map((v, k) => (k === i ? { ...v, name: e.target.value } : v)),
                  )
                }
              />
              <Field
                label={`سعر الخدمة ${i + 1}`}
                type="number"
                value={s.price}
                min={0}
                required
                max={1000000000}
                onChange={(e) =>
                  update(
                    'services',
                    profile.services.map((v, k) =>
                      k === i ? { ...v, price: Number(e.target.value) } : v,
                    ),
                  )
                }
              />
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  update(
                    'services',
                    profile.services.filter((_, k) => k !== i),
                  )
                }
              >
                حذف الخدمة من القائمة
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button secondary"
            disabled={profile.services.length >= 30}
            onClick={() => update('services', [...profile.services, { name: '', price: 0 }])}
          >
            إضافة خدمة
          </button>
          <Field
            label="تذييل الوصفة والوصل"
            maxLength={300}
            value={profile.printFooter}
            onChange={(e) => update('printFooter', e.target.value)}
          />
          <button className="button primary" disabled={a.busy}>
            حفظ إعدادات العيادة
          </button>
          {saved && (
            <p role="status" className="notice success">
              تم حفظ إعدادات العيادة.
            </p>
          )}
        </form>
      </Panel>
      {!clinicOS && (
        <Panel title="الموظفون والأمان">
          <p>
            إدارة حسابات الموظفين والدعوات وصلاحيات الطبيب والسكرتير والجلسة وسجل التغييرات متاحة من
            إدارة المؤسسة.
          </p>
          <a className="button secondary" href="/workspace">
            فتح إدارة المؤسسة
          </a>
        </Panel>
      )}
    </>
  );
}
