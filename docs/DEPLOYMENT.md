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

## معاينة مجانية عبر Render وNeon

يشغّل `render.yaml` بوابة OS وكل الأنظمة من فرع `feat/pharmaos-workspace`. يستضيف Render الواجهة والـAPI في خدمة واحدة بخطة `free` ويعطيها عنوان HTTPS من نطاق `onrender.com`. يفتح Render منفذ الواجهة فقط، ويشغّل `npm start` خادم الـAPI داخليًا. تُطبّق التعديلات تلقائيًا عند رفعها إلى الفرع المحدد. قد يتأخر أول طلب بعد خمول الخدمة المجانية.

1. افتح [Neon](https://console.neon.tech/) بحسابك وأنشئ مشروعًا على الخطة المجانية. اختر PostgreSQL 17 إن توفر، وأنشئ قاعدة اختبار منفصلة باسم `os_demo`. احفظ رابط الاتصال كسر في البيئة التي ستطبّق الترحيلات، مع TLS بحسب إعداد Neon. استخدم الاتصال المباشر عند الترحيل.
2. من نسخة Git المحلية، وفّر `DATABASE_URL` للقاعدة التجريبية بطريقة خاصة. ثبّت الحزم وولّد Prisma، ثم نفّذ `npm run db:migrate`. أنشئ مسؤول تجربة في قاعدة `os_demo` من طرفية تفاعلية باستخدام `NODE_ENV=development npm run demo:admin`. يُطلب إدخال كلمة المرور بشكل مخفي. بعدها يُنشئ المسؤول حسابات الأنظمة من إدارة المنصّة.
3. افتح [Render](https://dashboard.render.com/) وسجّل الدخول عبر GitHub. من **New → Blueprint** اختر `subserom/clinicos` ثم فرع `feat/pharmaos-workspace` الذي يحتوي `render.yaml`. أدخل سر `DATABASE_URL` في واجهة Render، وراجع أن خطة خدمة الويب `Free` قبل الإنشاء. خذ عنوان الخدمة من لوحة Render.
4. افتح عنوان الخدمة وتحقق من `/api/health` ومن اختيار الأنظمة وتسجيل الدخول. استخدم بيانات تجريبية. تدفقات رفع المرفقات تحتاج إعداد تخزين S3 خاصًا كما هو موصوف في `.env.example`.

يستخدم التطبيق `RENDER_EXTERNAL_URL` الموثوق الذي توفره الاستضافة لتثبيت مصدر الطلبات. عند تغيير العنوان، اضبط `APP_ORIGIN` على عنوان HTTPS النهائي. لتحديث مخطط قاعدة مستضافة، شغّل الترحيلات المراجعة قبل إطلاق إصدار يحتاجها. تظل كلمات المرور وروابط الاتصال خارج Git وGitHub Pages.
