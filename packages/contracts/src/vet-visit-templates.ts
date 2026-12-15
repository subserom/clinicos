import { z } from 'zod';
import { medicalFormSchema, type MedicalFormDefinition } from './medical-forms';
import { species } from './vet-animals';

export const vetMaxCustomFields = 8;

export const vetVisitAddons = [
  'dermatology',
  'dentistry',
  'surgery',
  'reproduction',
  'prevention',
  'emergency',
] as const;

const customFieldSchema = z.strictObject({
  id: z.string().regex(/^vetCustom_[a-f0-9]{32}$/),
  ar: z.string().trim().min(1).max(100),
  en: z.string().trim().min(1).max(100),
});
export const vetTemplateSettingsSchema = z.strictObject({
  version: z.number().int().min(0).max(2147483646),
  defaultAddons: z
    .array(z.enum(vetVisitAddons))
    .max(vetVisitAddons.length)
    .refine((items) => new Set(items).size === items.length),
  customFields: z
    .array(customFieldSchema)
    .max(vetMaxCustomFields)
    .refine((items) => new Set(items.map(({ id }) => id)).size === items.length),
});
export type VetTemplateSettings = z.infer<typeof vetTemplateSettingsSchema>;
export const defaultVetTemplateSettings: VetTemplateSettings = {
  version: 0,
  defaultAddons: [],
  customFields: [],
};

type Language = 'ar' | 'en';
type Species = (typeof species)[number];
type Addon = (typeof vetVisitAddons)[number];
type Label = readonly [ar: string, en: string];
type Prompt = readonly [id: string, ar: string, en: string];
type Group = { title: Label; prompts: readonly Prompt[] };

