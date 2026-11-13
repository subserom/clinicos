# Dynamic Doctor Workspace

Current fifth increment: [structured prescriptions and clinical orders](CLINICAL_DOCUMENTS.md). The historical deferral statements below describe the preceding increment; prescriptions/orders now run inside the same ClinicOS workspace.

Built on `c2b0402` on `feat/clinicos-finalization`, within the existing ClinicOS application. The existing engine API, typed renderer, branch authorization, UI components and theme tokens are reused.

## Visit workflow and preserved behavior

The patient identity banner retains name, age, file number and allergy warning, and adds phone/sex. Doctor/date/record status remain outside the customizable schema. A scoped patient-context panel shows total visits, paginated history (10/page), queue sequence and waiting minutes (arrival to start, or now before starting). Opening historical visits uses a read-only dialog inside the workspace; it never changes the current draft. The last-completed-visit shortcut remains.

General clinical fields, current text prescription, follow-up scheduling on completion, consumables, stock deduction, fees/payments, printed prescription, completed-visit corrections, current queue and collapse controls remain in place. Custom forms reuse the existing renderer. Prescription/follow-up bindings are displayed once through the existing controls below the form; templates without these bindings still retain those existing Visit capabilities. Hiding a template field does not remove original Visit columns or the current prescription/follow-up actions.

The action row focuses prescription/follow-up inputs; explicit draft save also asks the custom form to save. Completion is blocked while pending/loading/error/conflict state remains. After completion, Next Patient starts the next arrived patient with a currently allowed personal preferred assignment, falling back to the general form when unset/withdrawn. Server start authorization and atomic queue rules still apply. Structured prescriptions and lab/imaging orders remain deferred to step five; no dummy order flow was added.

## Saving and recovery

`forms/use-form-draft.ts` owns the custom answer save lifecycle separately from the editor. It debounces by 900 ms, serializes writes, pins both answer revision and Visit version, and tracks edits arriving during a request. Confirming an older in-flight payload never marks newer edits saved; a following save drains them without remounting the form or losing input focus. Material/prescription autosaves and custom-form writes interlock to avoid replacing each other's legacy-bound answers.

Arabic states distinguish loading, pending, saving, saved, failed, and version conflict. Failure retains the local inputs and exposes Retry. A 409 shows the saved server form for comparison and disables further writing until the doctor explicitly confirms loading the server version. It never automatically rebases divergent answers over another tab. If a response was lost after commit, retry can recognize an identical complete server answer set and acknowledge it rather than presenting a false conflict. Nested values are compared structurally, not by key order.

Refresh reads the last server-confirmed draft through the existing authenticated API. Pending changes trigger the browser's before-unload warning and block internal visit navigation/completion. A nonclinical sessionStorage marker records only that unconfirmed changes existed; after refresh it warns that the confirmed server revision was restored. No answers, clinical notes, session tokens or passwords are persisted in localStorage/sessionStorage. **This is not an offline database**: ignoring the browser warning and force-closing/reloading can discard unsent changes. Server-unconfirmed edits cannot be promised to survive forced browser termination. Offline/background sync and encrypted-device storage are outside this step.

## Template management

Settings shows template management only with `clinical.manage` + `forms.view`; edit/publish/use controls independently follow their existing permissions. A forms-authorized clinician can reach that section without receiving clinic-settings editing rights. Reception users never load this component or any clinical form/history API.

A clinic owner can clone a published base, create a new draft from a published clinic version, add typed fields through safe controls, change labels/options/measurement units, hide optional fields, mark required fields, reorder fields or entire note-led sections with their contents, preview through the actual renderer, save a draft, and publish a new version. Draft optimistic revisions remain authoritative. Published/built-in definitions remain immutable. Hidden is an optional schema flag, so old snapshots are unchanged; the server rejects required+hidden fields. Patient, doctor, visit date and record status are fixed outside the designer.

Publishing does not change existing assignments or old visits. The separate “save preferred and activate for me” action pins the published version for the current clinician and stores that choice per user/branch; existing active personal assignment is reused. The queue picker resolves only available assignments and never silently chooses a revoked or another doctor's template. The v1 designer creates a safe default column for repeating tables and fixed vital/widget registries; arbitrary JavaScript/HTML/schema-code editors are not provided.

