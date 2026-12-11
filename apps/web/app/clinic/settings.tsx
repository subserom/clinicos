'use client';
import TemplateManager from './forms/template-manager';
import SecretarySettings from './secretary-settings';
import { SiteManagement } from './sites';
import { useState } from 'react';
import type {
  ClinicCommunicationSettings,
  CommunicationDocumentType,
} from '../../../../packages/contracts/src/clinic';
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
  const { value: loaded, error } = useLoad<Profile>(a.api, canManage ? 'profile' : '');
  const [savedProfile, setSavedProfile] = useState<Profile>();
  const profile = savedProfile ?? loaded;
  async function save(next: Profile) {
    const result = await a.api<Profile>(
      'profile',
      {
        doctorName: next.doctorName,
        specialty: next.specialty,
        address: next.address,
        phone: next.phone,
        logo: next.logo,
        workdays: next.workdays,
        opensAt: next.opensAt,
        closesAt: next.closesAt,
        holidays: next.holidays,
        capacity: next.capacity,
        waitingAlertMinutes: next.waitingAlertMinutes ?? 30,
        debtAlertDays: next.debtAlertDays ?? 1,
        latePriority: next.latePriority,
        defaultFee: next.defaultFee,
        services: next.services,
        printFooter: next.printFooter,
        version: next.version,
      },
      'PATCH',
    );
    const saved = { ...next, ...result };
    setSavedProfile(saved);
    return saved;
  }
  return (
    <SettingsTabs
      label="تبويبات إعدادات العيادات"
      tabs={[
        ...(canManage
          ? [
              {
                id: 'profile',
                label: 'العيادة والدوام والأسعار',
                content: (
                  <>
                    <ErrorBox message={error} />
                    {profile && (
                      <SettingsForm
                        initial={profile}
                        actions={a}
                        clinicOS={a.clinicOS}
                        save={(draft) =>
                          save({
                            ...draft,
                            version: profile.version,
                            waitingAlertMinutes: profile.waitingAlertMinutes,
                            debtAlertDays: profile.debtAlertDays,
                          })
                        }
                      />
                    )}
                  </>
                ),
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
        {
          id: 'notifications',
          label: 'الإشعارات',
          content: (
            <Panel title="إعدادات الإشعارات">
              {a.clinicOS && canManage ? (
                <>
                  <ErrorBox message={error} />
                  {profile && <NotificationSettings actions={a} profile={profile} save={save} />}
                </>
              ) : (
                <p>لا توجد إعدادات إشعارات متاحة لهذا الحساب.</p>
              )}
              {a.can('notifications.access') && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => a.go('notifications')}
                >
                  عرض الإشعارات
                </button>
              )}
            </Panel>
          ),
        },
        {
          id: 'contact',
          label: 'التواصل',
          content: a.clinicOS ? (
            <Panel title="إعدادات التواصل">
              {canManage ? (
                <CommunicationSettings key={`${a.organizationId}:${a.branchId}`} actions={a} />
              ) : (
                <p>إعدادات التواصل متاحة للحسابات المخوّلة بإدارة إعدادات العيادة.</p>
              )}
            </Panel>
          ) : null,
        },
        { id: 'security', label: 'الحساب والأمان', content: <PasswordChange /> },
      ]}
    />
  );
}

const communicationDocuments = {
  prescription: 'الوصفة الطبية',
  exams: 'طلبات الفحوص ونتائجها المعتمدة',
  treatment_plan: 'الخطة العلاجية',
  receipt: 'وصل الدفع',
} satisfies Record<CommunicationDocumentType, string>;

