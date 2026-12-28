# تشغيل منصة OS على الإنترنت

Browser customers need no installed software. Prepare Node 24 and managed PostgreSQL 17 with encrypted storage/backups. In this increment, run web and API on the same host/private runtime so the loopback-only API is accessible to Next but never exposed publicly.

1. Provision an isolated database and separate migration/application identities. App user needs CRUD on domain tables, INSERT/SELECT on AuditLog, no ALTER/TRUNCATE or audit UPDATE/DELETE. Review grants and audit-retention administration with the security team.
2. Inject `DATABASE_URL` from secret storage; require server-authenticated database TLS using a trusted CA. Do not print the connection URL. Set `APP_ORIGIN=https://your-confirmed-domain`, `COOKIE_SECURE=true`, `NODE_ENV=production`, `API_INTERNAL_URL=http://127.0.0.1:4000`, `NEXT_TELEMETRY_DISABLED=1`.
3. Install with `npm ci`, generate with `npm run db:generate`, and build with `npm run build`. See DECISIONS.md for the pinned CLI generation configuration.
4. Back up before upgrades. Apply reviewed SQL with the migration identity using `npm run db:migrate`. Restore the least-privilege application identity for runtime. Do not mix this history with Prisma migrate deploy.
5. A process supervisor starts `npm run start -w @clinicos/api` and `npm run start -w @clinicos/web`, with working directory/environment set explicitly. Persist dependencies/files, restart processes after snapshot restoration.
6. Put a TLS reverse proxy in front of the Next web port. Expose only HTTPS; restrict the API/docs and database ports. Preserve the Origin header and cookie properties. Do not add wildcard CORS or untrusted proxy-IP configuration.
7. Check `/api/health` through the gateway, then register/sign in with synthetic data and test branch/tenant denials in a staging environment. Configure body/cookie-redacted logging and incident monitoring.
8. Before multiple API replicas: replace in-process rate limiting with a shared store. Add recovery, verification, MFA and all SECURITY.md gates before admitting real clinical data. Run restore, isolation, accessibility and load tests.

## فصل التطوير عن الموقع العام

- نطوّر ونختبر في GitHub Codespaces على فرع `development` ونستخدم قاعدة بيانات تطوير منفصلة. يبقى منفذ الويب خاصاً. راجع [تشغيل Codespaces](CODESPACES_ORIGIN.md).
- يتابع موقع Vercel العام فرع `main`. يتجاهل ملف `apps/web/vercel.json` بناء معاينات الفروع. ننقل التعديل إلى `main` بعد اختباره واعتماد نشره، ثم نتحقق من حالة النشر.
- رابط `/workspace` يفتح النظام المرتبط بالحساب، أو يعرض اختيار النظام للحسابات المتعددة. إدارة المؤسسة متاحة من الإعدادات للمخوّلين عبر `/workspace?manage=1`. يبقى اختيار اختصاص المختبر خاضعاً لصلاحيات الحساب.

## تجربة OS على Vercel وNeon

هذا المسار لتجربة شخصية غير تجارية ببيانات اصطناعية. اختر **Hobby** في Vercel و**Free** في Neon وراجع حدود الخطتين قبل التفعيل. قد يطلب المزوّد تحققاً إضافياً. يستخدم الموقع عنوان HTTPS من Vercel، ويعمل بعد إغلاق جهازك ضمن حدود الاستضافة.

