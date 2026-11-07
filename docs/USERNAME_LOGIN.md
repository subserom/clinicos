# Username/password interface

Regular sign-in, administrator-provisioned accounts, staff invitations and staff lists use **username**, not email. Customers are created by the platform administrator; public customer self-registration is disabled. Invited staff can join at `/join` and gain workspace access only after a valid invitation is accepted. See [the current sign-in screen](SIGN_IN.md). Usernames are case-insensitive ASCII letters/digits with dots, underscores or hyphens (3–64 characters). Passwords accept **4–12 characters** on both API and browser forms. Sessions, scrypt hashing, CSRF, rate limits and tenant permissions remain enforced.

## Requested synthetic admin

The local synthetic review database has administrator `hasn` with the password supplied privately by the user. It is a regular password-based platform administrator, not the temporary passwordless developer identity. No password is committed. Successful login opens Platform Admin directly.

To initialize that account in the **actual Codespace**, select this feature branch, point DATABASE_URL at an isolated database ending in `_demo`, and run:

```sh
npm run db:generate
npm run db:migrate
NODE_ENV=development npm run demo:admin
npm run dev
```

The administrator initializer prompts for a hidden password, creates/updates only `hasn` in the synthetic database, and revokes that account's previous sessions. It refuses production or non-demo databases. Keep port 3000 Private. This Codex workspace cannot initialize a different Codespace's database without authorized access to that environment.

## Preserved legacy records

The additive migration does not rename, delete or reset existing accounts, sessions or invitations. Legacy email fields become optional; existing values are retained. Older accounts have a nullable username until an operator assigns a unique username individually. Existing email-bound invitations still validate against matching legacy email identities; new invitations bind to usernames. No old invitations were expired by the migration.

Existing longer passwords are not changed automatically. An operator must arrange an authorized password reset to the new accepted range if those legacy accounts are needed through the new interface. Do not bulk-reset user passwords or silently promote legacy accounts.

The simple credentials requested for `hasn` are for the isolated synthetic demonstration only. No production database or real patient data was configured.

## Verification

50 unit/API tests and 6 desktop/mobile browser tests passed. Strict types and both builds passed. The requested synthetic admin was authenticated through the real browser UI and Platform Admin opened successfully. No password was committed. The migration leaves all old identities, invitations and sessions intact.