function CommunicationSettings({ actions: a }: { actions: Actions }) {
  const path = 'communication-settings';
  const { value, error, loading } = useLoad<ClinicCommunicationSettings>(a.api, path);
  const [draft, setDraft] = useState<ClinicCommunicationSettings>();
  const [saved, setSaved] = useState(false);
  const settings = draft ?? value;
  function change(patch: Partial<ClinicCommunicationSettings>) {
    if (!settings) return;
    setDraft({ ...settings, ...patch });
    setSaved(false);
  }
  return (
    <>
      <p>اضبط تفضيلات واتساب ومشاركة الوثائق لهذا الفرع.</p>
      <small>تُحفظ التفضيلات فقط. الإرسال وجدولة التذكيرات غير مفعّلين في هذه المرحلة.</small>
      <ErrorBox message={error} />
      {loading && <p role="status">جارٍ تحميل إعدادات التواصل…</p>}
      {settings && (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            void a.run(async () => {
              const result = await a.api<ClinicCommunicationSettings>(path, settings, 'PATCH');
              setDraft(result);
              setSaved(true);
            });
          }}
        >
          <fieldset disabled={a.busy}>
            <legend>واتساب وتذكير المتابعة</legend>
            <div className="clinic-form-grid">
              <label className="clinic-check">
                <input
                  type="checkbox"
                  checked={settings.whatsappEnabled}
                  onChange={(event) => change({ whatsappEnabled: event.target.checked })}
                />
                تفعيل واتساب لهذا الفرع
              </label>
              <label className="clinic-check">
                <input
                  type="checkbox"
                  checked={settings.followUpReminderEnabled}
                  onChange={(event) => change({ followUpReminderEnabled: event.target.checked })}
                />
                تفعيل تذكير المتابعة
              </label>
              <label>
                عدد الأيام قبل الموعد
                <input
                  type="number"
                  min={1}
                  max={30}
                  step={1}
                  required
                  value={settings.followUpReminderDaysBefore || ''}
                  onChange={(event) =>
                    change({ followUpReminderDaysBefore: Number(event.target.value) })
                  }
                />
              </label>
              <label>
                ساعة التذكير (بتوقيت بغداد)
                <input
                  type="time"
                  required
                  value={settings.followUpReminderLocalTime}
                  onChange={(event) => change({ followUpReminderLocalTime: event.target.value })}
                />
              </label>
            </div>
          </fieldset>
          <fieldset disabled={a.busy}>
            <legend>الوثائق المتاحة للمشاركة</legend>
            <div className="clinic-form-grid">
              {Object.entries(communicationDocuments).map(([type, label]) => (
                <label className="clinic-check" key={type}>
                  <input
                    type="checkbox"
                    checked={settings.documentTypes.includes(type)}
                    onChange={(event) =>
                      change({
                        documentTypes: event.target.checked
                          ? [...settings.documentTypes, type]
                          : settings.documentTypes.filter((item) => item !== type),
                      })
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" className="button primary" disabled={a.busy || !draft || saved}>
            حفظ إعدادات التواصل
          </button>
          {saved && (
            <p role="status" className="notice success">
              تم حفظ إعدادات التواصل.
            </p>
          )}
        </form>
      )}
    </>
  );
}

function NotificationSettings({
  actions: a,
  profile,
  save,
}: {
  actions: Actions;
  profile: Profile;
  save: (profile: Profile) => Promise<Profile>;
}) {
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="form"
      onChange={() => setSaved(false)}
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void a.run(async () => {
          await save({
            ...profile,
            waitingAlertMinutes: Number(fields.get('waitingAlertMinutes')),
            debtAlertDays: Number(fields.get('debtAlertDays')),
          });
          setSaved(true);
        });
      }}
    >
      <div className="clinic-form-grid">
        <Field
          label="تنبيه الانتظار بعد دقائق"
          name="waitingAlertMinutes"
          type="number"
          min={0}
          max={1440}
          defaultValue={profile.waitingAlertMinutes ?? 30}
          required
        />
        <Field
          label="تنبيه المستحقات بعد أيام"
          name="debtAlertDays"
          type="number"
          min={0}
          max={365}
          defaultValue={profile.debtAlertDays ?? 1}
          required
        />
      </div>
      <p>
        الصفر يعطّل التنبيه. المستحقات حسب الأيام التقويمية بتوقيت بغداد. القراءة والأرشفة محفوظتان
        لكل حساب.
      </p>
      <button className="button primary" disabled={a.busy}>
        حفظ إعدادات الإشعارات
      </button>
      {saved && (
        <p role="status" className="notice success">
          تم حفظ إعدادات الإشعارات.
        </p>
      )}
    </form>
  );
}

function SettingsForm({
  initial,
  actions: a,
  clinicOS,
  save,
}: {
  initial: Profile;
  actions: Actions;
  clinicOS: boolean;
  save: (profile: Profile) => Promise<Profile>;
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
              setProfile(await save(profile));
              setSaved(true);
            });
          }}
        >
          <div className="clinic-form-grid">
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
              dir="auto"
              rows={1}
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