const history: Group = {
  title: ['التاريخ المرضي', 'Clinical history'],
  prompts: [
    ['onset', 'بداية الأعراض ومدتها وتطورها', 'Onset, duration and progression'],
    ['intake', 'الشهية وشرب الماء', 'Appetite and water intake'],
    ['elimination', 'التبول والتبرز', 'Urination and defecation'],
    ['activity', 'النشاط والسلوك', 'Activity and behavior'],
    ['skinHistory', 'الجلد والشعر', 'Skin and coat history'],
    ['dietEnvironment', 'الغذاء والبيئة والمخالطة', 'Diet, housing and contact with other animals'],
    ['exposure', 'التعرض للسموم والإصابات', 'Toxin exposure and trauma'],
    [
      'pastProcedures',
      'العمليات والأدوية واللقاحات السابقة',
      'Prior procedures, medication and vaccination',
    ],
  ],
};
const exams: Group = {
  title: ['الفحص السريري', 'Physical examination'],
  prompts: [
    ['generalAppearance', 'الحالة العامة', 'General appearance'],
    ['skinExam', 'الجلد والشعر', 'Skin and coat examination'],
    ['headExam', 'العين والأذن والفم والأسنان', 'Eyes, ears, mouth and teeth'],
    ['heartLungs', 'القلب والجهاز التنفسي', 'Heart and respiratory examination'],
    ['abdomen', 'البطن والجهاز الهضمي', 'Abdominal and gastrointestinal examination'],
    ['urinaryReproductive', 'الجهاز البولي والتناسلي', 'Urinary and reproductive examination'],
    ['neuromuscular', 'الفحص العصبي والحركي', 'Neurological and musculoskeletal examination'],
    ['lymphNodes', 'العقد اللمفاوية', 'Lymph nodes'],
  ],
};
const ruminants: Group = {
  title: ['فحص المجترات', 'Ruminant assessment'],
  prompts: [
    ['herd', 'المزرعة والقطيع والتعريف', 'Farm, herd and identification'],
    ['production', 'الإنتاج والحليب وتغيّره', 'Production and changes in milk yield'],
    [
      'rumen',
      'الشهية والاجترار والكرش والانتفاخ والبراز',
      'Appetite, rumination, rumen, bloat and manure',
    ],
    ['udder', 'الضرع وفحص الحليب', 'Udder and milk examination'],
    ['fertility', 'الخصوبة والولادات السابقة', 'Fertility and calving or lambing history'],
    [
      'herdExposure',
      'العلف والسياق الوبائي والحالات الأخرى',
      'Feed, epidemiological context and other cases',
    ],
    ['withdrawal', 'فترات السحب الموثقة', 'Documented withdrawal periods'],
  ],
};
const equids: Group = {
  title: ['فحص الخيليات', 'Equid assessment'],
  prompts: [
    [
      'performance',
      'الغرض والتمرين والسباقات والأداء',
      'Use, exercise, competition and performance',
    ],
    ['feedColic', 'العلف وتاريخ المغص', 'Feed and colic history'],
    [
      'lameness',
      'العرج والأطراف والحوافر والأوتار والمفاصل',
      'Lameness, limbs, hooves, tendons and joints',
    ],
    [
      'equidHistory',
      'الأسنان والإصابات واللقاحات والطفيليات',
      'Dentition, injuries, vaccination and parasites',
    ],
  ],
};
const habitat: Prompt = ['habitat', 'الموطن والغذاء والماء', 'Habitat, diet and water'];
const groups: Record<Species, Group> = {
  dog: {
    title: ['فحص الكلاب', 'Canine assessment'],
    prompts: [
      ['canineCare', 'التربية والغذاء والنشاط', 'Housing, diet and exercise'],
      [
        'canineContact',
        'السلوك والمخالطة والعض والإصابات',
        'Behavior, contact, bites and injuries',
      ],
      [
        'caninePrevention',
        'التعقيم والتناسل والطفيليات واللقاحات',
        'Neuter status, reproduction, parasites and vaccines',
      ],
      [
        'canineSystems',
        'الجلد والأسنان والمشية والمفاصل والهضم والتنفس والأعصاب',
        'Skin, teeth, gait, joints, digestion, breathing and neurology',
      ],
    ],
  },
  cat: {
    title: ['فحص القطط', 'Feline assessment'],
    prompts: [
      [
        'felineHousing',
        'مكان التربية والمخالطة والفراء والسلوك',
        'Housing, contact, coat and behavior',
      ],
      ['litterBox', 'صندوق الفضلات والتبول والقيء', 'Litter box, urination and vomiting'],
      ['retroviruses', 'نتائج FIV وFeLV الموثقة', 'Documented FIV and FeLV results'],
      [
        'felinePrevention',
        'التعقيم والتناسل واللقاحات والطفيليات',
        'Neuter status, reproduction, vaccines and parasites',
      ],
    ],
  },
  bird: {
    title: ['فحص الطيور', 'Avian assessment'],
    prompts: [
      ['aviary', 'القفص والبيئة والغذاء والمخالطة', 'Cage, environment, diet and contact'],
      [
        'feathers',
        'الريش والنتف والمنقار والأرجل والمخالب',
        'Feathers, plucking, beak, legs and claws',
      ],
      ['crop', 'الحوصلة والفضلات', 'Crop and droppings'],
      ['flight', 'الطيران والتنفس والبيض والتزاوج', 'Flight, respiration, eggs and pairing'],
    ],
  },
  cattle: ruminants,
  sheep: ruminants,
  goat: ruminants,
  buffalo: ruminants,
  camel: {
    title: ['فحص الإبل', 'Camel assessment'],
    prompts: [
      ...ruminants.prompts,
      ['camelUse', 'الرعي والتنقل والغرض', 'Grazing, movement and use'],
    ],
  },
  horse: equids,
  donkey: equids,
  poultry: {
    title: ['فحص الدواجن', 'Poultry assessment'],
    prompts: [
      ['flock', 'الغرض والعمر وعدد القطيع', 'Flock use, age and headcount'],
      [
        'morbidity',
        'المصابون والنافقون وتوزيع الحالات',
        'Affected and dead birds and case distribution',
      ],
      [
        'poultryHousing',
        'العلف والماء والبيض والتهوية والحرارة',
        'Feed, water, eggs, ventilation and temperature',
      ],
      [
        'poultryHistory',
        'اللقاحات والتنفس والهضم والسياق الوبائي',
        'Vaccination, respiratory and digestive signs, epidemiology',
      ],
    ],
  },
  rabbit: {
    title: ['فحص الأرانب', 'Rabbit assessment'],
    prompts: [
      habitat,
      [
        'rabbitExam',
        'الأسنان والفضلات والنشاط والسلوك والتناسل',
        'Teeth, droppings, activity, behavior and reproduction',
      ],
    ],
  },
  rodent: {
    title: ['فحص القوارض', 'Rodent assessment'],
    prompts: [
      habitat,
      [
        'rodentExam',
        'الأسنان والأسطح والمشاركة والنشاط والسلوك والتناسل',
        'Teeth, bedding, group housing, activity, behavior and reproduction',
      ],
    ],
  },
  reptile: {
    title: ['فحص الزواحف', 'Reptile assessment'],
    prompts: [
      habitat,
      [
        'reptileExam',
        'الحرارة والرطوبة والإضاءة وتبديل الجلد والتناسل',
        'Temperature, humidity, lighting, shedding and reproduction',
      ],
    ],
  },
  fish: {
    title: ['فحص الأسماك', 'Fish assessment'],
    prompts: [
      habitat,
      [
        'fishExam',
        'حرارة الماء وجودته والتهوية والسباحة والنشاط والنفوق',
        'Water temperature, water quality, aeration, swimming, activity and mortality',
      ],
    ],
  },
  exotic: {
    title: ['فحص الحيوانات الغريبة', 'Exotic animal assessment'],
    prompts: [
      habitat,
      [
        'exoticExam',
        'الحرارة والرطوبة والإضاءة والنشاط والسلوك والتناسل',
        'Temperature, humidity, lighting, activity, behavior and reproduction',
      ],
    ],
  },
  other: {
    title: ['فحص أنواع أخرى', 'Other species assessment'],
    prompts: [habitat, ['otherExam', 'ملاحظات خاصة بالنوع', 'Species-specific observations']],
  },
};

