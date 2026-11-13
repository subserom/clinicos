# تسليم إدارة المنصّة والهوية الموحدة

مستند تسليم تاريخي: وصف الثيمات وحالة PharmaOS وLabOS وClinicOS+ وأعداد الاختبارات أدناه تخص تلك المرحلة، وليست وصف الحالة الحالية. نُفذت مساحات الأنظمة لاحقاً؛ راجع [SPECIALIST_WORKSPACES.md](SPECIALIST_WORKSPACES.md) و[CLINICOS_PLUS.md](CLINICOS_PLUS.md). خط الأساس والفحوص الحالية في [CLINICOS_FINALIZATION.md](CLINICOS_FINALIZATION.md).

التنفيذ داخل مستودع `subserom/clinicos` وعلى الفرع `feat/clinic-workflows`، بدون دمج أو نشر أو بنية مدفوعة.

## الملفات الأساسية

| المساحة           | الملفات                                                                                                                | النتيجة                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| الهوية            | `apps/web/app/design.css`, `layout.tsx`, `components/ui/theme.tsx`, `system-icon.tsx`                                  | ألوان فاتحة/داكنة، خط Cairo المحلي الموجود، مبدّل فاتح/داكن/الجهاز محفوظ، أيقونات موحدة            |
| الاختيار والدخول  | `components/systems/home.tsx`, `login/page.tsx`, `login/gateway.tsx`, `components/auth/*`, `systems/[system]/page.tsx` | دخول باسم النظام، اختصاص LabOS داخل النموذج، توجيه وتحقق على الخادم                                |
| مالك المنصّة      | `owner/page.tsx`, `owner/owner.tsx`                                                                                    | الأقسام الستة، إنشاء الجهات والحسابات، حالات الوصول والاشتراك المستقلة، التحصيل والنشاط والإعدادات |
| الخدمات           | `apps/api/src/platform-controller.ts`, `platform-service.ts`, `system-access.ts`                                       | صلاحية مالك لكل إجراء، مدد وتجديد، دفعات جزئية ومنع التكرار، قبل/بعد بدون أسرار                    |
| المصادقة          | `security.ts`, `service.ts`, `components/ui/password-change.tsx`                                                       | تعطيل حساب، آخر دخول، كلمة مؤقتة وتغيير إلزامي، إلغاء الجلسات وتغيير كلمة المالك                   |
| البيانات والعقود  | `prisma/schema.prisma`, `packages/contracts/src/platform.ts`                                                           | تحقق مشترك للتواريخ والأيام والمبالغ واختصاصات الجهات والحسابات                                    |
| الواجهات الموجودة | `clinic/*`, `components/application.tsx`, `doctor-preview/*`                                                           | إعادة استخدام العمل الطبي والإداري الموجود وتطبيق الخط والثيم والروابط الجديدة                     |
| الاختبارات        | `tests/platform-management.test.ts`, `tests/e2e/*`                                                                     | حالات الاشتراك والتحصيل والصلاحيات والمصادقة والانحدار الطبي والمتصفح                              |

## المحذوفات والروابط

حُذف `components/platform-clients.tsx` لأنه استُبدل فعلياً بواجهات الجهات والحسابات والاشتراكات في لوحة المالك. حُذفت واجهات وفروع الجلب والحالة القديمة لإدارة المنصّة من `components/application.tsx`، مع الحفاظ على إدارة الجهة والفرق والفروع.

حُذفت ستايلات تسجيل الدخول القديم وبطاقات العميل القديم وصفحة الترحيب القديمة ونوافذ الأنظمة الوهمية، وتعريفات الأيقونات المكررة، بعد التحقق من مراجعها. بقيت أيقونات الإجراءات العامة المستخدمة فعلياً. الروابط الإدارية داخل العيادة ترجع إلى `/workspace`، ولوحة المالك إلى `/owner`، و`/welcome` يبقى بديلاً للصفحة الرئيسية. واجهات API القديمة للجهات بقيت متوافقة ومحميّة للمالك حتى لا تتعطل التكاملات القائمة.

## الترحيلات وحفظ السجلات

1. `202611080001_platform_management`: حقول إضافية للحساب والجهة والصلاحيات، وجداول فترات المنصّة ودفعاتها وسجلها وإعداداتها. تُربط المجمعات الموجودة بـ ClinicOS+ دون حذفها أو تبديل مسؤولها.
2. `202611080002_open_period_renewal`: سجل إنهاء مستقل للفترة المجانية المفتوحة عند التجديد. تبقى نسختها الأصلية وسعرها ودفعاتها محفوظة.

لا حذف للمستخدمين أو الجهات أو المرضى أو الحسابات الطبية أو الدفعات القديمة أو سجل النشاط. سجلات الفترات والدفعات والنشاط وإنهاء الفترات تحميها قيود ومشغلات تمنع التعديل والحذف. لا ترفع عملية التجديد إيقاف الوصول اليدوي.

## الإعدادات التي يحددها المالك

الأسعار الافتراضية تبدأ بصفر لأن أسعار البيع الفعلية لم تُحدّد. اضبط الباقات والأسعار وطرق الدفع من الإعدادات قبل إنشاء فترات مدفوعة. التجربة الافتراضية سبعة أيام ويمكن تغييرها. الجهات القديمة لا تُفرض عليها اشتراكات أو مبالغ بأثر رجعي؛ أنشئ الفترة الأولى لها عند الاتفاق مع العميل.

