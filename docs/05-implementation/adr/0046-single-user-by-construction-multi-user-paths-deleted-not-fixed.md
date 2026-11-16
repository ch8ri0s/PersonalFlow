# ADR-0046: PersonalFLOW is single-user by construction; uncalled multi-user code is deleted, not fixed

**Status:** Accepted
**Date:** 2026-10-16
**PR:** #972

## Context

The deferred-work ledger flagged four defects in user-scoped code (DW-268 to DW-271):

- `deleteSetting`, `setSetting`, preferences and the GDPR consent upserts look rows up by a `user_id` that `EntityQueryBuilder` drops, because `user_id` is not in `ALLOWED_JSON_PATHS`.
- `UserService.deleteUser` revoked sessions through the same unscoped lookups.
- `deleteUserData` discarded every `deleteEntity` `ServiceResult`, so it reported success even when a delete failed.

Repairing all of this would mean building real per-user isolation across settings, preferences, consent and sessions.

Investigation showed that a second User cannot exist:

- `UserService` is built in one place (`CoreServiceRegistry`). At startup, `initializeDefaultAdminUser` creates `admin` only when no User exists.
- `UserService.createUser` runs `checkUserExists` → `findUserByUsername`. That function filters on `username`, which is also missing from the allowlist, so the builder drops the filter. The lookup returns *any* User, and `createUser` refuses whenever one exists.
- `userSessionManager.findOrCreateUser` always falls back to the existing User.
- Nothing in the renderer, MCP or plugins creates a `User` entity.
- `deleteUser` and the session-listing and revoke paths had no caller and no IPC channel.

## Decision

1. **PersonalFLOW has exactly one User.** `user_id` on `Setting`, `Preference`, `Consent` and `Session` rows records attribution. It is **not** an isolation boundary, and code may not rely on it to keep users apart.
2. **Multi-user code with no caller is deleted, not fixed.** This PR removes:
   - `UserService.deleteUser` and `helpers/UserCRUDHelper.deleteUserAccount`;
   - `getUserSessions` and `revokeAllUserSessions`, on both `UserService` and `UserSessionService`;
   - `helpers/UserSessionHelper.filterActiveSessions`.

   `UserSessionService.deleteSession` stays because `validateSession` uses it.
3. **The unscoped `user_id` upserts stay as they are.** These are in `AppSettingsService.setSetting` and `deleteSetting`, `UserPreferencesService.setPreferences`, and `GdprConsentService.recordConsent` and `revokeConsent`. With one User, every row they can match belongs to that User or is an unattributed default.
4. **`SettingsServiceFacade.deleteUserData` is kept** as the scoped erasure primitive chosen under DW-180. It is now **fail-closed**: every `deleteEntity` result is checked. If any soft-delete fails or resolves to nothing, the call fails and stops before the next entity type, the same way a failed query already does.

## Consequences

- `UserService` and `UserSessionService` have a smaller public surface. There is no account-deletion capability. The `'user:delete'` entry in `securityConfig.auditSensitiveChannels` has no handler behind it.
- **The single-user invariant has no explicit guard.** It holds only because the `username` filter is dropped. Allowlisting `username` (or `user_id`) on its own would let `createUser` create a second User. Every unscoped `user_id` read, upsert and delete would then silently cross users while still reporting success. Fixing the `username` filter therefore has to ship together with the full scoping work below, never ahead of it.
- If multi-user support is ever wanted, these are the prerequisites (recorded in DW-268 and DW-271):
  - allowlist `user_id`, or scope rows in memory the way `deleteUserData` does;
  - make each upsert and delete look its row up by `(key, category or consent_type, user_id)` with `strict_properties`;
  - stop the update path from carrying another owner's `properties.user_id` forward;
  - backfill `user_id` on existing rows;
  - then fix the `username` filter so a second User can exist.
- `deleteUserData` now has no production caller. It remains the only production user of the builder's `strict_properties` option. Whether to keep it or delete it is an open owner decision. Deleting it would also remove its unit and `node-db` integration tests, and would leave `strict_properties` without a production user.
- Future deferred-work items about multi-user or `user_id` scoping in code with no caller should be closed by deleting the code, not by fixing it.

## Alternatives considered

- **Build real per-user isolation now** (allowlist `user_id`, scoped lookups, backfill): rejected. No second User can exist and nothing in the product consumes per-user isolation, so it would add migration and regression risk for no user-visible benefit.
- **Keep the account-deletion path and fix it** (check results, scope the session revoke): rejected. It had no caller, no IPC channel and no planned consumer in any planning artifact or spec, and fixing it would leave maintained surface that nothing exercises.
- **Delete `deleteUserData` too**, applying the rule all the way: deferred to the owner. It implements the scoped erasure DW-180 asked for and has real-SQLite test coverage.