const additions: Record<Addon, Group> = {
  dermatology: {
    title: ['الجلدية', 'Dermatology'],
    prompts: [
      ['lesion', 'وصف الآفة وموقعها وانتشارها', 'Lesion appearance, location and distribution'],
      ['itch', 'الحكة والشعر والطفيليات', 'Itching, coat and parasites'],
    ],
  },
  dentistry: {
    title: ['الأسنان', 'Dentistry'],
    prompts: [
      [
        'dentalFindings',
        'الفحص وتوثيق أرقام الأسنان',
        'Examination and recorded tooth identifiers',
      ],
      ['dentalProcedure', 'الإجراءات والمتابعة', 'Dental procedures and follow-up'],
    ],
  },
  surgery: {
    title: ['الجراحة', 'Surgery'],
    prompts: [['surgeryReview', 'التقييم الجراحي والإحالة', 'Surgical assessment and referral']],
  },
  reproduction: {
    title: ['التناسل والحمل', 'Reproduction and pregnancy'],
    prompts: [
      ['mating', 'الشبق والتزاوج وتاريخه وطريقته', 'Estrus, breeding date and method'],
      [
        'pregnancy',
        'فحص الحمل والأجنة والعمر التقديري والسونار',
        'Pregnancy findings, fetuses, estimated age and ultrasound',
      ],
      [
        'expectedBirth',
        'توقع الولادة ومصدر التقدير ومداه',
        'Expected birth, source and uncertainty range',
      ],
    ],
  },
  prevention: {
    title: ['الوقاية', 'Preventive care'],
    prompts: [
      [
        'preventionReview',
        'مراجعة مخاطر التعرض وخطة الوقاية',
        'Exposure risk and preventive care review',
      ],
    ],
  },
  emergency: {
    title: ['الطوارئ', 'Emergency'],
    prompts: [
      ['triage', 'سبب الطوارئ وتقييم الحالة', 'Emergency reason and triage assessment'],
      [
        'response',
        'الإجراءات والاستجابة وقرار الإقامة أو الإحالة',
        'Interventions, response and admission or referral decision',
      ],
    ],
  },
};

export const vetAddonLabels = Object.fromEntries(
  vetVisitAddons.map((key) => [key, additions[key].title]),
) as Record<Addon, Label>;

