'use client';
import { SiteManagement } from './sites';
import { useState } from 'react';
import { type Actions, type Profile, Panel, Field, ErrorBox, useLoad, money } from './shared';
const weekday = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export default function ClinicSettings(a: Actions & { organizationId: string; clinicOS: boolean }) {
  const { value: profile, error } = useLoad<Profile>(a.api, 'profile');
  return (
    <>
      <ErrorBox message={error} />
      {profile && (
        <SettingsForm key={profile.version} initial={profile} actions={a} clinicOS={a.clinicOS} />
      )}
      {a.clinicOS && <SiteManagement organizationId={a.organizationId} />}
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

export function SecurityForm() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setError('');
        if (f.get('newPassword') !== f.get('confirmPassword')) {
          setError('كلمتا المرور غير متطابقتين.');
          return;
        }
        setBusy(true);
        try {
          const res = await fetch('/api/auth/change-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
            body: JSON.stringify({
              currentPassword: f.get('currentPassword'),
              newPassword: f.get('newPassword'),
            }),
          });
          if (!res.ok) {
            setError(
              res.status === 401
                ? 'كلمة المرور الحالية غير صحيحة أو الجلسة منتهية.'
                : 'تعذّر تغيير كلمة المرور. تحقق من الحقول وحاول مجدداً.',
            );
            return;
          }
          location.href = '/login';
        } catch {
          setError('تعذّر الاتصال. حاول مجدداً.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <p>تغيير كلمة المرور يلغي جميع جلسات الحساب ويعيدك لتسجيل الدخول.</p>
      <ErrorBox message={error} />
      <Field
        label="كلمة المرور الحالية"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        required
        minLength={4}
        maxLength={12}
      />
      <Field
        label="كلمة المرور الجديدة (٤–١٢ حرفاً)"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        required
        minLength={4}
        maxLength={12}
      />
      <Field
        label="تأكيد كلمة المرور الجديدة"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        required
        minLength={4}
        maxLength={12}
      />
      <button className="button primary" disabled={busy}>
        تغيير كلمة المرور وإلغاء الجلسات
      </button>
    </form>
  );
}