يمكن اختيار أكثر من اختصاص LabOS للجهة ثم منح الحساب بعضها فقط. PharmaOS وLabOS يدعمان التحقق من الدخول والصلاحية وإدارة الاشتراك، وتظهر مساحة عملياتهما التخصصية بأنها قيد التجهيز. ClinicOS+ يعيد استخدام مساحة العيادة والفروع الموجودة؛ لم تُضف وحدات مختبرات أو صيدلية أو أشعة جديدة.

عرض الجلسات يتضمن الوقت والانتهاء وتمييز الجلسة الحالية؛ لم نضف أسماء أجهزة أو تتبع IP. استعادة كلمة المرور الذاتية بالبريد غير منفّذة؛ إعادة التعيين من لوحة المالك تُظهر كلمة مؤقتة مرة واحدة وتفرض تغييرها.

## التحديث في الكودسبيس

أوقف التشغيل بـ Ctrl+C. نفّذ الأوامر بشكل منفصل:

```sh
git pull --ff-only origin feat/clinic-workflows
npm run db:generate
npm run db:migrate
npm run dev
```

استخدم رابط منفذ 3000 الخاص، ثم `/login`. حساب المالك الموجود يبقى كما هو؛ لا تعِد إنشاءه أو تصفير قاعدة البيانات. التحقق هنا تم ببيانات صناعية محلية؛ تشغيل نسخة الكودسبيس الفعلية يحتاج سحب التغييرات وتطبيق الترحيلين أعلاه.

## نتائج التحقق

- `npm run typecheck`: نجح.
- `npm run build`: نجح بناء NestJS وNext.js، بما فيها المسارات المحمية الديناميكية.
- `npm test -- --maxWorkers=1`: **113 فحصاً ناجحاً في 14 ملفاً**، بقاعدة اختبار صناعية منفصلة.
- `npm run test:e2e -- --workers=1`: **20 اختباراً ناجحاً** على سطح المكتب والموبايل؛ تشمل العمل السريري والدعوات القديمة، دخول الأنظمة الأربعة، رفض اختصاص LabOS غير المخوّل، التحصيل والتجديد والإيقاف وحفظ الثيم.
- المراجعة البصرية: **24 لقطة** لأقسام المالك الستة × ثيمين × قياسين، بدون تجاوز أفقي للصفحة؛ إضافة إلى لقطات الاختيار والدخول وواجهة الطبيب ضمن الاختبارات.
- الترحيلان طُبّقا على قاعدتي التجربة والاختبار دون إعادة إنشاء بياناتهما. أعيد توليد Prisma Client.

توجد رسالة تحذير إهمال من محوّل PostgreSQL/Prisma المستخدم بالمشروع؛ لم تمنع الاختبارات. لم تتغير حزم المشروع أو يُستخدم أي حساب إنتاجي.

## قائمة الملفات المعدلة والمضافة والمحذوفة

- `README.md`
- `apps/api/src/app.ts`
- `apps/api/src/clinic-service.ts`
- `apps/api/src/platform-controller.ts`
- `apps/api/src/platform-service.ts`
- `apps/api/src/security.ts`
- `apps/api/src/service.ts`
- `apps/api/src/system-access.ts`
- `apps/web/app/clinic/clinic.css`
- `apps/web/app/clinic/overview.tsx`
- `apps/web/app/clinic/page.tsx`
- `apps/web/app/clinic/settings.tsx`
- `apps/web/app/clinic/workspace.tsx`
- `apps/web/app/components/application.tsx`
- `apps/web/app/components/auth/auth.module.css`
- `apps/web/app/components/auth/shell.tsx`
- `apps/web/app/components/auth/sign-in.tsx`
- `apps/web/app/components/platform-clients.tsx` — حُذف بعد الاستبدال
- `apps/web/app/components/systems/home.module.css`
- `apps/web/app/components/systems/home.tsx`
- `apps/web/app/components/ui/password-change.tsx`
- `apps/web/app/components/ui/server-identity.ts`
- `apps/web/app/components/ui/system-icon.tsx`
- `apps/web/app/components/ui/theme.tsx`
- `apps/web/app/design.css`
- `apps/web/app/doctor-preview/preview.module.css`
- `apps/web/app/doctor-preview/preview.tsx`
- `apps/web/app/globals.css`
- `apps/web/app/layout.tsx`
- `apps/web/app/login/gateway.tsx`
- `apps/web/app/login/page.tsx`
- `apps/web/app/owner/owner.tsx`
- `apps/web/app/owner/page.tsx`
- `apps/web/app/systems/[system]/page.tsx`
- `apps/web/app/workspace/page.tsx`
- `docs/API.md`
- `docs/CLIENT_ONBOARDING.md`
- `docs/PLATFORM_MANAGEMENT.md`
- `docs/PLATFORM_REVIEW.md`
- `docs/SIGN_IN.md`
- `packages/contracts/src/index.ts`
- `packages/contracts/src/platform.ts`
- `prisma/migrations/202611080001_platform_management/migration.sql`
- `prisma/migrations/202611080002_open_period_renewal/migration.sql`
- `prisma/schema.prisma`
- `tests/e2e/clinic-workflows.spec.ts`
- `tests/e2e/developer-login.spec.ts`
- `tests/e2e/doctor-preview.spec.ts`
- `tests/e2e/invitations.spec.ts`
- `tests/e2e/platform-clients.spec.ts`
- `tests/e2e/sign-in.spec.ts`
- `tests/e2e/systems-home.spec.ts`
- `tests/e2e/workspace.spec.ts`
- `tests/platform-management.test.ts`
