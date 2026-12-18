import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  composeVetVisitTemplate,
  vetAddonLabels,
  vetMaxCustomFields,
  vetVisitAddons,
  type VetTemplateSettings,
} from '../../../../packages/contracts/src/vet-visit-templates';
import { species } from '../../../../packages/contracts/src/vet-animals';
import { animalText } from '../../../../packages/localization/src/vet-animals';
import { vetTemplateText } from '../../../../packages/localization/src/vet-visit-templates';
import type { VetLanguage } from '../../../../packages/localization/src/vet';
import { MedicalFormRenderer } from '../clinic/forms/renderer';
import { vetApi, vetError } from './clinic-fields';

export default function VetTemplateSettingsPanel({
  endpoint,
  language,
}: {
  endpoint: string;
  language: VetLanguage;
}) {
  const t = vetTemplateText[language];
  const [config, setConfig] = useState<VetTemplateSettings>();
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [reload, setReload] = useState(0);
  const [previewSpecies, setPreviewSpecies] = useState<(typeof species)[number]>('cat');
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    let active = true;
    vetApi<VetTemplateSettings>(endpoint)
      .then((settings) => {
        if (active) setConfig(settings);
      })
      .catch((failure) => {
        if (active) setError(failure);
      });
    return () => {
      active = false;
    };
  }, [endpoint, reload]);

  function update(next: VetTemplateSettings) {
    setSaved(false);
    setConfig(next);
  }

  function reloadSettings() {
    setError(null);
    setConfig(undefined);
    setReload((attempt) => attempt + 1);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!config || saving) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      setConfig(await vetApi<VetTemplateSettings>(endpoint, 'PATCH', config));
      setSaved(true);
    } catch (failure) {
      setError(failure);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="ui-card">
      <h2>{t.heading}</h2>
      {!!error && (
        <p className="notice" role="alert">
          {vetError(error, language)}
        </p>
      )}
      {!!error && (!config || error === 409) && (
        <button className="ui-button secondary" type="button" onClick={reloadSettings}>
          {t.reload}
        </button>
      )}
      {!config && !error && <p>{t.loading}</p>}
      {config && (
        <>
          <form className="ui-form" onSubmit={save}>
            <fieldset className="ui-form" disabled={saving}>
              <legend>{t.defaultAddons}</legend>
              <div className="vet-fields">
                {vetVisitAddons.map((id) => (
                  <label className="vet-template-checkbox" key={id}>
                    <input
                      type="checkbox"
                      checked={config.defaultAddons.includes(id)}
                      onChange={(event) =>
                        update({
                          ...config,
                          defaultAddons: event.target.checked
                            ? [...config.defaultAddons, id]
                            : config.defaultAddons.filter((addon) => addon !== id),
                        })
                      }
                    />
                    {vetAddonLabels[id][language === 'ar' ? 0 : 1]}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="ui-form" disabled={saving}>
              <legend>{t.clinicFields}</legend>
              {config.customFields.map((field) => (
                <div className="vet-template-field" key={field.id}>
                  {(['ar', 'en'] as const).map((locale) => (
                    <label className="field" key={locale}>
                      <span>{locale === 'ar' ? t.fieldAr : t.fieldEn}</span>
                      <input
                        lang={locale}
                        dir={locale === 'ar' ? 'rtl' : 'ltr'}
                        required
                        maxLength={100}
                        value={field[locale]}
                        onChange={(event) =>
                          update({
                            ...config,
                            customFields: config.customFields.map((item) =>
                              item.id === field.id
                                ? { ...item, [locale]: event.target.value }
                                : item,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t.removeField}
                    onClick={() =>
                      update({
                        ...config,
                        customFields: config.customFields.filter((item) => item.id !== field.id),
                      })
                    }
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </div>
              ))}
              <div className="actions">
                <button
                  type="button"
                  className="ui-button secondary"
                  disabled={config.customFields.length >= vetMaxCustomFields}
                  onClick={() =>
                    update({
                      ...config,
                      customFields: [
                        ...config.customFields,
                        {
                          id: 'vetCustom_' + crypto.randomUUID().replaceAll('-', ''),
                          ar: '',
                          en: '',
                        },
                      ],
                    })
                  }
                >
                  <Plus size={18} aria-hidden="true" /> {t.addField}
                </button>
              </div>
            </fieldset>
            <div className="actions">
              <button className="ui-button primary" disabled={saving || error === 409}>
                {t.save}
              </button>
            </div>
            {saved && (
              <p className="notice" role="status">
                {t.saved}
              </p>
            )}
          </form>
          <details
            className="vet-template-preview"
            onToggle={(event) => setPreviewOpen(event.currentTarget.open)}
          >
            <summary>{t.preview}</summary>
            {previewOpen && (
              <div className="ui-form">
                <label className="field">
                  <span>{t.species}</span>
                  <select
                    value={previewSpecies}
                    onChange={(event) => {
                      const selected = species.find((value) => value === event.target.value);
                      if (selected) setPreviewSpecies(selected);
                    }}
                  >
                    {species.map((id) => (
                      <option key={id} value={id}>
                        {animalText(language, id)}
                      </option>
                    ))}
                  </select>
                </label>
                <MedicalFormRenderer
                  key={previewSpecies}
                  definition={
                    composeVetVisitTemplate({
                      species: previewSpecies,
                      language,
                      settings: {
                        ...config,
                        customFields: config.customFields.filter((field) => field[language].trim()),
                      },
                    }).definition
                  }
                  disabled
                  language={language}
                  values={{}}
                  onChange={() => {}}
                />
              </div>
            )}
          </details>
        </>
      )}
    </section>
  );
}
