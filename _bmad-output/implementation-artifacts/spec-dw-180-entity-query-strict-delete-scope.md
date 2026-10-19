---
title: 'DW-180: strict property filters for destructive queries; scope deleteUserData to the user'
type: 'bugfix'
created: '2026-10-16'
status: 'done'
baseline_revision: '0213e2b1be9b2bc6cc936a7bc3fb53e4a0060c7e'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
  - '{project-root}/tests/CLAUDE.md'
warnings: ['oversized']
deferred:
  - summary: >-
      Sibling destructive callers still filter on unallowlisted keys, so their deletes widen and they never adopted strict_properties.
    evidence: |-
      AppSettingsService.deleteSetting (:369-389) queries {key, user_id}, drops user_id, and deletes the newest row with that key, which can belong to any user or be the global row. It is reachable over IPC through kg:settings:delete (settingsHandlers.ts:206-216).
      UserSessionService.getUserSessions (:217-226) filters on {user_id, is_active} and deleteSession (:180-201) on {session_token}, so revokeAllUserSessions, the first step of UserService.deleteUser, revokes every user's sessions. This path is latent: nothing calls deleteUser.
      The LinkedIn disconnect (linkedinHandlers.ts:172-180) and the Gmail fallback disconnect (gmailHandlers.ts:392-403) drop integration_id. Today this is harmless: nothing writes the 'integration_tokens' category, and the Gmail branch is documented as unreachable.
      Setting strict_properties on any of these makes them throw, because user_id is not allowlisted. Each site needs its own scoped rework, in the style of deleteUserData.
    location: >-
      src/services/kg/settings/appSettings/AppSettingsService.ts:369
    severity: medium
  - summary: >-
      The account-deletion flow ignores deleteUserData's ServiceResult, so the new fail-closed outcomes do not stop the User entity from being deleted.
    evidence: |-
      deleteUserAccount (UserCRUDHelper.ts:88) awaits deleteUserData(userId) and drops the result. It then runs deleteEntity(userId), and UserService.deleteUser reports success. The pattern predates this change, and the old deleteUserData nearly always reported success anyway. The path is latent: nothing in src calls deleteUser.
    location: >-
      src/services/kg/helpers/UserCRUDHelper.ts:88
    severity: medium
  - summary: >-
      deleteUserData ignores each deleteEntity ServiceResult, so a failed soft-delete still reports a successful erasure.
    evidence: |-
      deleteUserEntitiesOfType (SettingsServiceFacade.ts, the deleteEntity loop) awaits deleteEntity without checking result.success. The old three-block implementation did the same; the rewrite kept it.
    location: >-
      src/services/kg/settings/SettingsServiceFacade.ts:336
    severity: medium
  - summary: >-
      The setSetting, setPreferences, recordConsent and revokeConsent upserts look rows up by the dropped user_id key, so one user's write overwrites another user's row and properties.user_id does not reliably identify the owner.
    evidence: |-
      AppSettingsService.setSetting (:126-196) updates entities[0] for {key}. It keeps the existing properties, including the other user's user_id, so erasing user A can soft-delete a row holding user B's value. The same lookup shape appears in UserPreferencesService (:124-129), GdprConsentService.recordConsent (:60-65) and revokeConsent (:196-224).
      The intent rules out changing these reads. That is why the node-db test seeds its rows through createEntity.
    location: >-
      src/services/kg/settings/appSettings/AppSettingsService.ts:126
    severity: medium
---

<intent-contract>

## Intent

**Problem:** `SettingsServiceFacade.deleteUserData` filters Setting/Preference/Consent rows on `properties.user_id`. `EntityQueryBuilder.appendPropertyConditions` drops that filter with a warning because `user_id` is not in `ALLOWED_JSON_PATHS`, so the GDPR erasure deletes every user's rows (#788). The bug is latent because `UserService.deleteUser` has no production entry point yet.