## API and additive migration

Within `/api/organizations/:org/clinic/:branch`:

- GET `medical-forms/preference`: current user's branch preference; requires clinical + forms.view.
- PATCH `medical-forms/preference` with `{assignmentId: UUID | null}`: current user's preference, requiring clinical + forms.use and current assignment authorization.
- GET `visits/:id/patient-history?page=1`: clinical permission and exact tenant/branch/visit scope; total and 10 visit metadata rows/page. Details continue to use existing Visit/form APIs.

`202611140001_doctor_workspace` adds only `MedicalFormPreference`, with user/branch primary key, user FK and composite tenant/branch/assignment FKs. No Visit, patient, payment, prescription, published definition or existing answer data is moved/deleted. Existing owner export includes scoped preferences. Canonical migration runner/checksums remain in use. Password policy remains 4–12. No production deployment or automatic merge.

## Files

- Existing integrations: `apps/api/src/medical-forms.ts`, `apps/api/src/workspace-tools.ts`, `packages/contracts/src/medical-forms.ts`, `prisma/schema.prisma`.
- Shared components: `apps/web/app/clinic/forms/{renderer,picker,template-manager}.tsx`, `forms/{use-form-draft,template-tools}.ts`, `clinic/{patient-context,visit-history-dialog}.tsx`, `clinic/visit-actions.ts`.
- Existing shell/editor/settings integrations: `apps/web/app/clinic/{workspace,visit-editor,settings,shared}.tsx`.
- Additive migration above; tests: `doctor-workspace-components.test.ts`, `medical-forms.test.ts`, `e2e/{dynamic-workspace,medical-forms,clinic-workflows}.spec.ts`.
- Documentation: this guide and the engine guide's current-workspace link. No theme/font/icon files, password policy or dependency lockfiles changed.

## Verification

Verified 2026-11-13 on synthetic local development/test databases:

| Check | Result |
| --- | --- |
| Prisma generate | Passed, 6.19.3 |
| Canonical dev/test migrations and checksum rerun | Passed; no existing data rewritten |
| Unit/integration/component suite | **183 passed, 0 failed**, 22 files |
| TypeScript API/web/tools | Passed |
| API build and Next.js optimized build | Passed |
| Full browser regression pass | **51 passed, 1 failed** of 52; the failure was the old `تعذّر الحفظ` text expectation after the requested status became `فشل الحفظ` |
| Corrected regression case | Desktop clinical workflow rerun **1 passed, 0 failed**, preserving all its assertions except that text update |
| Final built-bundle browser verification | **6 passed, 0 failed**: legacy doctor/secretary workflow, typed engine workflow and dynamic workspace workflow, each on desktop/mobile |
| Final coverage across runs | All **52 distinct browser cases passed** after correction; reruns are not additional distinct tests |
| Review images | 9 PNGs: four themes × desktop/mobile plus tablet; synthetic data only |
| `git diff --check` | Passed |

Final browser assertions also cover cloning, adding/requiring/hiding/reordering a field, saving/publishing another version, reusing the personal assignment, preview/favorite selection, autosave, a failed network request with retained inputs, cancelling refresh's before-unload warning, retry, typing during an in-flight save without losing focus, lost acknowledgement after a real server commit, actual two-tab version conflict and server comparison, confirmed-draft restoration after reload, legacy prescription/print/completion, and Next Patient using the preferred custom form.

No open blocking failure remains in the tested flows. A pre-existing pg/Prisma concurrent-query deprecation warning remains; no dependency upgrade was introduced to address it in this UI step. Tablet checks use a Chromium resized viewport, and mobile uses Chromium device emulation, not physical iOS hardware. All fixtures and local PostgreSQL databases are synthetic-only. Browser snapshots cover light/dark/glass/glass-dark at desktop and mobile, plus tablet overflow/screenshot checks. Existing secretary/privacy, clinical, finance, clinic-selection, waiting display and other product regression cases remain in the suite.