1. سجّل الدخول إلى [Neon](https://console.neon.tech/) وأنشئ مشروعاً جديداً مخصّصاً للتجربة. اختر PostgreSQL 17 إن توفّر. اترك اسم القاعدة الافتراضي `neondb`. اضغط **Connect** وانسخ **Connection string** كاملاً إلى إعدادات الاستضافة في الخطوة الثالثة. احتفظ بالرابط سرّاً.
2. افتح [Vercel](https://vercel.com/new) وسجّل الدخول بحساب GitHub صاحب المستودع. اختر **Import** للمستودع `subserom/clinicos`. تأكد من أن فرع الإنتاج هو `main` واختر **Root Directory** بقيمة `apps/web` و**Next.js** وNode.js 24.x. اترك خيار تضمين ملفات المشروع خارج المجلد الجذري مفعّلاً، وكذلك متغيرات النظام التلقائية. يحتوي `apps/web/vercel.json` على أوامر التثبيت والبناء.
3. أضف متغيرات **Production** في إعدادات Vercel. ضع رابط الاتصال في `DATABASE_URL` وكلمة مرور عشوائية فريدة من **12 محرفاً بالضبط** في `DEMO_ADMIN_PASSWORD`. لا تضع هذه القيم في GitHub أو المحادثة أو متغيرات `NEXT_PUBLIC_`.
4. اضغط **Deploy**. إذا ظهر فرع قديم أثناء الاستيراد، عيّن فرع الإنتاج إلى `main` في **Settings → Environments → Production** قبل إضافة الأسرار، ثم أنشئ نشراً من `main`. إذا اخترت فرعاً افتراضياً جديداً في GitHub فهذا يؤثر أيضاً في طلبات الدمج الجديدة.
5. عند ظهور **Ready** افتح نطاق الإنتاج الثابت من **Domains**. يعيد المسار `/api/health` حالة `ok`. افتح `/login` وسجّل الدخول باسم `hasn` وكلمة المرور التي اخترتها. من `/owner` أنشئ حسابات التجربة للأنظمة المطلوبة. بعد التحقّق احذف `DEMO_ADMIN_PASSWORD` من الإعدادات وأعد النشر. تظل كلمة مرور الحساب محفوظة بصيغة تجزئة في القاعدة.

يستخدم البناء اتصال Neon المباشر لإنشاء `os_demo` عند الحاجة. تبقى جداول التطبيق خارج `neondb`. يدعم أيضاً رابطاً مباشراً لقاعدة مخصصة مسبقاً باسم `os_demo` مع TLS. يطبّق البناء الترحيلات بعد نجاح تجميع التطبيق ويهيّئ المدير فقط عند خلو جدول المستخدمين. عند تعذر إنشاء القاعدة بسبب الصلاحيات، أنشئ `os_demo` من قسم **Databases** في Neon وانسخ رابطها من **Connect**، ثم أعد النشر.

تعمل واجهات الأنظمة والخادم على نفس النطاق عبر `/api`. يستمد التطبيق عنوانه من `VERCEL_PROJECT_PRODUCTION_URL`. يمكن ضبط `APP_ORIGIN` لنطاق HTTPS معتمد صراحةً دون شرطة أخيرة. استخدم رابط الإنتاج الثابت من **Domains**. تحوّل النسخة الجديدة صفحات الدخول من رابط النشر أو الفرع إلى هذا النطاق قبل إرسال بيانات الحساب. يحتفظ رابط كل نشر قديم بنسخته الأصلية. يعيد ربط GitHub البناء عند تحديث فرع الإنتاج. تُستبعد معاينات الفروع من تهيئة القاعدة.

عند فتح أحد الأنظمة على Vercel، يقرأ خادم الصفحات الجلسة والصلاحيات وبيانات مساحة العمل من خدمات التطبيق مباشرة. تمر طلبات المتصفح عبر `/api` على النطاق نفسه. لا يتطلّب هذا المسار إلغاء حماية معاينات النشر أو إضافة مفتاح لتجاوزها. إذا ظهر رفض الدخول، تأكّد من اختيار النظام الموافق للحساب ومن تفعيل المؤسسة والاشتراك وصلاحية الفرع والاختصاص.

يُجمّع سكربت `scripts/build-vercel-demo.mjs` خادم NestJS مع مكتباته بعد ترجمة TypeScript، ثم يفحص تحميل مسار Next.js الفعلي مع تعطيل التحميل المتزامن لوحدات ES، قبل الاتصال بقاعدة البيانات. بعد النشر، تحقّق أيضاً من `/api/health` للتأكد من عمل الاتصال بالقاعدة.

قد يتأخر أول طلب بعد الخمول. الملفات الخاصة تحتاج تخزين S3 منفصلاً وتخضع لحدود حجم طلبات Vercel. لا تعتمد على ذاكرة الدالة لحفظ حالة مشتركة بين النسخ. قبل الاستخدام المهني راجع متطلبات الأمان والنسخ الاحتياطي وحدود الخدمة وترخيص الاستخدام التجاري.

## معاينة مجانية عبر Render وNeon

يشغّل `render.yaml` بوابة OS وكل الأنظمة من فرع `main`. يستضيف Render الواجهة والـAPI في خدمة واحدة بخطة `free` ويعطيها عنوان HTTPS من نطاق `onrender.com`. يفتح Render منفذ الواجهة فقط، ويشغّل `npm start` خادم الـAPI داخليًا. تُطبّق التعديلات تلقائيًا عند رفعها إلى الفرع المحدد. قد يتأخر أول طلب بعد خمول الخدمة المجانية.

1. افتح [Neon](https://console.neon.tech/) بحسابك وأنشئ مشروعًا على الخطة المجانية. اختر PostgreSQL 17 إن توفر، وأنشئ قاعدة اختبار منفصلة باسم `os_demo`. احفظ رابط الاتصال كسر في البيئة التي ستطبّق الترحيلات، مع TLS بحسب إعداد Neon. استخدم الاتصال المباشر عند الترحيل.
2. من نسخة Git المحلية، وفّر `DATABASE_URL` للقاعدة التجريبية بطريقة خاصة. ثبّت الحزم وولّد Prisma، ثم نفّذ `npm run db:migrate`. أنشئ مسؤول تجربة في قاعدة `os_demo` من طرفية تفاعلية باستخدام `NODE_ENV=development npm run demo:admin`. يُطلب إدخال كلمة المرور بشكل مخفي. بعدها يُنشئ المسؤول حسابات الأنظمة من إدارة المنصّة.
3. افتح [Render](https://dashboard.render.com/) وسجّل الدخول عبر GitHub. من **New → Blueprint** اختر `subserom/clinicos` ثم فرع `main` الذي يحتوي `render.yaml`. أدخل سر `DATABASE_URL` في واجهة Render، وراجع أن خطة خدمة الويب `Free` قبل الإنشاء. خذ عنوان الخدمة من لوحة Render.
4. افتح عنوان الخدمة وتحقق من `/api/health` ومن اختيار الأنظمة وتسجيل الدخول. استخدم بيانات تجريبية. تدفقات رفع المرفقات تحتاج إعداد تخزين S3 خاصًا كما هو موصوف في `.env.example`.

يستخدم التطبيق `RENDER_EXTERNAL_URL` الموثوق الذي توفره الاستضافة لتثبيت مصدر الطلبات. عند تغيير العنوان، اضبط `APP_ORIGIN` على عنوان HTTPS النهائي. لتحديث مخطط قاعدة مستضافة، شغّل الترحيلات المراجعة قبل إطلاق إصدار يحتاجها. تظل كلمات المرور وروابط الاتصال خارج Git وGitHub Pages.

## تجربة الأنظمة بحساب Render واحد

للتجربة ببيانات اصطناعية فقط، استخدم `render-demo.yaml` من فرع `main`. هذا الخيار ينشئ قاعدة جديدة مستقلة ولا يستورد بيانات Codespaces. الخيار السابق `render.yaml` يبقى متاحاً للقاعدة الخارجية.

1. افتح [Render Blueprints](https://dashboard.render.com/blueprints) واختر **New Blueprint**، ثم اربط مستودع GitHub المسمّى `subserom/clinicos`.
2. اختر الفرع أعلاه واكتب `render-demo.yaml` في **Blueprint Path**. تأكد أن خدمة الويب وقاعدة PostgreSQL كلتيهما **Free**. إذا لم تتوفر الخطة المجانية فلا تعتمد خطة مدفوعة بالخطأ.
3. ضع في `DEMO_ADMIN_PASSWORD` كلمة عشوائية فريدة من 12 محرفاً باستخدام مدير كلمات المرور. لا تشاركها ولا تضعها في المستودع. اضغط **Deploy Blueprint**.
4. بعد ظهور **Live** افتح رابط خدمة الويب الذي ينتهي بـ `.onrender.com`. تأكد من نجاح `/api/health` ثم ادخل من `/login` باسم `hasn`. أنشئ الجهات وحساباتها من إدارة المنصة. احذف متغير كلمة المرور من إعدادات الخدمة بعد نجاح الدخول الأول.
5. تُطبّق الترحيلات تلقائياً عند تشغيل نسخة التجربة. ينشئ خيار `--initialize-only` المدير في القاعدة الخالية من المستخدمين فقط. إعادة التشغيل لا تغيّر كلمة المرور أو الصلاحيات. التحديثات المرفوعة للفرع تشغّل إعادة نشر تلقائية.

قاعدة Render المجانية تنتهي بعد 30 يوماً بحسب شروط الخطة. راجع تاريخ الانتهاء في لوحة التحكم وصدّر البيانات اللازمة قبل ذلك. قد تتوقف خدمة الويب عند الخمول وتتأخر أول استجابة. لا تعتمد على القرص المحلي لحفظ المرفقات، وتحتاج الملفات إلى تخزين خاص منفصل. لا تستخدم هذا الإعداد لسجلات صحية حقيقية.

## فروع العمل

يتابع Render فرع `main` للنشر. ابدأ فروع الميزات `feat/...` من `development` وادمجها إليه للاختبار. بعد التحقق، افتح طلب دمج من `development` إلى `main` لإصدار التحديث. لا يؤدي رفع التغييرات إلى فرع التطوير وحده إلى تحديث خدمة Render المرتبطة بالفرع الرسمي.