**Approach:** Add an opt-in `strict_properties` flag to `EntityQueryFilter`. When it is set, the builder throws on an unallowlisted property key instead of dropping it. `deleteUserData` queries each type with `strict_properties: true` and no unallowlisted key. It then deletes only the loaded rows whose `properties.user_id` exactly equals the requested user id. `user_id` is never added to the global allowlist.

## Boundaries & Constraints

**Always:** Reads without the flag keep the current warn-and-drop behavior. The flag works for both `buildEntityQuery` and `countEntities`, because both build the WHERE clause from the same filter. Rows without a `user_id` are not attributable to the user and are spared. `deleteUserData` fails closed: an empty or non-string user id, or a failed query, returns `success: false` and deletes nothing more.

**Never:** Do not add `user_id` to `ALLOWED_JSON_PATHS`. That would change reads in AppSettingsService, UserPreferencesService and GdprConsentService. Do not change those sub-services' read paths. Do not edit the deferred-work ledger. Do not change `deleteEntity` semantics.

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                                                                          | Expected Output / Behavior                                | Error Handling                                            |
| ------------------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------- |
| Strict, unknown key       | `buildEntityQuery({type:'Consent', properties:{user_id:'u'}, strict_properties:true})` | `success:false`, error names the key                      | ValidationError thrown in builder, wrapped by safeExecute |
| Strict count, unknown key | `countEntities({..., strict_properties:true})` with an unallowlisted key               | `success:false`                                           | same                                                      |
| Strict, allowlisted key   | `{type:'Consent', properties:{consent_type:'x'}, strict_properties:true}`              | Filters exactly like a non-strict call                    | none                                                      |
| Non-strict, unknown key   | Same unknown key, no flag                                                              | Key dropped with a warning, wider result (unchanged)      | none                                                      |
| Erase user A              | Rows for A, B, and rows with no `user_id`                                              | Only A's Setting/Preference/Consent rows are soft-deleted | none                                                      |
| Bad user id               | `deleteUserData('')`                                                                   | `success:false`, zero queries, zero deletes               | throw before querying                                     |
| Query fails               | `queryEntities` returns `success:false`                                                | `success:false`; nothing deleted for that type            | rethrow the query error                                   |

</intent-contract>

## Code Map

- `src/types/kg/entity.types.ts:125-154` -- `EntityQueryFilter`, the only declaration. Add `strict_properties?: boolean` here, not on `EntityQueryOptions`: `countEntities(filters)` never receives options, and `buildEntityQuery` re-calls `countEntities(filters)` at :182.
- `src/services/kg/query/EntityQueryBuilder.ts:284-317` -- `appendPropertyConditions`. The `!validateJsonPath(key)` branch (:292-297) warns and `continue`s. Throw there when `filters.strict_properties` is set. :30-84 holds `ALLOWED_JSON_PATHS`, which stays read-only. Errors thrown inside `buildWhereClause` are already turned into `success:false` by the `safeExecute` wrappers at :155 and :205.
- `src/utils/errors.ts:6` -- `ValidationError(message, details)`. Reuse it for the strict throw, with details `{ key }`.
- `src/services/kg/settings/SettingsServiceFacade.ts:268-327` -- `deleteUserData`. It has three copy-pasted query+delete blocks, and it passes a junk `{service, operation}` second argument as query options. `entityService` is typed `any` (:78). `extractEntities` (`./helpers/extractEntities`) returns `[]` on a failed result, which is why the query result must be checked before extracting.
- `src/services/kg/helpers/UserCRUDHelper.ts:78-92` -- the only caller, via `deleteUserAccount`. Read-only.
- `src/services/kg/settings/gdpr/GdprConsentService.ts:54-104` -- writes `user_id` into Consent properties. `src/services/kg/settings/appSettings/AppSettingsService.ts` and `.../preferences/UserPreferencesService.ts` do the same for Setting/Preference rows. Read-only: these define the row shape the scope matches.
- `tests/unit/services/kg/EntityQueryBuilder.consentFilter.test.ts` -- pattern for a builder test against real in-memory SQLite (`vi.unmock('better-sqlite3')`, hand-made `entities` table).
- `tests/integration/SettingsKGIntegration.test.ts:1-40` -- pattern for a `node-db` test: `KG_SCHEMA` plus `createEntityServiceFacade` / `createDatabaseWrapper` from `tests/helpers/facade-factory`, then `new SettingsService(dbService, entityService)`.
- `scripts/diff-coverage.cjs` -- the gate reads the UNIT lcov only, so the changed facade lines need a `tests/unit` test as well as the integration test.

