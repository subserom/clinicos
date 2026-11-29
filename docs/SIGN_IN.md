# ClinicOS sign-in screen

The latest system-aware login, owner interface, themes and updated routes are documented in [PLATFORM_MANAGEMENT.md](PLATFORM_MANAGEMENT.md). The remaining notes describe the earlier sign-in redesign.

The Arabic-first screen follows the supplied visual reference: warm off-white background, ClinicOS logo, mint queue-ticket illustration, username/password fields, password visibility control and a green sign-in button. The illustration is decorative SVG; its ticket numbers are not live queue data. On narrow screens the form takes priority and the illustration is hidden. English is available from the footer.

Routes:

- `/`: public system selector, the first screen when opening the application. ClinicOS leads to `/login`; ClinicOS+, PharmaOS and LabOS are clearly marked as in preparation. Their buttons open an explanation rather than a working product.
- `/login`: the sign-in component and authenticated foundation workspace. Existing role-based landing and the operational doctor workspace at `/clinic` are preserved. Returning to organization administration from `/clinic` or `/doctor-preview` now goes here.
- `/welcome`: an alias of the public system selector for existing links. “العودة للرئيسية” on the sign-in screen opens `/`.
- `/join`: invited staff account creation and invitation acceptance. Existing users can accept an invitation from their authenticated workspace.

“نسيت كلمة المرور؟” opens an accessible help dialog explaining how to contact the account administrator. **Automatic password recovery is not implemented**; the screen does not claim to send a reset message. The dialog supports Escape, keyboard focus containment and focus restoration.

The Cairo Arabic variable font is served locally through `next/font/local`; no browser request to a third-party font service is needed. Its SIL Open Font License is included beside the WOFF2 asset in `apps/web/app/components/auth/fonts/`.

## Account provisioning and authorization

Only a platform administrator provisions a new clinic/customer and its first account using `POST /api/platform/clients`. The new account receives tenant-owner access, never platform-admin privileges. The old public `POST /api/auth/register` endpoint always returns `403 SELF_REGISTRATION_DISABLED`. `POST /api/organizations` also requires the explicit platform-admin flag, so a staff signup cannot bypass the provisioning policy.

Staff signup alone grants no organization access. Invitations retain username binding, expiry, single-use consumption and tenant/branch permission checks. The internal registration service remains available for controlled integration-test setup; it is not reachable through the disabled public registration endpoint.

Sign-in still uses the existing API, salted password hashes, revocable HttpOnly sessions, exact-origin checks, CSRF header and throttling. Existing accounts and passwords are not reset. Temporary developer access retains its separate development-only safeguards. There are no schema migrations, new packages or production configuration changes for this screen.

## Updating a running private Codespace

Stop the running development server with Ctrl+C, then run these commands separately from the repository root:

```sh
git pull --ff-only origin feat/clinic-workflows
npm run dev
```

Refresh the existing forwarded port 3000 URL. Keep its visibility **Private**. Existing database configuration and accounts are reused; do not recreate the administrator or reset the database to apply this interface change.

## Verification

The account-provisioning integration tests cover blocked anonymous registration, no account creation on rejection, blocked organization creation by staff/owners, and administrator provisioning with normal client privileges. Browser tests cover actual credential authentication, HttpOnly sessions, both languages, password visibility, error messages, the help dialog, back navigation and narrow-screen overflow. Existing tenant, staff, administrator and clinical browser workflows remain part of the regression suite.

Validated in the managed development environment: 88 unit/API tests across 13 files passed, all 22 desktop/mobile browser tests passed, strict TypeScript checks passed, and both API and Next.js production builds passed. All test records used isolated synthetic databases. The actual user Codespace requires the pull/restart steps above to receive these changes.

## System selector

The initial system selector follows the supplied four-card reference, ordered right-to-left: ClinicOS, ClinicOS+, PharmaOS, LabOS. It uses the same locally served Arabic font as sign-in, with four columns on desktop, two on tablets and one on phones. Keyboard-accessible dialogs explain products that are not ready and restore focus to their buttons when closed. Selecting ClinicOS with an existing valid session reuses that session; the public home never renders organization or patient data. No medical modules, subscription controls or new authorization rules were added.
