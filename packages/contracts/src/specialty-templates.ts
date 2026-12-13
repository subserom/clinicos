import { medicalFormSchema, type MedicalField } from './medical-forms';
import { expandedSpecialtySpecs } from './specialty-expansion';
import { specialtyGroups } from './specialty-fields';
export { specialtyGroups } from './specialty-fields';
const text = (id: string, label: string) => ({ id, label, type: 'long_text' });
const num = (id: string, label: string, min = 0, max = 1e6) => ({
  id,
  label,
  type: 'number',
  min,
  max,
});
const section = (id: string, label: string) => ({ id, label, type: 'note', text: '' });
const table = (id: string, label: string, columns: any[]) => ({
  id,
  label,
  type: 'repeating_table',
  columns,
  maxRows: 30,
});
const measure = (id: string, label: string, units: string[]) => ({
  id,
  label,
  type: 'measurement',
  units,
  min: 0,
  max: 1e6,
});
const vital = {
  id: 'vitalSigns',
  label: 'العلامات الحيوية',
  type: 'vitals',
  metrics: [
    'systolic',
    'diastolic',
    'pulse',
    'temperature',
    'oxygen',
    'respiration',
    'weight',
    'height',
  ],
};
const history = [
  text('history', 'التاريخ المرضي'),
  vital,
  text('clinicalExamination', 'الفحص السريري'),
  table('medications', 'الأدوية المسجلة', [
    text('name', 'اسم الدواء'),
    text('recordedUse', 'الاستخدام المسجل من الطبيب'),
  ]),
  table('labResults', 'التحاليل المسجلة', [
    text('name', 'اسم التحليل'),
    text('result', 'النتيجة والوحدة'),
    { id: 'day', label: 'تاريخ النتيجة', type: 'date' },
  ]),
];
const common = [
  { ...text('reason', 'سبب الزيارة'), legacyKey: 'reason' },
  { ...text('diagnosis', 'التشخيص المسجل من الطبيب'), legacyKey: 'diagnosis' },
  { ...text('plan', 'الخطة المسجلة من الطبيب'), legacyKey: 'plan' },
];
const surgery = [
  text('surgicalAssessment', 'التقييم الجراحي'),
  text('procedure', 'الإجراء المسجل'),
  { id: 'consentDocumented', label: 'توثيق مناقشة الموافقة', type: 'checkbox' },
  text('consentNotes', 'ملاحظات الموافقة — لا تستبدل وثيقة الموافقة'),
  text('preoperative', 'التقييم والمتابعة قبل العملية'),
  text('postoperative', 'المتابعة بعد العملية'),
];
const specs: {
  code: string;
  label: string;
  group: keyof typeof specialtyGroups;
  fields: any[];
  mental?: boolean;
}[] = [
  {
    code: 'internalMedicine',
    label: 'الباطنية',
    group: 'clinical',
    fields: [...history, text('systemsReview', 'مراجعة الأجهزة')],
  },
  {
    code: 'cardiology',
    label: 'القلب',
    group: 'clinical',
    fields: [
      ...history,
      text('ecg', 'ECG — وصف تخطيط القلب'),
      { id: 'ecgFile', label: 'مرفق ECG', type: 'attachment' },
      text('echo', 'ECHO — وصف الإيكو'),
      num('efPercent', 'EF — الكسر القذفي (%)', 0, 100),
      text('cardiacSymptoms', 'الأعراض القلبية'),
    ],
  },
  {
    code: 'diabetesEndocrinology',
    label: 'السكري والغدد',
    group: 'clinical',
    fields: [
      ...history,
      measure('hba1c', 'HbA1c', ['%', 'mmol/mol']),
      table('insulin', 'الإنسولين المسجل من الطبيب', [
        text('name', 'النوع أو الاسم'),
        text('recordedRegimen', 'النظام المسجل — بدون اقتراح جرعات'),
      ]),
      text('glucoseLog', 'سجل قياسات السكر والوحدات'),
      text('endocrineHistory', 'التاريخ الغدي'),
    ],
  },
  {
    code: 'nephrology',
    label: 'الكلى',
    group: 'clinical',
    fields: [
      ...history,
      text('renalHistory', 'التاريخ الكلوي'),
      measure('creatinine', 'الكرياتينين', ['mg/dL', 'µmol/L']),
      text('urineFindings', 'فحوص البول'),
      text('dialysis', 'الغسل الكلوي المسجل'),
    ],
  },
  {
    code: 'gastroenterology',
    label: 'الجهاز الهضمي',
    group: 'clinical',
    fields: [
      ...history,
      text('digestiveSymptoms', 'الأعراض الهضمية'),
      text('abdominalExamination', 'فحص البطن'),
      text('endoscopy', 'نتائج التنظير المسجلة'),
    ],
  },
  ...[
    ['generalSurgery', 'الجراحة العامة'],
    ['orthopedics', 'العظام'],
    ['neurosurgery', 'جراحة الأعصاب'],
    ['urology', 'المسالك'],
  ].map(([code, label]) => ({
    code,
    label,
    group: 'surgical' as const,
    fields: [
      ...history,
      ...surgery,
      text('specialtyFindings', 'الفحص التخصصي والإصابات أو الموضع'),
    ],
  })),
  {
    code: 'obstetricsGynecology',
    label: 'النسائية والتوليد',
    group: 'obstetrics',
    fields: [
      text('gynecologicHistory', 'التاريخ النسائي'),
      text('obstetricHistory', 'التاريخ التوليدي'),
      {
        id: 'pregnancyDates',
        label: 'LMP وعمر الحمل وموعد الولادة المتوقع',
        type: 'pregnancy_dates',
      },
      table('previousPregnancies', 'الحمل السابق', [
        { id: 'year', label: 'السنة', type: 'number', min: 1900, max: 2200 },
        text('outcome', 'النتيجة المسجلة'),
        text('complications', 'المضاعفات المسجلة'),
      ]),
      text('ultrasound', 'نتائج السونار'),
      table('antenatalFollowup', 'متابعة الحمل', [
        { id: 'day', label: 'التاريخ', type: 'date' },
        text('findings', 'الملاحظات'),
        text('plan', 'المتابعة المسجلة'),
      ]),
      vital,
    ],
  },
  {
    code: 'pediatrics',
    label: 'طب الأطفال',
    group: 'pediatrics',
    fields: [
      { id: 'growth', label: 'الوزن والطول ومحيط الرأس ومنحنيات المتابعة', type: 'growth_chart' },
      text('feeding', 'التغذية'),
      table('vaccinations', 'اللقاحات المسجلة', [
        text('vaccine', 'اللقاح'),
        { id: 'day', label: 'التاريخ', type: 'date' },
        text('note', 'ملاحظة'),
      ]),
      text('development', 'التطور المسجل'),
      text('pediatricHistory', 'التاريخ المرضي للأطفال'),
    ],
  },
  {
    code: 'ophthalmology',
    label: 'العيون',
    group: 'eye_ent',
    fields: [
      text('ocularHistory', 'التاريخ العيني'),
      table('eyeMeasurements', 'قياسات وفحوص العين', [
        {
          id: 'side',
          label: 'العين',
          type: 'select',
          options: [
            { value: 'right', label: 'اليمنى' },
            { value: 'left', label: 'اليسرى' },
          ],
        },
        text('visualAcuity', 'حدة البصر والوحدة'),
        num('iopMmhg', 'ضغط العين mmHg', 0, 100),
        text('refraction', 'الانكسار'),
      ]),
      text('slitLamp', 'فحص المصباح الشقي'),
      text('fundus', 'قاع العين'),
    ],
  },
  {
    code: 'ent',
    label: 'الأنف والأذن والحنجرة',
    group: 'eye_ent',
    fields: [
      text('entHistory', 'التاريخ المرضي'),
      text('otoscopy', 'فحص الأذن والمنظار'),
      text('nasalExamination', 'فحص الأنف'),
      text('throatExamination', 'فحص الحلق والحنجرة'),
      table('hearing', 'السمع', [
        text('side', 'الجهة'),
        measure('threshold', 'العتبة', ['dB']),
        text('method', 'طريقة القياس'),
      ]),
      text('vestibular', 'الفحص الدهليزي'),
    ],
  },
  {
    code: 'dermatologyCosmetics',
    label: 'الجلدية والتجميل',
    group: 'dermatology',
    fields: [
      text('lesionDescription', 'وصف الآفة'),
      text('lesionLocation', 'الموقع ووصفه'),
      { id: 'bodyMap', label: 'خريطة الجسم', type: 'body_map' },
      { id: 'beforeAfter', label: 'صور قبل وبعد', type: 'image_pair' },
      text('procedures', 'الإجراءات المسجلة'),
      table('sessions', 'الجلسات', [
        { id: 'day', label: 'التاريخ', type: 'date' },
        text('procedure', 'الإجراء'),
        text('followup', 'المتابعة'),
      ]),
      text('skinFollowup', 'المتابعة الجلدية'),
    ],
  },
  {
    code: 'dentistry',
    label: 'الأسنان',
    group: 'dentistry',
    fields: [
      { id: 'teeth', label: 'مخطط الأسنان وحالة كل سن', type: 'dental_chart' },
      text('dentalTreatmentPlan', 'خطة العلاج المسجلة'),
      table('dentalSessions', 'الإجراءات والجلسات والتكاليف', [
        { id: 'day', label: 'التاريخ', type: 'date' },
        text('procedure', 'الإجراء'),
        num('costIqd', 'الكلفة بالدينار العراقي'),
        text('note', 'ملاحظة'),
      ]),
    ],
  },
  {
    code: 'radiologyUltrasound',
    label: 'الأشعة والسونار',
    group: 'imaging',
    fields: [
      text('examType', 'نوع الفحص والموضع والجهة'),
      text('technique', 'التقنية'),
      text('findings', 'النتائج'),
      table('measurements', 'القياسات', [
        text('name', 'القياس'),
        measure('value', 'القيمة', ['mm', 'cm', 'mL']),
        text('site', 'الموضع'),
      ]),
      text('impression', 'الانطباع النهائي للطبيب'),
      text('recommendations', 'توصيات المتابعة المسجلة'),
      text('studyUid', 'مرجع الدراسة الخارجي — Extension Point غير متصل بـ PACS'),
    ],
  },
  {
    code: 'psychiatry',
    label: 'الطب النفسي',
    group: 'psychiatry',
    mental: true,
    fields: [
      text('psychiatricHistory', 'التاريخ النفسي'),
      text('mseAppearance', 'Mental Status Examination — المظهر والسلوك'),
      text('mseSpeech', 'الكلام والمزاج والوجدان'),
      text('mseThought', 'سير ومحتوى التفكير والإدراك'),
      text('mseCognition', 'الاستبصار والحكم والإدراك المعرفي'),
      text('riskAssessment', 'تقييم المخاطر المدون من الطبيب'),
      table('symptomScales', 'مقاييس الأعراض المسجلة — لا تفسير تلقائي', [
        text('name', 'اسم المقياس وإصداره'),
        num('score', 'الدرجة المدخلة', 0, 10000),
        text('range', 'نطاق المقياس ومصدره'),
        text('interpretation', 'تفسير الاختصاصي'),
      ]),
      table('psychSessions', 'الجلسات', [
        { id: 'day', label: 'التاريخ', type: 'date' },
        text('note', 'ملاحظات الجلسة الخاصة'),
      ]),
      text('mentalFollowup', 'خطة المتابعة الخاصة'),
    ],
  },
  {
    code: 'otherSpecialties',
    label: 'الاختصاصات الأخرى',
    group: 'other',
    fields: [
      ...history,
      text('specialtyNotes', 'ملاحظات الاختصاص المرنة'),
      table('customObservations', 'ملاحظات إضافية', [
        text('title', 'العنوان'),
        text('value', 'القيمة المسجلة'),
      ]),
    ],
  },
];
// Keep the first 18 positions stable. Grouping is handled by the catalog UI.
specs.push(...expandedSpecialtySpecs.map((s) => ({ ...s, fields: [vital, ...s.fields] })));
export const specialtyTemplates = specs.map((s, i) => ({
  code: s.code,
  name: s.label,
  group: s.group,
  templateId: `00000000-0000-4000-8000-${String(201 + i).padStart(12, '0')}`,
  versionId: `00000000-0000-4000-8000-${String(1201 + i).padStart(12, '0')}`,
  sensitivity: s.mental ? 'mental_health' : 'standard',
  definition: medicalFormSchema.parse({
    schemaVersion: 1,
    title: s.label,
    ...(s.mental ? { confidentiality: 'mental_health' } : {}),
    fields: [
      section('visitSection', 'بيانات الزيارة المسجلة'),
      ...common.map((f) => (s.mental ? { ...f, legacyKey: undefined } : f)),
      section('specialtySection', s.label),
      ...s.fields,
    ],
  }),
}));
const visualPreviewValues: Record<string, Record<string, unknown>> = {
  dentistry: {
    reason: 'بيانات صناعية للمعاينة',
    teeth: [
      {
        tooth: '16',
        status: 'caries',
        note: 'مثال صناعي',
        procedure: 'إجراء مدون تجريبياً',
        costIqd: 25000,
      },
    ],
  },
  dermatologyCosmetics: {
    reason: 'معاينة صناعية',
    bodyMap: [
      {
        id: '00000000-0000-4000-8000-000000000999',
        region: 'right_arm',
        view: 'front',
        note: 'موضع صناعي',
      },
    ],
  },
  pediatrics: {
    reason: 'قياسات صناعية',
    growth: [
      { day: '2026-09-01', ageMonths: 12, weightKg: 9, heightCm: 74, headCm: 45 },
      { day: '2026-10-01', ageMonths: 13, weightKg: 9.4, heightCm: 76, headCm: 45.5 },
      { day: '2026-11-01', ageMonths: 14, weightKg: 9.8, heightCm: 78, headCm: 46 },
    ],
  },
  obstetricsGynecology: {
    reason: 'معاينة صناعية',
    pregnancyDates: { lmp: '2026-06-01', asOf: '2026-11-01' },
  },
};