## Tasks & Acceptance

**Execution:**

- `src/types/kg/entity.types.ts` -- add a documented `strict_properties?: boolean` to `EntityQueryFilter` -- an opt-in fail-closed mode for destructive and count-before-delete callers.
- `src/services/kg/query/EntityQueryBuilder.ts` -- in `appendPropertyConditions`, throw `ValidationError` naming the key when `filters.strict_properties` is set; keep warn-and-drop otherwise. Update the method JSDoc -- makes a dropped filter loud where widening would be destructive.
- `src/services/kg/settings/SettingsServiceFacade.ts` -- rewrite `deleteUserData` as a guard on the user id (a non-empty string), then a loop over `['Setting','Preference','Consent']` calling a private helper. The helper queries `{ type, strict_properties: true }`, throws if the result failed, and deletes only entities where `properties?.user_id === userId`. Document the reason (DW-180 / #788) -- fixes the cross-user erasure without a global allowlist change.
- `tests/unit/services/kg/EntityQueryBuilder.strictProperties.test.ts` -- new real-SQLite builder test covering the four builder rows of the I/O matrix.
- `tests/unit/services/kg/settings/SettingsServiceFacade.deleteUserData.test.ts` -- new unit test with a mocked `entityService`. It covers the query shape (strict flag, no `user_id` key), the exact-match scope, sparing rows with no `user_id`, the bad-user-id guard, and the failed-query path -- needed for diff coverage.
- `tests/integration/settings-delete-user-data-scope.test.ts` -- new `node-db` real-SQLite test. Seed Consent, Setting and Preference rows for user A, for user B, and with no `user_id`. Call `deleteUserData('user-a')` and assert that only A's rows are gone from `queryEntities`.

**Acceptance Criteria:**

- Given Consent rows for `user-a`, for `user-b`, and an integration Consent row with no `user_id` in a real SQLite KG, when `SettingsService.deleteUserData('user-a')` runs, then a later `queryEntities({type:'Consent'})` still returns the `user-b` row and the unattributed row, and no `user-a` row.
- Given the same seed for Setting and Preference rows, when `deleteUserData('user-a')` runs, then only `user-a`'s Setting and Preference rows are gone.
- Given any existing read caller passing an unallowlisted key without the flag, when it queries, then results are unchanged from before this change.

## Spec Change Log

## Review Triage Log

### 2026-10-16 — Review pass

- verdicts: 27 findings — high 0, medium 16, low 6, false 5, maybe-false 0
- findings:
  - `[medium]` `[defer]` (blind) `deleteUserAccount` ignores `deleteUserData`'s result, so the User entity is deleted after a failed erasure — confirmed at `UserCRUDHelper.ts:88`. The ignored result predates this change, and the path is latent (no caller of `deleteUser` in `src`). Deferred, grouped with edge#4, vgap-other#1 and intent#4.
  - `[medium]` `[defer]` (blind) `revokeAllUserSessions` in the same erasure flow revokes every user's sessions because the `user_id`/`is_active`/`session_token` filters are dropped — confirmed at `UserSessionService.ts:180-226`. Pre-existing and latent. Deferred as the sibling-destructive-callers group.
  - `[medium]` `[defer]` (blind) Other destructive callers (`deleteSetting`, the Gmail and LinkedIn disconnects) don't use `strict_properties`, and nothing enforces adoption. `deleteSetting` widens across users (IPC-reachable). LinkedIn's dropped `integration_id` matches nothing today because no writer uses `integration_tokens`, and the Gmail branch is documented as unreachable. Pre-existing. Deferred in the sibling group.
  - `[low]` `[reject]` (blind) A mid-loop query failure leaves a partly erased user. True, but the old code skipped failed queries silently in the same order, so this is not new. Only a DB error on a type-only query triggers it. The fix is a two-phase or transactional restructure, which is more than a direct correction.
  - `[medium]` `[defer]` (blind) `deleteEntity` results are ignored, so a failed soft-delete still reports success — confirmed at `SettingsServiceFacade.ts:336`. Pre-existing: the old three blocks also ignored them. Deferred, grouped with edge#1 and vgap-other#2.
  - `[low]` `[patch]` (blind) The `USER_DATA_ENTITY_TYPES` JSDoc claimed every row carries `properties.user_id`, which contradicts the spared-unattributed-rows rule. (Sparing those rows is itself intent-mandated.) Patched: the doc now says only rows from the three settings sub-services carry the owner, and unattributed rows are spared.
  - `[low]` `[patch]` (blind) The JSDoc said "erases" for a soft-delete. Patched to "soft-deletes". The missing hard purge for GDPR Art. 17 predates this change and is outside the intent.
  - `[medium]` `[defer]` (blind) A known cross-user upsert overwrite is described only in a test comment, with no follow-up. Confirmed at `AppSettingsService.ts:126-196`. The intent forbids changing these reads. Deferred as the upsert group, with edge#5, vgap-other#3 and intent#2.
  - `[low]` `[reject]` (blind) `strict_properties` doesn't cover the declared-but-ignored `updated_after`/`updated_before`/`is_current` fields. True: `buildWhereClause` never reads them. But no caller in `src` passes them, the flag is named and documented as covering `properties` only, and a guard would add new branches for an unused shape.
  - `[false]` `[reject]` (blind) Strict mode throws on `{ user_id: undefined }`. No caller passes an unallowlisted key with an undefined value under strict, and refusing it loudly is the intended fail-closed behaviour, not a defect.
  - `[low]` `[patch]` (blind) The builder tests miss realistic shapes. The mixed-key regression was real: a check that looked only at the first key would have passed the suite. Patched: added a strict test with `{ consent_type, user_id }` that asserts both `buildEntityQuery` and `countEntities` fail and name `'user_id'`. Array-index paths and undefined values have no defect behind them, and the `ValidationError` class cannot be observed through `ServiceResult`.
  - `[false]` `[reject]` (blind) The error type is lost when the facade wraps the query failure in a plain `Error`. The builder's `safeExecute` (`modernErrorHandling.ts:137-139`) already turns any thrown error into a message string before the facade sees it, so there is no class left to keep.
  - `[medium]` `[defer]` (edge) `deleteEntity` result is ignored. Same as blind#5; deferred in that group.
  - `[false]` `[reject]` (edge) A query that succeeds with missing `data.entities` would erase nothing and report success. Unreachable: `buildEntityQuery`'s success path always returns an `entities` array (`EntityQueryBuilder.ts:185-190`).
  - `[low]` `[reject]` (edge) A strict caller using `updated_after`/`updated_before` gets silent widening. Same as blind#9; rejected for the same reason.
  - `[medium]` `[defer]` (edge) `UserCRUDHelper` ignores `deleteUserData`'s result. Same as blind#1; deferred in that group.
  - `[medium]` `[defer]` (edge) Upsert writers make `user_id` an unreliable owner marker, so erasing A can delete B's live value. Confirmed: `setSetting` updates `entities[0]` and keeps the existing `user_id`. Pre-existing and excluded by the intent. Deferred in the upsert group.
  - `[medium]` `[defer]` (vgap) `deleteSetting` still deletes by the dropped `user_id` without the strict flag. Pre-existing; the filed disposition is `defer`. Sibling group.
  - `[medium]` `[defer]` (vgap) The `deleteUser` flow's session revocation drops `user_id`/`session_token`. Pre-existing and latent; the filed disposition is `defer`. Sibling group.
  - `[medium]` `[defer]` (vgap-other) `deleteUserAccount` ignores the result. Same as blind#1.
  - `[medium]` `[defer]` (vgap-other) `deleteEntity` results are ignored. Same as blind#5.
  - `[medium]` `[defer]` (vgap-other) The upsert and revoke lookups drop `user_id` and can update another user's row. Same as blind#8.
  - `[false]` `[reject]` (intent) Strict mode never fires on the `deleteUserData` path, which leaves the "SQL-scoped, strict guards the scope" reading unbuilt. Both readings give identical observable outcomes. Strict refusal is pinned at the builder by its own tests, the flag is pinned on `deleteUserData`'s queries, and the node-db test proves the cross-user scope the intent asks for.
  - `[medium]` `[defer]` (intent) The node-db test seeds rows through `createEntity`, a state the product writers can't produce. The root cause is the upsert lookup bug (blind#8), so it is deferred in that group. The test still proves the scope on correctly attributed rows.
  - `[medium]` `[defer]` (intent) Other destructive callers are untouched. Same as the sibling group (blind#2/#3, vgap#1/#2).
  - `[medium]` `[defer]` (intent) Fail-closed stops at `deleteUserData`'s own result; the caller ignores it, the work is not atomic, and `deleteEntity` is unchecked. The caller part is grouped with blind#1. Its non-atomic and unchecked-delete parts are triaged at blind#4 (rejected) and blind#5 (deferred).
  - `[false]` `[reject]` (intent) The integration test uses `KG_SCHEMA` instead of migrations, and `EntityQueryOptions` is unchanged. `KG_SCHEMA` is the repo's standard node-db fixture (also used by `SettingsKGIntegration.test.ts`) and has the `entities` columns this path touches. The intent explicitly allows `EntityQueryFilter`/`EntityQueryOptions`.

## Design Notes

The scope is applied in memory rather than in SQL. The intent forbids allowlisting `user_id`, and a strict-only allowlist would make "strict" mean both "refuse unknown keys" and "accept extra keys". Setting, Preference and Consent row counts are small, so loading them by type is cheap. The `strict_properties: true` flag on these queries guards against a regression: if someone later re-adds `properties: { user_id }`, the query throws instead of erasing every user.

```ts
if (!this.validateJsonPath(key)) {
  if (filters.strict_properties) {
    throw new ValidationError(`...'${key}' not in ALLOWED_JSON_PATHS — refused (strict_properties)`, { key });
  }
  logger.warn(...); continue;
}
```

## Verification

**Commands:**

- `npx vitest run tests/unit/services/kg/EntityQueryBuilder.strictProperties.test.ts tests/unit/services/kg/settings/SettingsServiceFacade.deleteUserData.test.ts tests/unit/services/kg/EntityQueryBuilder.*.test.ts` -- expected: all pass
- `npx vitest run --project node-db tests/integration/settings-delete-user-data-scope.test.ts tests/integration/SettingsKGIntegration.test.ts` -- expected: all pass
- `npm run typecheck && npm run lint` -- expected: clean

## Auto Run Result

Status: done

**Summary:** DW-180 / #788 is fixed. `EntityQueryFilter` has a new opt-in flag, `strict_properties`. When it is set, `EntityQueryBuilder` throws a `ValidationError` naming any `properties` key outside `ALLOWED_JSON_PATHS`. Without the flag, reads keep the existing warn-and-drop. The error comes back as `success: false` from both `buildEntityQuery` and `countEntities`.

`SettingsServiceFacade.deleteUserData` used to delete every user's rows. It now:

- refuses an empty or non-string user id before running any query;
- loads Setting, Preference and Consent rows by type with `strict_properties: true`;
- soft-deletes only rows whose `properties.user_id` exactly equals the user id, sparing other users' rows and rows with no `user_id`;
- fails closed when a query fails.

`user_id` was not added to the global allowlist, so reads in AppSettingsService, UserPreferencesService and GdprConsentService are unchanged.

**Files changed:**

- `src/types/kg/entity.types.ts`: adds the documented `strict_properties?: boolean` to `EntityQueryFilter`.
- `src/services/kg/query/EntityQueryBuilder.ts`: a new `acceptPropertyKey` gate that throws in strict mode and warns otherwise; the JSDoc is updated.
- `src/services/kg/settings/SettingsServiceFacade.ts`: `deleteUserData` is rewritten as a user-id guard plus a type loop, with a new `deleteUserEntitiesOfType` helper doing the strict query and the exact-match scope.
- `tests/unit/services/kg/EntityQueryBuilder.strictProperties.test.ts`: 6 real-SQLite builder tests, including the mixed-key refusal.
- `tests/unit/services/kg/settings/SettingsServiceFacade.deleteUserData.test.ts`: 11 unit tests covering query shape, exact-match scope, bad ids and failed queries.
- `tests/integration/settings-delete-user-data-scope.test.ts`: 4 node-db real-SQLite tests. They prove `deleteUserData('user-a')` spares user B's rows and unattributed Consent, Setting and Preference rows, deletes softly, and fails closed on an empty id.

**Review findings:** 27 findings: 16 medium, 6 low, 5 false.

- **Patched (3, all low):**
  - the `USER_DATA_ENTITY_TYPES` doc's owner claim;
  - "erases" reworded to "soft-deletes";
  - an added test with an allowed and a disallowed key in one strict filter.
- **Deferred (4 entries, all medium, all pre-existing):**
  - sibling destructive callers still filtering on dropped keys: `deleteSetting`, the session revocation in `deleteUser`, and the LinkedIn/Gmail disconnects;
  - `deleteUserAccount` ignoring `deleteUserData`'s result;
  - `deleteEntity` results not checked inside `deleteUserData`;
  - the settings, preferences and consent upserts overwriting another user's row through the dropped `user_id` lookup.
- **Rejected:**
  - partial erasure on a mid-loop query failure (low): not new, unlikely, and the fix is a restructure;
  - `updated_*` fields ignored under strict (2 findings, low): no caller uses them, and the flag is scoped to `properties`;
  - undefined-valued keys throwing under strict (false): this is the intended fail-closed behaviour on an unreachable shape;
  - error class lost in the facade wrapper (false): `safeExecute` already turns it into a string;
  - success with missing `data.entities` (false): the builder's success path always returns an array;
  - strict mode not firing on the `deleteUserData` path (false): both readings give identical observable outcomes;
  - `KG_SCHEMA` fixture and `EntityQueryOptions` left unchanged (false): standard fixture, and the intent allows either type.

**Follow-up review recommended:** false. Patched entries by verdict: high 0, medium 0, low 3.

**Verification:**

- `npx vitest run` on the strict-mode, deleteUserData and all `EntityQueryBuilder.*` unit tests: 10 files and 65 tests pass.
- `npx vitest run --project node-db` on the new scope test and `SettingsKGIntegration.test.ts`: 2 files and 10 tests pass.
- `npm run typecheck` exits 0.
- `npm run lint`, including `lint:complexity`, exits 0.
- The implementer swapped the original sources back in and saw 13 of 16 unit tests and 3 of 4 integration tests fail. On the old code, `deleteUserData('')` erased every user's rows.

**Residual risks:**

- The four deferred items above. The cross-user upsert overwrite means `properties.user_id` is only a reliable owner marker for rows that were not later overwritten by another user's write.
- The `deleteUser` erasure flow still has a cross-user session revocation step. It is latent: nothing calls `deleteUser` in production.
- The erasure is a soft-delete. Rows stay in the database with `is_current = 0`, as the existing design does.
