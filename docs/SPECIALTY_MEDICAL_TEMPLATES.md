# Specialty medical templates — نماذج الاختصاصات

يضم الكتالوج **٢٧ قالبًا تخصصيًا** في **١٠ مجموعات**، منها ١١ سريريًا و٧ جراحية. قالب `general-v1` مستقل. تعمل جميع القوالب في مساحة الطبيب نفسها وتستخدم الوصفة وطلبات الفحوص والمرفقات الخاصة وسجل الزيارات. الحقول المدخلة توثيق سريري للطبيب.

العناوين الثمانية عشر الأولى أدناه توثّق النسخ الأصلية. توسعة المرحلة الأولى ومعرّفاتها موضّحة في القسم الأخير.

## جدول الاختصاصات والحقول الفعلية

| المجموعة | الاختصاص / القالب | الحقول | المكونات العاملة |
| --- | --- | --- | --- |
| الاختصاصات السريرية | الباطنية — `internalMedicine` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ مراجعة الأجهزة (`systemsReview`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الاختصاصات السريرية | القلب — `cardiology` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ ECG — وصف تخطيط القلب (`ecg`)؛ مرفق ECG (`ecgFile`)؛ ECHO — وصف الإيكو (`echo`)؛ EF — الكسر القذفي (%) (`efPercent`)؛ الأعراض القلبية (`cardiacSymptoms`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الاختصاصات السريرية | السكري والغدد — `diabetesEndocrinology` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ HbA1c (`hba1c`)؛ الإنسولين المسجل من الطبيب (`insulin`)؛ الأعمدة: النوع أو الاسم (`name`)، النظام المسجل — بدون اقتراح جرعات (`recordedRegimen`)؛ سجل قياسات السكر والوحدات (`glucoseLog`)؛ التاريخ الغدي (`endocrineHistory`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الاختصاصات السريرية | الكلى — `nephrology` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ التاريخ الكلوي (`renalHistory`)؛ الكرياتينين (`creatinine`)؛ فحوص البول (`urineFindings`)؛ الغسل الكلوي المسجل (`dialysis`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الاختصاصات السريرية | الجهاز الهضمي — `gastroenterology` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ الأعراض الهضمية (`digestiveSymptoms`)؛ فحص البطن (`abdominalExamination`)؛ نتائج التنظير المسجلة (`endoscopy`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الاختصاصات الجراحية | الجراحة العامة — `generalSurgery` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ التقييم الجراحي (`surgicalAssessment`)؛ الإجراء المسجل (`procedure`)؛ توثيق مناقشة الموافقة (`consentDocumented`)؛ ملاحظات الموافقة — لا تستبدل وثيقة الموافقة (`consentNotes`)؛ التقييم والمتابعة قبل العملية (`preoperative`)؛ المتابعة بعد العملية (`postoperative`)؛ الفحص التخصصي والإصابات أو الموضع (`specialtyFindings`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الاختصاصات الجراحية | العظام — `orthopedics` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ التقييم الجراحي (`surgicalAssessment`)؛ الإجراء المسجل (`procedure`)؛ توثيق مناقشة الموافقة (`consentDocumented`)؛ ملاحظات الموافقة — لا تستبدل وثيقة الموافقة (`consentNotes`)؛ التقييم والمتابعة قبل العملية (`preoperative`)؛ المتابعة بعد العملية (`postoperative`)؛ الفحص التخصصي والإصابات أو الموضع (`specialtyFindings`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الاختصاصات الجراحية | جراحة الأعصاب — `neurosurgery` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ التقييم الجراحي (`surgicalAssessment`)؛ الإجراء المسجل (`procedure`)؛ توثيق مناقشة الموافقة (`consentDocumented`)؛ ملاحظات الموافقة — لا تستبدل وثيقة الموافقة (`consentNotes`)؛ التقييم والمتابعة قبل العملية (`preoperative`)؛ المتابعة بعد العملية (`postoperative`)؛ الفحص التخصصي والإصابات أو الموضع (`specialtyFindings`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الاختصاصات الجراحية | المسالك — `urology` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ التقييم الجراحي (`surgicalAssessment`)؛ الإجراء المسجل (`procedure`)؛ توثيق مناقشة الموافقة (`consentDocumented`)؛ ملاحظات الموافقة — لا تستبدل وثيقة الموافقة (`consentNotes`)؛ التقييم والمتابعة قبل العملية (`preoperative`)؛ المتابعة بعد العملية (`postoperative`)؛ الفحص التخصصي والإصابات أو الموضع (`specialtyFindings`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| النسائية والتوليد | النسائية والتوليد — `obstetricsGynecology` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ النسائي (`gynecologicHistory`)؛ التاريخ التوليدي (`obstetricHistory`)؛ LMP وعمر الحمل وموعد الولادة المتوقع (`pregnancyDates`)؛ الحمل السابق (`previousPregnancies`)؛ الأعمدة: السنة (`year`)، النتيجة المسجلة (`outcome`)، المضاعفات المسجلة (`complications`)؛ نتائج السونار (`ultrasound`)؛ متابعة الحمل (`antenatalFollowup`)؛ الأعمدة: التاريخ (`day`)، الملاحظات (`findings`)، المتابعة المسجلة (`plan`)؛ العلامات الحيوية (`vitalSigns`) | `pregnancy_dates` |
| طب الأطفال | طب الأطفال — `pediatrics` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ الوزن والطول ومحيط الرأس ومنحنيات المتابعة (`growth`)؛ التغذية (`feeding`)؛ اللقاحات المسجلة (`vaccinations`)؛ الأعمدة: اللقاح (`vaccine`)، التاريخ (`day`)، ملاحظة (`note`)؛ التطور المسجل (`development`)؛ التاريخ المرضي للأطفال (`pediatricHistory`) | `growth_chart` |
| العيون والأنف والأذن والحنجرة | العيون — `ophthalmology` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ العيني (`ocularHistory`)؛ قياسات وفحوص العين (`eyeMeasurements`)؛ الأعمدة: العين (`side`)، حدة البصر والوحدة (`visualAcuity`)، ضغط العين mmHg (`iopMmhg`)، الانكسار (`refraction`)؛ فحص المصباح الشقي (`slitLamp`)؛ قاع العين (`fundus`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| العيون والأنف والأذن والحنجرة | الأنف والأذن والحنجرة — `ent` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`entHistory`)؛ فحص الأذن والمنظار (`otoscopy`)؛ فحص الأنف (`nasalExamination`)؛ فحص الحلق والحنجرة (`throatExamination`)؛ السمع (`hearing`)؛ الأعمدة: الجهة (`side`)، العتبة (`threshold`)، طريقة القياس (`method`)؛ الفحص الدهليزي (`vestibular`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الجلدية والتجميل | الجلدية والتجميل — `dermatologyCosmetics` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ وصف الآفة (`lesionDescription`)؛ الموقع ووصفه (`lesionLocation`)؛ خريطة الجسم (`bodyMap`)؛ صور قبل وبعد (`beforeAfter`)؛ الإجراءات المسجلة (`procedures`)؛ الجلسات (`sessions`)؛ الأعمدة: التاريخ (`day`)، الإجراء (`procedure`)، المتابعة (`followup`)؛ المتابعة الجلدية (`skinFollowup`) | `body_map`، `image_pair` |
| الأسنان | الأسنان — `dentistry` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ مخطط الأسنان وحالة كل سن (`teeth`)؛ خطة العلاج المسجلة (`dentalTreatmentPlan`)؛ الإجراءات والجلسات والتكاليف (`dentalSessions`)؛ الأعمدة: التاريخ (`day`)، الإجراء (`procedure`)، الكلفة بالدينار العراقي (`costIqd`)، ملاحظة (`note`) | `dental_chart` |
| الأشعة والسونار | الأشعة والسونار — `radiologyUltrasound` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ نوع الفحص والموضع والجهة (`examType`)؛ التقنية (`technique`)؛ النتائج (`findings`)؛ القياسات (`measurements`)؛ الأعمدة: القياس (`name`)، القيمة (`value`)، الموضع (`site`)؛ الانطباع النهائي للطبيب (`impression`)؛ توصيات المتابعة المسجلة (`recommendations`)؛ مرجع الدراسة الخارجي — Extension Point غير متصل بـ PACS (`studyUid`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الطب النفسي | الطب النفسي — `psychiatry` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ النفسي (`psychiatricHistory`)؛ Mental Status Examination — المظهر والسلوك (`mseAppearance`)؛ الكلام والمزاج والوجدان (`mseSpeech`)؛ سير ومحتوى التفكير والإدراك (`mseThought`)؛ الاستبصار والحكم والإدراك المعرفي (`mseCognition`)؛ تقييم المخاطر المدون من الطبيب (`riskAssessment`)؛ مقاييس الأعراض المسجلة — لا تفسير تلقائي (`symptomScales`)؛ الأعمدة: اسم المقياس وإصداره (`name`)، الدرجة المدخلة (`score`)، نطاق المقياس ومصدره (`range`)، تفسير الاختصاصي (`interpretation`)؛ الجلسات (`psychSessions`)؛ الأعمدة: التاريخ (`day`)، ملاحظات الجلسة الخاصة (`note`)؛ خطة المتابعة الخاصة (`mentalFollowup`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |
| الاختصاصات الأخرى | الاختصاصات الأخرى — `otherSpecialties` | سبب الزيارة (`reason`)؛ التشخيص المسجل من الطبيب (`diagnosis`)؛ الخطة المسجلة من الطبيب (`plan`)؛ التاريخ المرضي (`history`)؛ العلامات الحيوية (`vitalSigns`)؛ الفحص السريري (`clinicalExamination`)؛ الأدوية المسجلة (`medications`)؛ الأعمدة: اسم الدواء (`name`)، الاستخدام المسجل من الطبيب (`recordedUse`)؛ التحاليل المسجلة (`labResults`)؛ الأعمدة: اسم التحليل (`name`)، النتيجة والوحدة (`result`)، تاريخ النتيجة (`day`)؛ ملاحظات الاختصاص المرنة (`specialtyNotes`)؛ ملاحظات إضافية (`customObservations`)؛ الأعمدة: العنوان (`title`)، القيمة المسجلة (`value`) | العارض المشترك: نصوص، جداول، قياسات وحقول آمنة حسب القالب |

## Versioning and clinic configuration

Additive migration `202611150001_specialty_templates` installs the catalog. Existing published versions/snapshots and Visit fields remain intact. SQL permits initial published v1 creation for a new built-in identity only; subsequent insertion into that identity, changes or deletion of its published versions remain blocked. Base IDs are deterministic in specialty-templates.ts. Templates can be cloned through existing Settings and API; new clinic versions remain immutable after publication. Catalog grouping survives cloning. No per-specialty application, route, tenant or branch was introduced.

Assignments, doctor preferences and autosave are reused. Assignment updates now preserve omitted doctor/specialty/active restrictions (the old Zod partial/default combination could reset them on a version-only request). An explicitly configured branch specialty takes precedence over the organization fallback. Changing specialty filters future authorized use but does not rewrite historical snapshots or change their interpretation.

## Specialized value contracts and components

- dental_chart: unique FDI tooth codes (32 permanent + 20 primary), clinician-recorded state, note, procedure and IQD cost per tooth. Interactive arches use buttons and a selected-tooth editor. Undocumented teeth are labelled “غير موثق”, not assumed healthy; healthy status must be entered. Read-only charts still allow selecting a tooth while editing stays disabled. A displayed cost sum is arithmetic only and does not write an invoice. No automatic odontological diagnosis or treatment planning.
- body_map: at most 50 UUID annotations, each with one enumerated region, front/back view and plain-text description. The selectable schematic is an approximate location aid, not precise anatomical mapping. Keyboard Enter is supported; the posterior view mirrors anatomical right/left. Viewing front/back remains available on read-only records without permitting annotation edits. No image analysis.
- growth_chart: up to 100 dated measurements per answer; age in months, kg, cm and head circumference in cm. Three SVG plots display entered patient measurements only, with table editing. Authorized completed earlier visits can contribute up to 100 earlier points, restricted to visits created before the displayed visit, so later visits do not alter old views. Current points stay in their own immutable visit snapshot after completion. No percentile, z-score, BMI, WHO/CDC normal range or growth classification is calculated.
- pregnancy_dates: recorded LMP and assessment day. UTC calendar-day difference gives weeks and remaining days; EDD = LMP + 280 days. Assessment day is stored, not taken from the viewing clock, preserving old-visit results. It is an unadjusted 28-day-cycle estimate; ultrasound dating, IVF, irregular cycles, date uncertainty and clinician overrides require specialist assessment or customized explicit fields.
- image_pair: before/after existing private image attachment UUIDs and note. Server checks the same organization, branch, patient and JPEG/PNG MIME. Images use authenticated same-origin attachment endpoints, never arbitrary JSON URLs. No public storage or image interpretation.

All types are strict Zod schemas on the server, with bounds, duplicate rejection and escaped React text. JSON cannot contain executable code. Numeric bounds are defensive entry limits, not clinical normal ranges. Existing repeated tables support recorded lab results, vaccines, procedures, sessions and costs without generating orders or prescriptions.

## Sources, calculation methods and mandatory specialist review

1. Pregnancy estimate: calendar method (40 weeks / 280 days from the first day of LMP), documented in NHS pregnancy due date calculator: https://www.nhs.uk/pregnancy/finding-out/due-date-calculator/ . This implementation does not perform ultrasound dating or cycle-length correction. Days are calculated from ISO dates at UTC midnight to avoid DST/time-zone rounding; the assessment date is saved. Arithmetic is tested for leap days and invalid dates.
2. Growth plots: source is the patient's own recorded dates/ages/measurements. No reference dataset is loaded or invented. The WHO Child Growth Standards (https://www.who.int/tools/child-growth-standards) are a future reference-data integration candidate, not the source of the displayed series. A future reference adapter must pin source/version, sex/age ranges, units and methodology in snapshots and undergo clinical review.
3. Tooth identifiers: two-digit FDI/ISO 3950 notation (ISO 3950:2016, Dentistry — Designation system for teeth and areas of the oral cavity). Right/left refer to the patient. No licensed anatomical illustrations or diagnostic models were copied. The body schematic is an original approximate UI drawing.
4. Psychiatric symptom scales are clinician-entered names, versions, scores, ranges/source and interpretation. No automatic scoring, cut-offs, diagnosis, risk classification or psychometric validity claim is supplied. ECG/ECHO/EF, HbA1c/insulin and other specialty findings are recorded values only.

**Before any clinical use, specialists must review the complete specialty field content, Arabic wording, units/ranges, pregnancy assumptions, FDI orientation/status vocabulary, body mapping precision, pediatric age/measurement methodology, psychiatric privacy workflows, chosen scale versions/licensing and imaging report structure.** These are reviewable software templates, not clinically validated medical protocols. No claim of guideline validation follows from passing software tests.

## Psychiatry privacy boundary

Two independent permissions supplement existing clinical/tenant/branch/forms permissions: `clinical.mental.read` and `clinical.mental.write`. Clinic owners receive them; default doctors, receptionists and nonclinical administrators do not. Owners can grant a custom role through existing staff/role management. Viewing requires read; writing/starting/completing/correcting requires read + write. Platform owners retain no clinical override.

Template sensitivity and Visit.mentalHealth are stored and protected against downgrade in SQL. Mental template clones and new versions retain confidentiality. API/schema publication, assignments, preferences, answer use and legacy Visit saves all enforce that boundary. Unprivileged template lists/available assignments omit restricted templates; legacy visit lists, patient clinical history and previous-visit shortcuts filter restricted rows. Direct legacy Visit/form/history reads reject access. Owner exports reject if restricted records exist and the owner lacks read permission. Finance and reception may retain safe operational identity/amount metadata, not psychiatric contents. Follow-up text exposed to reception becomes only the generic “متابعة” for restricted visits.

The UI denies clinical display without read and presents the record as read-only without write, including the legacy prescription/materials/completion/correction controls. Shared patient health summaries remain ordinary clinic-wide data: clinicians must not put private psychiatric notes there. Mental templates deliberately reject attachment/image-pair fields until a restricted-file subsystem is designed; their authenticated answer responses do not enumerate patient attachments. This boundary does not claim to restrict arbitrary documents a clinician manually uploads elsewhere in the shared patient file.

## Synthetic preview seed

`DEMO_SEED=true SPECIALTY_DEMO_OWNER=<existing non-platform username> npm run demo:specialties`, with NODE_ENV=development and an isolated local DATABASE_URL ending in _demo. Use the existing secure environment setup; do not paste database credentials. The script creates ONE clearly named synthetic preview clinic for that user, with one historical synthetic patient visit per catalog template and assignments. It creates no credentials and does not edit existing clinics/patients. A second run is a no-op. All definitions have typed synthetic preview values; sample growth/LMP/dental/body answers are explicitly synthetic. Images can be uploaded through the existing private synthetic-patient attachment UI/API.

## PACS extension point

`PacsExtension.lookupStudy(context, studyUid)` is a typed future boundary in specialty-fields.ts. A connector would have to verify tenant/branch/patient/visit and return an opaque authorized study reference. No implementation, credentials, network requests, DICOM viewer, public URLs, upload or PACS service is installed. The imaging template records report text/measurements and an optional opaque study reference only; clinic report formats can be cloned/customized in Settings.

## التحقق التاريخي للقوالب الأصلية

Verified 2026-11-13 (Baghdad-facing date), synthetic local development/test databases only:

| Check | Actual result |
| --- | --- |
| Prisma generate | Passed, Client 6.19.3 |
| Dev/test canonical migrations | Applied successfully; checksum-protected rerun current |
| TypeScript API/web/tools | Passed |
| Unit/integration/component suite | **242 passed, 0 failed**, 23 files |
| Final specialty/API focused verification, including installed catalog vs source definitions | **75 passed, 0 failed**; repeats of cases within that suite |
| API build and optimized Next.js build | Passed |
| Full Playwright regression suite | **54 passed, 0 failed**, desktop and mobile, 9.1 minutes |
| Final specialty browser rerun after chart read-only/posterior-view polish | **2 passed, 0 failed**, desktop/mobile; repeated cases, not extra distinct tests |
| Synthetic seed | 18 historical previews in one clinic; repeat invocation leaves records unchanged, no credentials created/displayed |
| Screenshots | 24 PNGs: six highlights × light/dark × desktop/mobile |
| git diff --check | Passed |

Every catalog template is validated and persisted through the same visit engine. Tests cover all ten groups, installation metadata and immutable source definitions, invalid specialized payloads, pregnancy calendar/leap-date arithmetic, nested assignment-update preservation, clinic-specialty change, historical dental snapshot after publication of another version, longitudinal growth isolation by visit, invalid/foreign/MIME-incompatible image references, psychiatric template/list/direct legacy/answer/history/export boundaries, read-only vs write grants, and reception projections. UI tests exercise all 18 templates in ONE clinic, specialized chart edits/autosave/completion, before/after private images, posterior anatomy orientation, read-only chart browsing, and psychiatry denial/read-only states using actual staff sessions and API calls.

The pre-existing pg/Prisma concurrent-query deprecation warning remains; all transaction assertions passed. Desktop/mobile screenshots were generated and reviewed; mobile uses Chromium emulation, not physical iOS hardware. No clinical validation, production deployment or automatic merge occurred. Test fixtures are synthetic only; all migrations were applied only to local development/test databases.

## Changed files

- `apps/api/src/clinic-service.ts`
- `apps/api/src/medical-forms-core.ts`
- `apps/api/src/medical-forms.ts`
- `apps/api/src/medical-privacy.ts`
- `apps/api/src/service.ts`
- `apps/api/src/workspace-tools.ts`
- `apps/web/app/clinic/forms/renderer.tsx`
- `apps/web/app/clinic/forms/specialty-widgets.tsx`
- `apps/web/app/clinic/forms/template-manager.tsx`
- `apps/web/app/clinic/forms/template-tools.ts`
- `apps/web/app/clinic/forms/use-form-draft.ts`
- `apps/web/app/clinic/shared.tsx`
- `apps/web/app/clinic/visit-editor.tsx`
- `apps/web/app/clinic/visit-history-dialog.tsx`
- `docs/DYNAMIC_MEDICAL_FORMS.md`
- `docs/SPECIALTY_MEDICAL_TEMPLATES.md`
- `package.json`
- `packages/contracts/src/index.ts`
- `packages/contracts/src/medical-forms.ts`
- `packages/contracts/src/specialty-fields.ts`
- `packages/contracts/src/specialty-templates.ts`
- `packages/localization/src/index.ts`
- `prisma/migrations/202611150001_specialty_templates/migration.sql`
- `prisma/schema.prisma`
- `scripts/seed-specialty-demo.ts`
- `tests/e2e/specialty-templates.spec.ts`
- `tests/medical-forms.test.ts`
- `tests/specialty-templates.test.ts`


## توسعة المرحلة الأولى

ينص الترحيل `202612130001_clinical_surgical_expansion` على إدراج القوالب التسعة وإصداراتها المنشورة فقط. مُعرّفات القوالب تنتهي بـ `219–227` ومُعرّفات إصداراتها بـ `1219–1227`. تختار العيادة اختصاصها من إعدادات الفرع أو أثناء الإنشاء. في «إدارة القوالب الطبية»، يعتمد صاحب الصلاحية إصدارًا منشورًا للعيادة أو يفعّل التفضيل لحسابه. يستمر المحرك بإعطاء الأولوية للتفضيل ثم تعيين الطبيب ثم تعيين العيادة، مع الاحتفاظ بلقطة القالب في الزيارة بعد تبديل الاختصاص أو نشر إصدار جديد.

تظهر العلامات الحيوية المشتركة والخانات الأساسية الأربع مرة واحدة في مساحة الطبيب. الأقسام الإضافية قابلة للفتح عند الحاجة. يمكن مراجعة نتائج الفحوص السابقة مباشرةً من مساحة العمل باستخدام صلاحيات الزيارة والمريض الحالية. الجداول المحلية تسجّل يدويًا الوصف أو القياس والتاريخ، وتبقى الطلبات والنتائج الرسمية في سجل الفحوص. يظل توثيق مناقشة الموافقة منفصلًا عن مرفق وثيقتها الرسمية.

### الوحدات والحسابات

- **BMI** يحسب بقسمة الوزن بالكيلوغرام على مربع الطول بالأمتار، اعتمادًا على العلامات الحيوية. لا تُعرض قيمة عند غياب مدخل موجب صالح. تعرض متابعة التغذية والسمنة النقاط من الزيارة المعروضة والزيارات السابقة المصرح بها، وفروق المقياس المختار عن القياسين الأول والسابق. [CDC، مؤشر كتلة الجسم](https://www.cdc.gov/bmi/about/index.html)
- **Pack-years** يساوي عدد السجائر يوميًا ÷ ٢٠ × سنوات تدخين السجائر. القيمة الصفرية الموثقة صالحة، والمدخل الناقص يبقى بلا قيمة محسوبة. [NCI، تعريف Pack-year](https://www.cancer.gov/publications/dictionaries/cancer-terms/def/pack-year)
- **تعداد الدم والتخثر** تُعرض للمقارنة فقط القياسات المؤرخة للمؤشر نفسه وبوحدة مطابقة. يجب التحقق من نوع الإبلاغ، مثل FEU مقابل DDU أو النسبة مقابل العد المطلق، قبل إدخال الأرقام. **وظائف الرئة** تحفظ القياس ونسبة المتوقع في حقلين مستقلين، مع مرحلة القياس قبل الموسّع أو بعده.
- **مرحلة الورم** يسجلها الطبيب مع نظام التصنيف وإصداره. [NCI، تصنيف مرحلة السرطان](https://www.cancer.gov/about-cancer/diagnosis-staging/staging)

بعد مراجعة هذه المواصفات برمجيًا، تبقى مراجعة اختصاصي مطلوبة لمجالات القياس المحلية ووحداتها، وصياغة البنود، ومراجعة موارد التشخيص المرحلي لكل نوع ورم، وتقييم حفظ نتائج الفحوص وموافقات التصوير والجراحة قبل الاعتماد السريري. روابط الجهات أعلاه مراجع للمراجعة، وقد منع وكيل الشبكة فتحها في بيئة التنفيذ.

### الحقول الخاصة بالقوالب التسعة

#### طب الأعصاب — `neurology` (clinical)

**التاريخ العصبي**

بداية الأعراض (`onset`)؛ مدة الأعراض (`duration`)؛ تكرار الأعراض (`frequency`)؛ تطور الأعراض (`course`)؛ التاريخ العصبي العائلي (`familyHistory`)؛ الصداع (`headache`)؛ الدوار واختلال التوازن (`dizziness`)؛ فقدان الوعي (`lossOfConsciousness`)؛ التشنجات والنوبات (`seizures`)؛ ضعف الأطراف (`weakness`)؛ الخدر واضطرابات الإحساس (`sensorySymptoms`)؛ اضطرابات الكلام (`speech`)؛ اضطرابات الذاكرة (`memory`)؛ اضطرابات الحركة (`movement`).

**الفحص العصبي**

مستوى الوعي (`consciousness`)؛ الحالة الذهنية والإدراكية (`cognition`)؛ الأعصاب القحفية (`cranialNerves`)؛ توتر العضلات (`tone`)؛ المنعكسات (`reflexes`)؛ الإحساس (`sensation`)؛ التناسق الحركي (`coordination`)؛ المشي والتوازن (`gait`)؛ الملاحظات العصبية (`examNotes`)؛ القوة العضلية (`strength`)، جدول متكرر بأعمدة الطرف أو العضلة (`limb`)، الجهة (`side`)، درجة القوة التي سجّلها الطبيب (`grade`)، الملاحظات (`notes`).

**متابعة النوبات**

سجل النوبات (`seizureLog`)، جدول متكرر بأعمدة التاريخ (`day`)، نوع النوبة (`kind`)، المدة (`duration`)، عدد النوبات (`count`)، المحفزات المحتملة (`triggers`)، الملاحظات (`notes`).

**الفحوص العصبية**

نتائج الفحوص العصبية (`neuroResults`)، جدول متكرر بأعمدة التاريخ (`day`)، الفحص (`test`)، وصف النتيجة (`result`)، مرجع الطلب أو الجهة المنفذة (`source`)؛ مرفق — نتائج الفحوص العصبية (`neuroResultsFile`)، `attachment`.

#### أمراض الدم — `hematology` (clinical)

**التاريخ الدموي**

التعب والإرهاق (`fatigue`)؛ الشحوب (`pallor`)؛ النزف (`bleeding`)؛ الكدمات (`bruising`)؛ الالتهابات المتكررة (`infections`)؛ التاريخ العائلي لأمراض الدم (`familyHistory`)؛ تاريخ نقل الدم (`transfusionHistory`)؛ اضطرابات التخثر السابقة (`coagulationHistory`).

**تعداد الدم الكامل CBC**

CBC — التعداد والهيموغلوبين (`cbcCounts`)، جدول متكرر بأعمدة التاريخ (`day`)، Hb (`hb`، g/dL)، RBC (`rbc`، 10⁶/µL)، WBC (`wbc`، 10³/µL)، Platelets (`platelets`، 10³/µL)، HCT (`hct`، %)؛ CBC — مؤشرات الكريات والتفريق (`cbcIndices`)، جدول متكرر بأعمدة التاريخ (`day`)، MCV (`mcv`، fL)، MCH (`mch`، pg)، MCHC (`mchc`، g/dL)، RDW-CV (`rdw`، %)، Neutrophils (`neutrophils`، %)، Lymphocytes (`lymphocytes`، %).

**فحوص الدم والتخثر**

فحوص الدم الإضافية (`bloodMeasures`)، جدول متكرر بأعمدة التاريخ (`day`)، Ferritin (`ferritin`، ng/mL)، Serum Iron (`iron`، µg/dL)، TIBC (`tibc`، µg/dL)، Vitamin B12 (`b12`، pg/mL)، Folate (`folate`، ng/mL)، Reticulocyte Count (`reticulocytes`، %)، LDH (`ldh`، U/L)؛ اختبارات التخثر (`coagMeasures`)، جدول متكرر بأعمدة التاريخ (`day`)، PT (`pt`، s)، INR (`inr`، ratio)، aPTT (`aptt`، s)، D-dimer (`dDimer`، ng/mL FEU)، Fibrinogen (`fibrinogen`، mg/dL)؛ الفحوص التخصصية (`hematologyResults`)، جدول متكرر بأعمدة التاريخ (`day`)، الفحص (`test`)، وصف النتيجة (`result`)، مرجع الطلب أو الجهة المنفذة (`source`)؛ مرفق — الفحوص التخصصية (`hematologyResultsFile`)، `attachment`.

**نقل الدم**

سجل نقل الدم (`transfusionLog`)، جدول متكرر بأعمدة التاريخ (`day`)، فصيلة الدم المسجّلة (`bloodType`)، نوع مكوّن الدم (`component`)، عدد الوحدات (`units`)، التفاعلات المسجّلة (`reaction`)، الملاحظات (`notes`).

#### طب الأورام — `medicalOncology` (clinical)

**معلومات الورم**

موقع الورم الأساسي (`primarySite`)؛ نوع الورم (`tumorType`)؛ تاريخ التشخيص (`diagnosedOn`)؛ التشخيص النسيجي (`histologyDiagnosis`)؛ نتيجة الخزعة (`biopsy`)؛ المؤشرات الجزيئية المسجّلة (`molecularMarkers`)؛ النوع النسيجي Histological Type (`histologicType`)؛ درجة الورم Tumor Grade (`grade`).

**مرحلة الورم وانتشاره — حسب توثيق الطبيب**

نظام التصنيف وإصداره (`stagingSystem`)؛ حجم الورم (`tumorSize`، mm / cm)؛ T Stage (`tStage`)؛ N Stage (`nStage`)؛ M Stage (`mStage`)؛ Overall Stage (`overallStage`)؛ مواضع الانتشار (`spreadSites`)؛ تاريخ التقييم (`stagedOn`).

**الفحوص والمتابعة**

نتائج فحوص الأورام (`oncResults`)، جدول متكرر بأعمدة التاريخ (`day`)، الفحص (`test`)، وصف النتيجة (`result`)، مرجع الطلب أو الجهة المنفذة (`source`)؛ مرفق — نتائج فحوص الأورام (`oncResultsFile`)، `attachment`.

**سجل العلاج**

جلسات العلاج المسجّلة (`sessions`)، جدول متكرر بأعمدة التاريخ (`day`)، نوع العلاج (`type`)، اسم البروتوكول المسجّل (`protocol`)، رقم الدورة (`cycle`)، رقم الجلسة (`session`)، حالة الجلسة (`status`)، الملاحظات (`notes`).

**متابعة الحالة**

الاستجابة للعلاج حسب الطبيب (`response`)؛ الآثار الجانبية (`adverseEffects`)؛ الحالة الوظيفية (`performance`)؛ نتائج التصوير المقارن (`comparativeImaging`)؛ موعد المراجعة القادمة (`nextReview`)؛ خطة المتابعة (`followUpPlan`).

#### طب الأسرة — `familyMedicine` (clinical)

**التاريخ الصحي الشامل**

الأمراض المزمنة (`chronicConditions`)؛ العمليات السابقة (`priorOperations`)؛ التاريخ العائلي (`familyHistory`)؛ نمط الحياة (`lifestyle`)؛ التدخين (`smoking`)؛ النشاط البدني (`activity`)؛ النوم (`sleep`)؛ التاريخ الغذائي (`nutrition`)؛ متابعة الأمراض المزمنة (`chronicLog`)، جدول متكرر بأعمدة اسم المرض (`condition`)، تاريخ التشخيص (`diagnosedOn`)، العلاج الحالي (`treatment`)، آخر تقييم (`assessedOn`)، حالة المتابعة المسجّلة (`status`)، الملاحظات (`notes`).

**الرعاية الوقائية**

الفحوص الدورية (`routineChecks`)؛ اللقاحات السابقة (`pastVaccines`)؛ اللقاحات المخطط لها (`plannedVaccines`)؛ فحوص الكشف المبكر المسجّلة (`screening`)؛ التثقيف الصحي (`education`)؛ الإحالات الطبية (`referrals`)، جدول متكرر بأعمدة التاريخ (`day`)، الاختصاص المحال إليه (`specialty`)، سبب الإحالة (`reason`)، نتيجة الإحالة (`result`)، المتابعة المطلوبة (`followUp`).

**المتابعة المستمرة**

السكر المسجّل (`glucose`، mg/dL / mmol/L)؛ القياسات الدورية (`monitoring`)، جدول متكرر بأعمدة التاريخ (`day`)، الضغط الانقباضي (`systolic`، mmHg)، الضغط الانبساطي (`diastolic`، mmHg)، الوزن (`weight`، kg)، السكر (`glucose`، mg/dL / mmol/L)، الملاحظات (`notes`)؛ الملاحظات الصحية العامة (`generalNotes`)؛ موعد المراجعة القادمة (`nextReview`)؛ خطة المتابعة (`followUpPlan`).

#### التغذية العلاجية والسمنة — `clinicalNutritionObesity` (clinical)

**القياسات الجسمية**

محيط الخصر (`waist`، cm)؛ محيط الورك (`hip`، cm)؛ نسبة الدهون المسجّلة (`bodyFat`، %)؛ الكتلة العضلية المسجّلة (`muscleMass`، kg / %)؛ الوزن المستهدف الذي حدّده المختص (`targetWeight`، kg).

**التاريخ الغذائي**

عدد الوجبات (`mealCount`)؛ استهلاك الماء (`water`، mL/day / L/day)؛ مواعيد الوجبات (`mealSchedule`)؛ أنواع الطعام المعتادة (`foods`)؛ المشروبات (`drinks`)؛ المكملات الغذائية (`supplements`)؛ العادات الغذائية (`habits`)؛ القيود الغذائية (`restrictions`)؛ النشاط البدني (`activity`)؛ ساعات النوم (`sleepHours`، h).

**الحالة الصحية**

السكري (`diabetes`)؛ ارتفاع ضغط الدم (`hypertension`)؛ اضطرابات الدهون (`lipids`)؛ اضطرابات الغدة الدرقية (`thyroid`)؛ الأمراض المصاحبة (`comorbidities`)؛ العمليات السابقة المتعلقة بالسمنة (`priorBariatric`).

**الخطة الغذائية التي حدّدها المختص**

السعرات الحرارية (`energy`، kcal/day)؛ البروتين (`protein`، g/day)؛ الكربوهيدرات (`carbohydrates`، g/day)؛ الدهون (`fat`، g/day)؛ الألياف (`fiber`، g/day)؛ السوائل (`fluids`، mL/day / L/day)؛ التعليمات الغذائية (`instructions`)؛ جدول الوجبات (`meals`)، جدول متكرر بأعمدة اسم الوجبة (`meal`)، وقت الوجبة (`time`)، المادة الغذائية (`food`)، الكمية (`amount`)، الوحدة (`unit`)، الملاحظات (`notes`)؛ موعد المراجعة القادمة (`nextReview`)؛ خطة المتابعة (`followUpPlan`).

#### الأمراض الصدرية والتنفسية — `pulmonology` (clinical)

**التاريخ التنفسي**

السعال (`cough`)؛ البلغم (`sputum`)؛ ضيق التنفس (`dyspnea`)؛ الصفير (`wheeze`)؛ ألم الصدر (`chestPain`)؛ نفث الدم (`hemoptysis`)؛ الأعراض الليلية (`nightSymptoms`)؛ مدة السعال (`coughDuration`)؛ طبيعة السعال (`coughType`)؛ لون البلغم وكميته (`sputumDescription`)؛ تاريخ الربو (`asthma`)؛ تاريخ الأمراض التنفسية (`respHistory`)؛ التعرضات المهنية والبيئية (`exposures`).

**تاريخ التدخين**

حالة التدخين (`smokingStatus`)؛ نوع التدخين (`smokingType`)؛ عدد السجائر يومياً (`cigarettesPerDay`)؛ سنوات تدخين السجائر (`smokingYears`)؛ تاريخ الإقلاع (`quitDate`)؛ التعرض للتدخين السلبي (`passiveSmoking`).

**الفحص التنفسي**

الفحص الظاهري للصدر (`inspection`)؛ الجس (`palpation`)؛ القرع (`percussion`)؛ التسمّع (`auscultation`)؛ الأصوات التنفسية الإضافية (`addedSounds`)؛ الملاحظات السريرية (`examNotes`).

**وظائف الرئة قبل موسّع القصبات وبعده**

قياسات التنفس القسري (`pft1`)، جدول متكرر بأعمدة التاريخ (`day`)، مرحلة القياس (`phase`)، FEV1 (`fev1`، L)، FEV1 — من المتوقع (`fev1Pred`، %)، FVC (`fvc`، L)، FVC — من المتوقع (`fvcPred`، %)، FEV1/FVC (`ratio`، %)، FEV1/FVC — من المتوقع (`ratioPred`، %)؛ الأحجام والتدفق والانتشار (`pft2`)، جدول متكرر بأعمدة التاريخ (`day`)، مرحلة القياس (`phase`)، PEF (`pef`، L/min)، PEF — من المتوقع (`pefPred`، %)، TLC (`tlc`، L)، TLC — من المتوقع (`tlcPred`، %)، DLCO (`dlco`، mL/min/mmHg)، DLCO — من المتوقع (`dlcoPred`، %)؛ غازات الدم ABG (`abg`)، جدول متكرر بأعمدة التاريخ (`day`)، pH (`ph`، pH)، PaO2 (`pao2`، mmHg)، PaCO2 (`paco2`، mmHg)، HCO3 (`hco3`، mmol/L)، SaO2 (`sao2`، %)، FiO2 (`fio2`، %)؛ الفحوص التنفسية الأخرى (`pulmResults`)، جدول متكرر بأعمدة التاريخ (`day`)، الفحص (`test`)، وصف النتيجة (`result`)، مرجع الطلب أو الجهة المنفذة (`source`)؛ مرفق — الفحوص التنفسية الأخرى (`pulmResultsFile`)، `attachment`.

**متابعة الحالة**

البخاخات المستخدمة (`inhalers`)؛ أجهزة الأكسجين (`oxygenDevices`)؛ دخول المستشفى (`admissions`)؛ الاستجابة للعلاج (`response`)؛ عدد نوبات التفاقم (`exacerbations`)؛ موعد المراجعة القادمة (`nextReview`)؛ خطة المتابعة (`followUpPlan`).

#### جراحة القلب والصدر والأوعية الدموية — `cardiothoracicVascularSurgery` (surgical)
مجال الحالة (`domain`).

**التقييم القلبي**

التاريخ القلبي (`cardiacHistory`)؛ أمراض الصمامات (`valves`)؛ أمراض الشرايين التاجية (`coronary`)؛ العمليات القلبية السابقة (`priorCardiacOperations`)؛ الأجهزة القلبية المزروعة (`implantedDevices`)؛ ألم الصدر (`chestPain`)؛ ضيق التنفس (`dyspnea`)؛ الكسر القذفي EF (`ef`، %)؛ الفحوص القلبية (`cardiacResults`)، جدول متكرر بأعمدة التاريخ (`day`)، الفحص (`test`)، وصف النتيجة (`result`)، مرجع الطلب أو الجهة المنفذة (`source`)؛ مرفق — الفحوص القلبية (`cardiacResultsFile`)، `attachment`.

**التقييم الصدري**

أمراض الرئة (`lungs`)؛ أمراض المنصف (`mediastinum`)؛ أمراض جدار الصدر (`chestWall`)؛ الكتل الصدرية (`masses`)؛ وظائف الرئة (`pulmonaryFunction`)؛ التصوير الصدري (`chestImaging`).

**تقييم الأوعية الدموية**

موضع الوعاء (`vessel`)؛ الجهة (`vesselSide`)؛ النبض الطرفي (`peripheralPulse`)؛ التروية الدموية (`perfusion`)؛ التقرحات (`ulcers`)؛ الدوالي (`varices`)؛ مؤشر الكاحل إلى العضد ABI (`abi`، ratio)؛ فحوص الأوعية (`vascularResults`)، جدول متكرر بأعمدة التاريخ (`day`)، الفحص (`test`)، وصف النتيجة (`result`)، مرجع الطلب أو الجهة المنفذة (`source`)؛ مرفق — فحوص الأوعية (`vascularResultsFile`)، `attachment`.

**التقييم والإجراء الجراحي**

التقييم الجراحي (`surgicalAssessment`)؛ موضع المرض أو التدخل (`site`)؛ الجهة (`side`)؛ النتائج التخصصية (`specialtyFindings`)؛ الإجراء المقترح (`procedure`)؛ قرار العملية الموثّق (`operativeDecision`)؛ التقييم قبل العملية (`preoperative`)؛ توثيق مناقشة الموافقة (`consentDocumented`)؛ ملاحظات المناقشة — وثيقة الموافقة الرسمية مستقلة (`consentNotes`)؛ وثيقة الموافقة الرسمية (`consentFile`)، `attachment`؛ تاريخ العملية (`operationDay`)؛ تفاصيل العملية المنفّذة (`performedProcedure`)؛ المتابعة بعد العملية (`postoperative`)؛ المضاعفات المسجّلة (`complications`)؛ حالة الجرح (`wound`)؛ موعد المراجعة القادمة (`nextReview`)؛ خطة المتابعة (`followUpPlan`)؛ سجل الإجراءات الجراحية (`surgicalLog`)، جدول متكرر بأعمدة التاريخ (`day`)، اسم العملية (`operation`)، نوع الإجراء (`kind`)، موضع التدخل (`site`)، الطعوم أو الأجهزة (`devices`)، نتائج المتابعة (`outcome`)، المضاعفات (`complications`).

#### الجراحة التجميلية والترميمية — `plasticReconstructiveSurgery` (surgical)
نوع الحالة (`caseType`).

**تقييم المنطقة**

المنطقة التشريحية (`area`)؛ الجهة (`areaSide`)؛ وصف المشكلة (`problem`)؛ الأبعاد والقياسات مع وحداتها (`dimensions`)؛ حالة الجلد (`skin`)؛ حالة الأنسجة (`tissue`)؛ العمليات السابقة (`priorOperations`)؛ الهدف من الإجراء (`goal`)؛ خريطة الجسم — موضع الإصابة أو الإجراء (`bodyMap`)، `body_map`.

**الصور الطبية الخاصة**

صور قبل الإجراء وبعده (`imagePair`)، `image_pair`؛ تاريخ الصورة قبل الإجراء (`beforeImageDay`)؛ تاريخ الصورة بعد الإجراء (`afterImageDay`)؛ تسجيل توثيق موافقة التصوير الطبي (`photoConsent`)؛ مرجع الموافقة وملاحظات الصور (`photoConsentNotes`).

**التقييم والإجراء الجراحي**

التقييم الجراحي (`surgicalAssessment`)؛ موضع المرض أو التدخل (`site`)؛ الجهة (`side`)؛ النتائج التخصصية (`specialtyFindings`)؛ الإجراء المقترح (`procedure`)؛ قرار العملية الموثّق (`operativeDecision`)؛ التقييم قبل العملية (`preoperative`)؛ توثيق مناقشة الموافقة (`consentDocumented`)؛ ملاحظات المناقشة — وثيقة الموافقة الرسمية مستقلة (`consentNotes`)؛ وثيقة الموافقة الرسمية (`consentFile`)، `attachment`؛ تاريخ العملية (`operationDay`)؛ تفاصيل العملية المنفّذة (`performedProcedure`)؛ المتابعة بعد العملية (`postoperative`)؛ المضاعفات المسجّلة (`complications`)؛ حالة الجرح (`wound`)؛ موعد المراجعة القادمة (`nextReview`)؛ خطة المتابعة (`followUpPlan`)؛ العمليات والإجراءات (`plasticOperations`)، جدول متكرر بأعمدة التاريخ (`day`)، نوع العملية (`kind`)، التقنية الجراحية (`technique`)، المواد أو الغرسات (`implants`)، تفاصيل الإجراء (`details`)، الملاحظات (`notes`).

**التئام الجروح والمتابعة**

التئام الجروح (`healing`)؛ التورم (`swelling`)؛ الندبات (`scars`)؛ النتيجة المسجّلة (`outcome`).

#### جراحة الجهاز الهضمي والسمنة — `gastrointestinalBariatricSurgery` (surgical)
نوع الحالة (`caseType`).

**التاريخ الهضمي**

ألم البطن (`abdominalPain`)؛ الغثيان والقيء (`nauseaVomiting`)؛ الارتجاع (`reflux`)؛ صعوبة البلع (`dysphagia`)؛ اضطرابات الإخراج (`bowelChanges`)؛ النزف الهضمي (`giBleeding`)؛ فقدان الوزن (`weightLoss`)؛ العمليات البطنية السابقة (`priorAbdominal`).

**الفحص الجراحي**

فحص البطن (`abdominalExam`)؛ موضع الألم (`painSite`)؛ الكتل (`masses`)؛ الفتق (`hernia`)؛ الندبات الجراحية (`surgicalScars`)؛ العلامات السريرية الأخرى (`otherSigns`)؛ الفحوص الهضمية (`giResults`)، جدول متكرر بأعمدة التاريخ (`day`)، الفحص (`test`)، وصف النتيجة (`result`)، مرجع الطلب أو الجهة المنفذة (`source`)؛ مرفق — الفحوص الهضمية (`giResultsFile`)، `attachment`.

**التقييم والإجراء الجراحي**

التقييم الجراحي (`surgicalAssessment`)؛ موضع المرض أو التدخل (`site`)؛ الجهة (`side`)؛ النتائج التخصصية (`specialtyFindings`)؛ الإجراء المقترح (`procedure`)؛ قرار العملية الموثّق (`operativeDecision`)؛ التقييم قبل العملية (`preoperative`)؛ توثيق مناقشة الموافقة (`consentDocumented`)؛ ملاحظات المناقشة — وثيقة الموافقة الرسمية مستقلة (`consentNotes`)؛ وثيقة الموافقة الرسمية (`consentFile`)، `attachment`؛ تاريخ العملية (`operationDay`)؛ تفاصيل العملية المنفّذة (`performedProcedure`)؛ المتابعة بعد العملية (`postoperative`)؛ المضاعفات المسجّلة (`complications`)؛ حالة الجرح (`wound`)؛ موعد المراجعة القادمة (`nextReview`)؛ خطة المتابعة (`followUpPlan`).

**تقييم جراحة السمنة والقياسات**

محيط الخصر (`waist`، cm)؛ محيط الورك (`hip`، cm)؛ نسبة الدهون المسجّلة (`bodyFat`، %)؛ الكتلة العضلية المسجّلة (`muscleMass`، kg / %)؛ أعلى وزن مسجّل (`highestWeight`، kg)؛ محاولات إنقاص الوزن السابقة (`weightAttempts`)؛ الأمراض المصاحبة (`comorbidities`)؛ التقييم الغذائي (`nutritionReview`)؛ التقييمات السابقة للعملية (`preopReviews`)؛ العملية التي اختارها الطبيب (`selectedProcedure`)؛ المتابعة بعد العملية (`bariatricFollowUp`)، جدول متكرر بأعمدة التاريخ (`day`)، الوزن (`weight`، kg)، BMI المسجّل (`bmi`، kg/m²)، التغيّر المسجّل في الوزن مع وحدته (`weightChange`)، الحالة الغذائية (`nutrition`)، المكملات المسجّلة (`supplements`)، الأعراض والمضاعفات (`symptoms`)، الملاحظات (`notes`).