export function composeVetVisitTemplate({
  species: kind,
  language,
  settings,
  addons = [],
}: {
  species: Species;
  language: Language;
  settings: VetTemplateSettings;
  addons?: readonly Addon[];
}) {
  const index = language === 'ar' ? 0 : 1;
  const label = (ar: string, en: string) => (language === 'ar' ? ar : en);
  const fields = (prompts: readonly Prompt[]) =>
    prompts.map(([id, ar, en]) => ({
      id: 'vet_' + id,
      label: label(ar, en),
      type: 'long_text' as const,
    }));
  const section = (id: string, group: Group) => [
    { id: 'vetSection_' + id, label: group.title[index], type: 'note', collapsible: true },
    ...fields(group.prompts),
  ];
  const observations = (
    [
      ['vomiting', 'القيء', 'Vomiting'],
      ['diarrhea', 'الإسهال', 'Diarrhea'],
      ['breathingSigns', 'أعراض التنفس', 'Respiratory signs'],
    ] satisfies Prompt[]
  ).map(([id, ar, en]) => ({
    id: 'vet_' + id,
    label: label(ar, en),
    type: 'select',
    options: [
      { value: 'unknown', label: label('غير معلوم', 'Unknown') },
      { value: 'absent', label: label('منفي', 'Absent') },
      { value: 'present', label: label('موجود', 'Present') },
    ],
  }));
  const measure = (id: string, ar: string, en: string, units: string[], min = 0, max?: number) => ({
    id: 'vet_' + id,
    label: label(ar, en),
    type: 'measurement' as const,
    units,
    min,
    max,
  });
  const vitals = [
    measure('weight', 'الوزن', 'Weight', kind === 'bird' ? ['g', 'kg'] : ['kg', 'g'], 0.000001),
    measure('temperature', 'الحرارة', 'Temperature', ['°C']),
    measure('pulse', 'النبض', 'Pulse', ['bpm']),
    measure('respiration', 'التنفس', 'Respiratory rate', ['/min']),
    measure('oxygen', 'تشبع الأكسجين', 'Oxygen saturation', ['%'], 0, 100),
    measure('systolic', 'الضغط الانقباضي', 'Systolic pressure', ['mmHg']),
    measure('diastolic', 'الضغط الانبساطي', 'Diastolic pressure', ['mmHg']),
    measure('capillaryRefill', 'زمن امتلاء الشعيرات', 'Capillary refill time', ['s']),
    ...fields([
      ['hydration', 'الترطيب والأغشية المخاطية', 'Hydration and mucous membranes'],
      ['condition', 'حالة الجسم واسم المقياس', 'Body condition and scale used'],
      ['pain', 'الألم واسم المقياس', 'Pain and scale used'],
    ]),
  ];
  const emergencyExtras = [
    { id: 'vet_arrivalTime', label: label('وقت الوصول', 'Arrival time'), type: 'time' },
    {
      id: 'vet_repeatVitals',
      label: label('القياسات المتكررة', 'Repeat observations'),
      type: 'repeating_table',
      columns: [
        { id: 'time', label: label('الوقت', 'Time'), type: 'time' },
        {
          id: 'reading',
          label: label('القياس والقيمة والوحدة', 'Observation, value and unit'),
          type: 'short_text',
        },
      ],
    },
  ];
  const selected = vetVisitAddons.filter(
    (id) => addons.includes(id) || settings.defaultAddons.includes(id),
  );
  const definition: MedicalFormDefinition = medicalFormSchema.parse({
    schemaVersion: 1,
    title: label('نموذج الزيارة البيطرية', 'Veterinary visit form'),
    fields: [
      ...fields([['complaint', 'الشكوى الرئيسة', 'Presenting complaint']]),
      ...section('history', history),
      ...observations,
      ...section('exam', exams),
      ...vitals,
      {
        id: 'vetSection_plan',
        label: label('التشخيص والعلاج', 'Diagnosis and treatment'),
        type: 'note',
        collapsible: true,
      },
      ...fields([
        ['workingDiagnosis', 'التشخيص المبدئي', 'Working diagnosis'],
        ['differential', 'التشخيص التفريقي', 'Differential diagnoses'],
        ['diagnosis', 'التشخيص النهائي', 'Final diagnosis'],
        ['treatment', 'خطة العلاج والإجراءات', 'Treatment plan and procedures'],
        ['instructions', 'تعليمات المالك', 'Owner instructions'],
        ['followUpReason', 'سبب المتابعة والإحالة', 'Follow-up reason and referral'],
      ]),
      { id: 'vet_followUpDate', label: label('تاريخ المتابعة', 'Follow-up date'), type: 'date' },
      ...section('species', groups[kind]),
      ...selected.flatMap((id) => [
        ...section(id, additions[id]),
        ...(id === 'emergency' ? emergencyExtras : []),
        ...(id === 'dermatology' || id === 'dentistry'
          ? [
              {
                id: 'vet_' + id + 'Photos',
                label: label('صور المقارنة', 'Comparison photos'),
                type: 'image_pair',
              },
            ]
          : []),
      ]),
      ...(settings.customFields.length
        ? [
            {
              id: 'vetSection_custom',
              label: label('حقول العيادة', 'Clinic fields'),
              type: 'note',
              collapsible: true,
            },
          ]
        : []),
      ...settings.customFields.map((field) => ({
        id: field.id,
        label: field[language],
        type: 'long_text',
      })),
    ],
  });
  return {
    catalogVersion: 1 as const,
    settingsVersion: settings.version,
    species: kind,
    addons: selected,
    definition,
  };
}
