# Unified systems and platform-owner management

All changes stay in the existing Next.js/NestJS/PostgreSQL application on `feat/clinic-workflows`. No infrastructure, production secrets, public port, automatic merge or deployment is introduced.

## Routes and boundaries

- `/`: public system selector in RTL order ClinicOS, ClinicOS+, PharmaOS, LabOS.
- `/login?system=...`: selected system name and shared icon, username/password, and LabOS specialty selection inside the same form. `/welcome` remains an alias of the selector.
- `/owner`: server-checked platform-owner dashboard; every associated API action independently requires an authenticated active account with the explicit `platformAdmin` flag. Platform ownership does not grant clinical membership or permissions.
- `/workspace`: the existing organization/team/branch workspace. Existing clinical administration links now point here, rather than the sign-in route. Old bookmarks to `/login` resolve through authentication to the appropriate interface.
- `/systems/[system]`: server-verified system/specialty access. ClinicOS and ClinicOS+ reuse the existing authorized clinical workspace at `/clinic`, including its branch scoping. PharmaOS and LabOS show a clear authenticated “workspace in preparation” screen; no pharmacy, laboratory-results or diagnostic modules are invented.
- `/join` and `/doctor-preview` retain invited staff joining and the owner-only synthetic doctor preview respectively.

The system selector never fetches patient or financial clinical information. The owner dashboard reads administrative metadata, platform subscription periods and platform receipts. Clinical financial records remain in the original clinic tables and APIs.

## Shared identity

The existing **Cairo** Arabic variable font from the system selector is now applied at the root layout; its local WOFF2 and original OFL license are reused. `design.css` defines the warm light and green dark palettes, text/status colors, controls, cards, dialogs, tables, radii and shadows. Existing CSS consumes these tokens. All four product icons come from `components/ui/system-icon.tsx`: medical cross, medical building, capsule and laboratory flask. General action icons continue to use Lucide.

A single global theme control supports light/dark/device. The choice is saved to `clinicos-theme` in localStorage, applied before initial rendering, and follows device changes when set to system. It is independent of accounts and does not contain secrets.

## Persistent data and migration

`202611080001_platform_management` is additive:

- User: active state, forced temporary-password change flag, last successful login time.
- Organization: system, governorate, phone, manual access flag, enabled LabOS specialties. Existing medical-complex records are mapped to ClinicOS+; other existing organizations retain ClinicOS.
- Membership: allowed LabOS specialties.
- New tables: `PlatformPeriod`, `PlatformReceipt`, `PlatformEvent`, `PlatformConfig`. Foreign keys preserve entity and period references. Platform events, periods and receipts are append-only via database triggers.

`202611080002_open_period_renewal` adds the append-only `PlatformPeriodEnd` table for closing unlimited free periods during renewal while retaining the original immutable snapshot.

No existing user, organization, patient, clinical payment, clinical expense or audit record is deleted or reset. Existing organizations without platform periods continue to use the existing workspace; once periods are configured, current subscription validity is checked on access in addition to the independent manual flag. Account suspension affects that user and revokes their sessions. Manual organization suspension affects the whole entity. Neither is changed by renewal or payment.

Apply using the canonical project commands, without recreating accounts:

```sh
npm run db:generate
npm run db:migrate
npm run dev
```

Do not use `prisma migrate deploy/dev/db push`, or edit already-applied SQL.

## Subscription and payment rules

The same period form is used for the first subscription and renewal: free, weekly, monthly, yearly or custom days, plus an independent trial flag. Trial duration and expiry-warning days are configurable. Free can be unlimited or have an explicit end; free price and paid amount must be zero. Other prices are independent of duration and copied from the selected plan as a default, editable for that period. The form previews start/end, price, paid and remaining before submission.

All dates are real ISO calendar dates, interpreted/displayed in Baghdad. Amounts are whole Iraqi dinars, bounded integers. Periods include both start and end dates; monthly/yearly ends use calendar arithmetic. Period overlap and overpayment are rejected. Renewal suggests the day after the latest active/future period end, or today after expiry. An unlimited free period suggests today, or the day after its start if it just began. Renewal explicitly closes that open period on the day before the reviewed new start, using a separate append-only end record. Its original snapshot is never rewritten. Other overlapping periods are rejected.

Renewal does not imply a receipt. Initial/renewal forms can record an explicit received amount; additional partial receipts have their own action, receipt date, method and period reference. Receipt dates cannot be in the future. Monthly collections use receipt dates, not subscription start/renewal dates. Historical plan names/prices and receipts are snapshots and remain unchanged when plan configuration changes.

Organization row locks serialize period/payment writes. A unique request key deduplicates identical payment resubmissions; reusing a key with different data is rejected. The browser preserves the key after a failed request and blocks duplicate in-flight submissions.

## Credentials, specialties and sessions

Only administrative account metadata is returned in lists. Supplying no account password generates a random temporary password returned once in the creating/reset response, then discarded when its dialog closes. Only a salted scrypt hash is stored. Forced change blocks protected actions until the existing current-password change endpoint succeeds; changing the password revokes all sessions. Credentials are never written to audit before/after fields.

LabOS checks both enabled organization specialties and the membership's granted scopes on login and direct workspace access. Enabling a specialty for an organization does not automatically grant it to existing users. Removing one intersects existing membership grants, so stale permission cannot remain active.

The owner can inspect session creation/expiry and current-session designation, revoke every other session while retaining the current one, and change their own password with current/new/confirmation fields. Session tokens are not exposed by the session list. Device names/IP tracking are not added; non-current sessions are labeled “another session”.

## Removed and retained code

Removed after reference checks:

- `components/platform-clients.tsx`: superseded by the owner entity/account/subscription interface.
- Old platform/client JSX and platform fetching/state in `components/application.tsx`; the ordinary tenant workspace is preserved.
- Old public auth/story/tab/developer-login and client-form global CSS, obsolete welcome-page CSS, and system-home placeholder dialogs/styles.
- Duplicate hospital/flask icon implementations: replaced by the shared system icon component.

Retained compatibility APIs `/api/platform/clients` and `/api/platform/organizations` remain owner-guarded for existing integrations; the new interface uses `/api/platform/entities`. Historical SQL migrations, audit records and clinical modules are retained.

## Verification

API integration coverage includes all four authorized system logins; non-owner platform denial; denied and granted LabOS scopes; every subscription duration, free/unlimited and trial; date validation; partial payment replay/concurrency and overpayment; preserved manual suspension after renewal; forced password change; suspension/reactivation; session revocation and secret-free audit records. Browser coverage includes existing clinical/team workflows, new owner entity/renewal/payment flows, system selection and LabOS rejection, theme persistence/device preference, and RTL desktop/mobile screenshots.

This is still development software. PharmaOS and LabOS operational workspaces remain explicitly in preparation. No real clinical data or paid hosting was used in validation.
