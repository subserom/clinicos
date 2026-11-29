import type { labSpecialties, systems } from '../../../../../packages/contracts/src/platform';
export type LoginSystem = (typeof systems)[number];
export const loginCatalog = {
  ClinicOS: {
    slug: 'clinicos',
    ar: {
      subtitle: 'ادخل إلى مساحة عمل عيادتك',
      headline: 'إدارة العيادة تبدأ من هنا',
      features: ['المراجعون والمواعيد', 'الزيارات والمتابعة', 'حسابات العيادة'],
    },
    en: {
      subtitle: 'Enter your clinic workspace',
      headline: 'Your clinic starts here',
      features: ['Patients and appointments', 'Visits and follow-up', 'Clinic accounts'],
    },
  },
  'ClinicOS+': {
    slug: 'clinicos-plus',
    ar: {
      subtitle: 'ادخل إلى مساحة إدارة مجمعك الطبي',
      headline: 'مجمعك الطبي، مساحة عمل واحدة',
      features: ['الاستقبال المشترك', 'الأطباء والأقسام', 'الفريق والحسابات'],
    },
    en: {
      subtitle: 'Enter your medical complex workspace',
      headline: 'Your complex, one workspace',
      features: ['Shared reception', 'Doctors and departments', 'Team and accounts'],
    },
  },
  PharmaOS: {
    slug: 'pharmaos',
    ar: {
      subtitle: 'ادخل إلى مساحة عمل صيدليتك',
      headline: 'إدارة صيدليتك تبدأ من هنا',
      features: ['المبيعات ونقطة البيع', 'الأدوية والمخزون', 'المشتريات والمورّدون'],
    },
    en: {
      subtitle: 'Enter your pharmacy workspace',
      headline: 'Your pharmacy starts here',
      features: ['Sales and checkout', 'Medicines and stock', 'Purchases and suppliers'],
    },
  },
  LabOS: {
    slug: 'labos',
    ar: {
      subtitle: 'اختار اختصاصك وادخل إلى مساحة المختبر',
      headline: 'طلباتك ونتائجك، بتنظيم أوضح',
      features: ['تسجيل الطلبات', 'مراجعة النتائج واعتمادها', 'التسليم والتحصيل'],
    },
    en: {
      subtitle: 'Choose your specialty and enter your lab workspace',
      headline: 'Clearer requests and results',
      features: ['Register requests', 'Review and approve results', 'Delivery and receipts'],
    },
  },
} satisfies Record<
  LoginSystem,
  {
    slug: string;
    ar: { subtitle: string; headline: string; features: string[] };
    en: { subtitle: string; headline: string; features: string[] };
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
