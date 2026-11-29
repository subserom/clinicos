# ClinicOS secretary invitations from clinic settings

Review branch: `feat/clinicos-finalization`, after `ed1e4ad`.

ClinicOS staff managers can now open **الإعدادات ← إضافة سكرتير**. Enter the
secretary's username, explicitly select the permitted clinics (current clinic is
selected initially), then choose **إنشاء دعوة سكرتير**. The role is fixed to the
existing `receptionist` system role; clinical/form/prescription/order-management
grants are refused by the UI sanity check. No generic management-page redirect
is needed, and no role is created or elevated.

The secretary completes their name/password and accepts the one-use invitation
from `/join` in their own browser/session. Existing accounts can use the ClinicOS
login invitation mode and **لدي حساب مسبقاً**. The issued token stays only in
component memory, with its bound username/clinic names; it is never put in a URL,
stored in localStorage, or sent automatically to another person. It expires in
seven days. Copy it before refreshing the owner's page. Existing server storage
retains its digest only. Password policy stays **4–12**.

## Implementation and preserved authorization

- `apps/web/app/clinic/secretary-settings.tsx`: separate loading/error/retry,
  branch choices, bounded username validation, invitation/copy and joining help.
- `apps/web/app/clinic/settings.tsx`: mounts the panel only for ClinicOS accounts
  with `staff.manage`; ClinicOS+ keeps its existing team UI.
- Reuses GET organization `roles`/`branches` and POST `invitations`, with the
  existing server membership/staff-management/organization-wide authorization,
  role privilege ceiling, tenant/branch checks, Origin/CSRF and audit.
- Sends `organizationWide:false` and only explicitly selected branch IDs. Empty
  selection prevents submission. Inactive clinics are omitted from choices.
- Reuses the existing signup/login/invitation-consumption and clinical permission
  checks. Registration, patient bookings and queue remain available to reception;
  visits/diagnoses/prescriptions/results and other branches stay server-protected.
- No backend, contract, password, dependency, data or migration changes. Existing
  visits, users, subscriptions, receipts and pairing features are unchanged.

## Update and run in the existing Codespace

Stop an existing development runner with Ctrl+C, then from `/workspaces/clinicos`
run these commands individually, waiting for each to finish:

```bash
git fetch origin
git switch feat/clinicos-finalization
git pull --ff-only origin feat/clinicos-finalization
npm ci
npm run demo:setup
npm run dev
```

`demo:setup` prepares existing local development settings, starts PostgreSQL,
generates Prisma and applies all pending canonical migrations without resetting
the database or account passwords. No additional `demo:admin` is needed for an
existing account. Keep the `npm run dev` terminal running and open port **3000**
from the Codespace Ports panel. Use the current Codespace port URL, rather than
an old copied URL. The API and database remain behind the existing configuration.

## Verification

Actual targeted check results and masked review images are appended after the
final run. The new browser journey creates only synthetic owner/secretary data,
uses separate sessions, checks explicit clinic choice, accepts the real invitation,
and verifies both UI and server clinical/staff/foreign-branch denial. It respects
the existing clinic chooser even when a scoped secretary has one permitted site.
No production merge/deployment.

Final targeted verification after the final application change:

| Check                                           | Actual result                                                  |
| ----------------------------------------------- | -------------------------------------------------------------- |
| Existing foundation/invitation/permission suite | **15 passed, 0 failed**.                                       |
| Affected Playwright journeys                    | **13 passed, 0 failed**, 49.6s: 6 desktop, 6 mobile, 1 tablet. |
| Typecheck                                       | API, web and tools passed.                                     |
| Production builds                               | API and Next.js passed.                                        |
| Database changes                                | None; no migration required for this UI.                       |

The three-size new journey creates the invitation through ClinicOS settings,
uses a separate browser to join, verifies the exact receptionist membership and
explicit branch scope, and checks clinical/foreign-branch/staff-management APIs
return 403. Existing clinic selection/splitting, owner invitations/suspension and
secretary registration/doctor completion regressions passed. No full project
unit/E2E rerun is claimed for this small UI addition.

Initial new-test fixtures were adjusted to select the intended clinic in the
existing chooser and open the collapsed mobile/tablet menu. Application clinic
selection and permission behavior were retained. Source only changed by adding
the settings component; no backend workaround was introduced.

Evidence: [review directory](review/clinic-secretary/). Invitation tokens are
masked in all 12 review images; temporary screenshot-only fixed-chrome hiding
does not change runtime styles. Desktop light reviewed manually.

- [Desktop light](review/clinic-secretary/desktop-secretary-settings-light.png)
- [Desktop dark](review/clinic-secretary/desktop-secretary-settings-dark.png)
- [Mobile light](review/clinic-secretary/mobile-secretary-settings-light.png)
- [Mobile dark](review/clinic-secretary/mobile-secretary-settings-dark.png)
- [Tablet light](review/clinic-secretary/tablet-secretary-settings-light.png)

Remaining theme images cover glass/dark-glass on all three sizes. Changed files:
`secretary-settings.tsx`, its mount in `settings.tsx`, the new browser journey,
tablet test selection, README, this document and review evidence. No existing page,
component, icon, data or historical documentation was removed.
