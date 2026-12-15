import {
  vetClinicTypes,
  vetBookingModes,
  vetThemes,
  type VetClinicSettings,
} from '../../../../packages/contracts/src/vet';
import { vetText, type VetLanguage } from '../../../../packages/localization/src/vet';
import { vetFarmText } from '../../../../packages/localization/src/vet-farms';
import { vetQueueWords } from '../../../../packages/localization/src/vet-appointments';

const fields = [
  ['name', 'clinic', 120],
  ['doctorName', 'doctor', 120],
  ['governorate', 'governorate', 100],
  ['city', 'city', 100],
  ['address', 'address', 300],
  ['phone', 'phone', 40, 'tel'],
  ['whatsapp', 'whatsapp', 40, 'tel'],
] as const;

export const vetApi = async <T,>(path: string, method = 'GET', body?: unknown): Promise<T> => {
  const response = await fetch('/api/' + path, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
    ...(body === undefined
      ? {}
      : {
          headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
          body: JSON.stringify(body),
        }),
  });
  if (!response.ok) throw response.status;
  return response.json();
};

export function vetError(error: unknown, locale: VetLanguage) {
  const t = vetText[locale];
  if (error === 409) return t.conflict;
  if (error === 401 || error === 403) return t.forbidden;
  if (error === 400) return t.invalid;
  return t.failed;
}

export function VetClinicFields({
  locale,
  settings,
}: {
  locale: VetLanguage;
  settings?: VetClinicSettings;
}) {
  const t = vetText[locale];
  return (
    <div className="vet-fields">
      {fields.map(([name, label, max, type]) => (
        <label className="field" key={name}>
          <span>{t[label]}</span>
          <input
            name={name}
            defaultValue={settings?.[name]}
            type={type || 'text'}
            dir={type === 'tel' ? 'ltr' : 'auto'}
            minLength={type === 'tel' ? 3 : 2}
            maxLength={max}
            required
          />
        </label>
      ))}
      <label className="field">
        <span>{t.type}</span>
        <select name="clinicType" defaultValue={settings?.clinicType || 'general'}>
          {vetClinicTypes.map((type) => (
            <option key={type} value={type}>
              {t.types[type]}
            </option>
          ))}
        </select>
      </label>
      {settings && (
        <>
          <label className="field">
            <span>{vetFarmText(locale,'farmSettings')}</span>
            <select name="farmsEnabled" defaultValue={settings.farmsEnabled===true?'enabled':settings.farmsEnabled===false?'disabled':'automatic'}>
              {['automatic','enabled','disabled'].map((mode)=><option value={mode} key={mode}>{vetFarmText(locale,mode)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>{vetQueueWords.bookingMode[locale === 'ar' ? 0 : 1]}</span>
            <select name="bookingMode" defaultValue={settings.bookingMode ?? 'both'}>
              {vetBookingModes.map((mode) => (
                <option value={mode} key={mode}>{vetQueueWords[mode][locale === 'ar' ? 0 : 1]}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t.timezone}</span>
            <input
              name="timezone"
              dir="ltr"
              defaultValue={settings.timezone}
              maxLength={100}
              required
            />
          </label>
          <label className="field">
            <span>{t.locale}</span>
            <select name="locale" defaultValue={settings.locale}>
              <option value="ar" lang="ar">
                العربية
              </option>
              <option value="en" lang="en">
                English
              </option>
            </select>
          </label>
          <label className="field">
            <span>{t.theme}</span>
            <select name="theme" defaultValue={settings.theme}>
              {vetThemes.map((theme) => (
                <option key={theme} value={theme}>
                  {t.appearance[theme]}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </div>
  );
}
