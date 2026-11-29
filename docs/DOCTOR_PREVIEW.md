# Doctor workspace design preview

Path: `/doctor-preview`. Sign in as an existing platform administrator (for example the separately initialized synthetic `hasn` account), then choose **معاينة واجهة الطبيب / Preview doctor workspace** from Platform Admin. No new doctor account, credential or role was created by this increment.

This is an explicitly labeled, synthetic-only UI preview, not a clinical module. It displays a three-record fictional queue, sample schedule, selected sample profile, visit/history/vitals tabs and planned visit actions. Search, waiting-only filtering, sample selection and Arabic/English direction switching work locally. No clinical API is called and no diagnosis, prescription, note or medical record is created or saved. Future clinical actions are visibly disabled. Do not replace these fixtures with real patient information.

The server checks the existing revocable session against `/api/auth/me` on each page request and requires platformAdmin=true. Anonymous, expired or ordinary-user sessions redirect to sign-in; browser menu hiding is not the access check. This preview grants no tenant memberships or medical permissions. Real doctor access and operational records remain separate future work.

The preview uses responsive layout, keyboard-focusable controls, labeled tabs and search, and waits for client hydration before enabling interactions. The only date context uses Asia/Baghdad. All displayed clinical values are fictional and labeled accordingly.

Verified: production build and strict type checking passed; four desktop/mobile browser tests passed, covering denied anonymous/ordinary access, admin entry, selecting a synthetic profile, vitals tab, disabled prescriptions, English/LTR switching, mobile overflow and no medical writes.

To rerun those browser tests against the prepared Codex synthetic review runtime:

```sh
CHROMIUM_PATH=/usr/bin/chromium node --env-file=.env.local node_modules/@playwright/test/cli.js test tests/e2e/doctor-preview.spec.ts
```

The fixture database must end in `_test` or `_demo` and must be the same isolated database used by the running API. Test-created admin/ordinary accounts and their sessions are cleaned up after the run. Production hosting and live Codespaces deployment are not claimed by these checks.