function syntheticField(f: MedicalField): unknown {
  switch (f.type) {
    case 'short_text':
    case 'long_text':
      return 'مثال صناعي فقط — ' + f.label;
    case 'number':
      return f.min === 1900 ? 2026 : Math.max(f.min ?? 0, Math.min(f.max ?? 100, 1));
    case 'date':
      return '2026-11-01';
    case 'time':
      return '10:00';
    case 'checkbox':
      return false;
    case 'select':
    case 'radio':
      return f.options[0].value;
    case 'multi_select':
      return [f.options[0].value];
    case 'measurement':
      return { value: 1, unit: f.units[0] };
    case 'vitals':
      return Object.fromEntries(
        f.metrics.map((k) => [
          k,
          {
            systolic: 120,
            diastolic: 80,
            pulse: 70,
            temperature: 37,
            oxygen: 98,
            respiration: 16,
            weight: 70,
            height: 170,
          }[k],
        ]),
      );
    case 'repeating_table':
      return [Object.fromEntries(f.columns.map((c) => [c.id, syntheticField(c)]))];
    case 'image_pair':
      return { beforeId: null, afterId: null, note: 'صور صناعية فقط' };
    default:
      return null;
  }
}
export const specialtyPreviewValues: Record<string, Record<string, unknown>> = Object.fromEntries(
  specialtyTemplates.map((t) => [
    t.code,
    {
      ...Object.fromEntries(
        t.definition.fields.filter((f) => f.type !== 'note').map((f) => [f.id, syntheticField(f)]),
      ),
      ...(visualPreviewValues[t.code] || {}),
    },
  ]),
);
