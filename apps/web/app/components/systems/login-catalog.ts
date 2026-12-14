import type { labSpecialties, systems } from '../../../../../packages/contracts/src/platform';
export type LoginSystem = (typeof systems)[number];
export const loginCatalog = {
  ClinicOS: {
    slug: 'clinicos',
    ar: {
      headline: 'إدارة العيادة تبدأ من هنا',
      features: ['المراجعون والمواعيد', 'الزيارات والمتابعة', 'حسابات العيادة'],
    },
    en: {
      headline: 'Your clinic starts here',
      features: ['Patients and appointments', 'Visits and follow-up', 'Clinic accounts'],
    },
  },
  'ClinicOS+': {
    slug: 'clinicos-plus',
    ar: {
      headline: 'مجمعك الطبي، مساحة عمل واحدة',
      features: ['الاستقبال المشترك', 'الأطباء والأقسام', 'الفريق والحسابات'],
    },
    en: {
      headline: 'Your complex, one workspace',
      features: ['Shared reception', 'Doctors and departments', 'Team and accounts'],
    },
  },
  PharmaOS: {
    slug: 'pharmaos',
    ar: {
      headline: 'إدارة صيدليتك تبدأ من هنا',
      features: ['المبيعات ونقطة البيع', 'الأدوية والمخزون', 'المشتريات والمورّدون'],
    },
    en: {
      headline: 'Your pharmacy starts here',
      features: ['Sales and checkout', 'Medicines and stock', 'Purchases and suppliers'],
    },
  },
  LabOS: {
    slug: 'labos',
    ar: {
      headline: 'طلباتك ونتائجك، بتنظيم أوضح',
      features: ['تسجيل الطلبات', 'مراجعة النتائج واعتمادها', 'التسليم والتحصيل'],
    },
    en: {
      headline: 'Clearer requests and results',
      features: ['Register requests', 'Review and approve results', 'Delivery and receipts'],
    },
  },
  VetOS: {
    slug: 'vetos',
    ar: {
      headline: 'إدارة العيادات البيطرية',
      features: [],
    },
    en: {
      headline: 'Veterinary clinic management',
      features: [],
    },
  },
} satisfies Record<
  LoginSystem,
  {
    slug: string;
    ar: { headline: string; features: string[] };
    en: { headline: string; features: string[] };
  }
>;
export function loginPath(system: LoginSystem) {
  return '/login/' + loginCatalog[system].slug;
}

export function selectedLoginPath(
  system: LoginSystem,
  specialty?: (typeof labSpecialties)[number],
  canonical = false,
) {
  const path = canonical ? loginPath(system) : '/login?system=' + encodeURIComponent(system);
  return system === 'LabOS' && specialty
    ? path + (canonical ? '?' : '&') + 'specialty=' + encodeURIComponent(specialty)
    : path;
}
