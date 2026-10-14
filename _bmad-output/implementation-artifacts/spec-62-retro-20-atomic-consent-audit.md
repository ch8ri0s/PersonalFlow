---
title: 'Make consent grant and revoke atomic with their mandatory audit'
type: 'bugfix'
created: '2026-10-08'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: 'f41f55a076bfa5de327e09ab61138293ce5a00cd'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `ConsentService.writeGrant` / `writeRevoke` persist the Consent entity before the mandatory `consent_change` audit. If the audit fails, the call reports failure but the consent decision already changed, so a later Connect can skip disclosure after an apparently failed grant (Epic 62 retro finding 4, action item 20, blocking).

**Approach:** Run each write path's check-then-write body (lookup, Consent create/update, audit) in one SQLite transaction via `TransactionManager.withTransaction`, inside the existing per-integration mutex, so any failure — audit `{success:false}` or audit service absent — rolls the Consent mutation back.

## Boundaries & Constraints

**Always:** Audit stays mandatory (Epic 62 review decision, NFR2); a failed audit fails the call _and_ leaves Consent state exactly as before. Mutex outer, transaction inner. Awaits inside the transaction stay sequential (no `Promise.all`) with no non-DB I/O. Public signatures, `ServiceResult` shapes, error texts unchanged.

**Never:** Compensating undo writes, an outbox, or moving the audit post-commit. No changes to the ConsentService constructor, `ElectronAdapter`, `recordDecline`, `AuditLogService`, `EntityServiceFacade`, or `TransactionManager`.

## I/O & Edge-Case Matrix

| Scenario                        | Input / State                       | Expected Output / Behavior                                                       | Error Handling                     |
| ------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------- |
| Grant, no record, audit fails   | `logEvent` → `{success:false}`      | `success:false`; no Consent row                                                  | Rolled back                        |
| Grant over revoked, audit fails | Revoked row                         | `success:false`; row keeps `granted:false`, `revoked_at`, `granted_at`, `source` | Rolled back                        |
| Revoke, audit fails             | Granted row                         | `success:false`; row keeps `granted:true`, no `revoked_at`, same scopes          | Rolled back                        |
| Grandfather create, audit fails | No record, `source:'grandfathered'` | `success:false`; no Consent row                                                  | Rolled back                        |
| Audit service absent            | No `AuditLogService`                | grant/revoke `success:false`; Consent unchanged                                  | `'AuditLogService is unavailable'` |
| Retry after failure             | Audit healthy again                 | `success:true`; one Consent row, one matching audit                              | N/A                                |
| Happy paths                     | Audit healthy                       | Unchanged (grant, regrant, revoke, grandfather no-downgrade + audit repair)      | N/A                                |

</frozen-after-approval>

## Code Map

- `src/services/kg/privacy/ConsentService.ts` -- target. `grantConsent`/`revokeConsent` take `consentWriteMutex` then call `writeGrant` (`:223`) / `writeRevoke` (`:318`); `createAuditEntry` (`:625`) throws on absent service or non-success; `ensureAuditEntry` (`:365`) is grandfather audit repair. `this.db` (IDatabaseAccess) is available. The `:59-67` comment explaining why sync `withTransaction` can't be used must be updated.
- `src/services/kg/TransactionManager.ts:47-94` -- reuse async `withTransaction` (begin → await → commit/rollback, SQLITE_BUSY retry). Build it locally from `this.db` (precedent `suggestionHandlers.ts:261`); nesting depth lives in `MainDatabaseService` (savepoints, `:419-505`), so a separate instance is safe.
- `src/services/kg/crud/EntityUpdateService.ts:50-83`, `EntityCreateService.ts:247`, `AuditLogService.ts:88-136` -- do not change. Update nests as a savepoint and clears cache after; create caches before commit; `logEvent` never throws.
- `tests/unit/services/kg/ConsentService.test.ts` -- grant audit-failure tests (`:521-551`) assert only `success:false`; no revoke audit-failure tests; mock db (`:77-79`) lacks transaction methods.
- `tests/helpers/facade-factory.ts:181-209` -- `createDatabaseWrapper`: real BEGIN/COMMIT/ROLLBACK over SQLite.
- Other `new ConsentService(` mock-db sites: consent-backfill, privacyHandlers, two AppleContactsSyncService consent tests, EntityQueryBuilder.consentFilter, composition-root-gate, audit-log-filter-allowlist.

## Tasks & Acceptance

**Execution:**

- [x] `src/services/kg/privacy/ConsentService.ts` -- wrap `writeGrant`/`writeRevoke` bodies (from `findConsentEntity` through the audit, incl. the `ensureAuditEntry` branch) in `withTransaction`; update the `:59-67` comment with the residuals below -- Consent mutation and audit commit or roll back together.
- [x] `tests/integration/privacy/consent-audit-atomicity.test.ts` (new, `node-db`, real SQLite) -- cover every I/O Matrix row by reading persisted Consent/AuditLog rows; fail the audit via `vi.spyOn(auditLogService, 'logEvent')`, restored in `afterEach` (`isolate:false`) -- only real SQLite proves rollback.
- [x] `tests/unit/services/kg/ConsentService.test.ts` -- add transaction stubs to the mock db; add revoke audit-failure tests; assert `rollback` called and `commit` not on every audit-failure path.
- [x] Other mock-db sites above -- add transaction stubs only where grant/revoke now needs them; no assertion changes.

**Acceptance Criteria:**

- Given any prior Consent state, when grant or revoke fails after the lock is taken, then the persisted Consent row (or its absence) equals the pre-call state.
- Given a grandfather grant that failed on audit, when the backfill retries with a healthy audit, then exactly one grandfathered Consent and one `grandfather` audit exist.

## Implementation Notes

- The transaction wraps the whole `writeGrant`/`writeRevoke` call at the call site, inside the mutex (`runConsentWrite`, a private helper that builds a `TransactionManager` per call from `this.db`). That covers lookup → create/update → audit, including the `ensureAuditEntry` repair branch. `TransactionManager.withTransaction` rethrows the original error when it is not retryable, so `safeExecute` error texts are unchanged.
- Mock-db stubs were needed only in `consent-backfill.test.ts` (the three real-`ConsentService` cases, via a local `createConsentDb()`) and `privacyHandlers.test.ts`. The Apple Contacts consent tests, `EntityQueryBuilder.consentFilter`, `composition-root-gate` and `audit-log-filter-allowlist` never call grant/revoke, so they are untouched.
- Integration fixture: `createTransactionEnabledDatabaseWrapper` (savepoint nesting, like `MainDatabaseService`) for ConsentService/AuditLogService; the facade's own update transaction nests as a better-sqlite3 savepoint on the same connection. The entity layer stores null properties as absent, so "no `revoked_at`" is asserted as `?? null`.
- Mutation check: with `runConsentWrite` reduced to `return body()`, 7/11 integration tests and 10 unit tests fail. The tests that stay green are the happy-path and retry rows, which are expected to pass both ways.
- Review fix: consent transactions are serialised on one global mutex key (`consent:transaction`), taken inside the per-integration lock in `runConsentWrite`, because transaction depth and savepoints are per connection. The new real-SQLite concurrency cases fail without that key. Remaining accepted and deferred residual: a NON-consent async write that interleaves while a consent transaction is open joins it and is rolled back with it, a connection-level limitation. The integration fixture now shares one depth-tracking wrapper between ConsentService and the facade (`createEntityServiceFacade(db, dbWrapper?)`), and asserts `db.inTransaction === false` after every outcome.
- Review pass 1 (orchestrator): B7b applied as an annotation, not a flip. `sprint-status.yaml` keeps `epic-62-retro-item-20` at `open` with a pointer to this spec, because the repo flips retro items to `done` only after merge to dev and content verification (item 11 precedent). Full `node-db` lane after the patches: 120/121 files and 1978 tests pass. The one failure is `database-encryption-persistence.test.ts`, whose `better-sqlite3-multiple-ciphers` native binding cannot load from the shared tree; it is environmental and unrelated to this change.
- Supersedes the B7b note above (2026-10-09): `epic-62-retro-item-20` is flipped to `done` inside the PR. Olivier's standing land-as-PR rule puts the sprint-status flip in the PR, so merging it is what records the item as done.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-08): blind-hunter (B), edge-case-hunter (E), verification-gap (VG).

| #     | Finding                                                                                                                                                                                                | Verdict     | Evidence                                                                                                                                                                                                                                                                                               | Route                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| E5    | AC broken: a grant reported as failed commits an unaudited row under a concurrent write for another integration                                                                                        | high        | The mutex key is per integration (`consent:${type}`), but `transactionDepth`/savepoints are per connection (`MainDatabaseService.ts:419-517`). gmail BEGIN → mac SAVEPOINT → gmail `rollback()` pops mac's savepoint → mac `commit()` runs the outer COMMIT of gmail's row. Reproduced on real SQLite. | patch (G1)           |
| E1    | Concurrent grants for different integrations interleave on one depth counter                                                                                                                           | high        | Same mechanism as E5; global serialisation is the guard.                                                                                                                                                                                                                                               | patch (G1)           |
| B1    | Cross-integration rollback undoes a revoke reported as successful (privacy fail-open)                                                                                                                  | high        | Reproduced: a mac revoke returned success while hasConsent stayed true. Same root cause as E5.                                                                                                                                                                                                         | patch (G1)           |
| VG-o1 | One integration's audit failure rolls back another's grant that reported success                                                                                                                       | high        | Reproduced with Promise.all: mac returned success, zero rows persisted. Same root cause.                                                                                                                                                                                                               | patch (G1)           |
| B2    | No test covers concurrent writes for different integrations                                                                                                                                            | high        | All new cases are sequential, which is why G1 was invisible. It is the test half of G1.                                                                                                                                                                                                                | patch (G1)           |
| VG1   | Integration tests can't detect a missing COMMIT (same-connection reads see uncommitted rows)                                                                                                           | medium      | Pre-verified: a probe with `commit` as a no-op passed every happy-path assertion with `db.inTransaction === true`.                                                                                                                                                                                     | patch (G2)           |
| B4    | Test facade nests through its own `createDatabaseWrapper`, so the production shared-counter path is unexercised and the "like MainDatabaseService" comment is wrong                                    | medium      | `facade-factory.ts:311-315` builds a separate wrapper; ConsentService gets `createTransactionEnabledDatabaseWrapper`.                                                                                                                                                                                  | patch (G3)           |
| E4    | Same test-fixture mismatch, plus no Promise.all case                                                                                                                                                   | medium      | The fixture half merges with B4; the concurrency half is covered by G1's test.                                                                                                                                                                                                                         | patch (G3)           |
| B3    | Residuals comment omits the cross-integration and write-joining risks; rolled-back Consent/AuditLog creates still emit events despite `PluginEntityChange`'s post-commit contract (`types.ts:192-200`) | low         | Real. The only subscriber (`AppleWriteBackTap`) no-ops for these ids. Direct comment correction.                                                                                                                                                                                                       | patch (G4)           |
| B8    | Lock + transaction is duplicated and enforced only by comments; redundant `() => body()`                                                                                                               | low         | Real but cosmetic. One helper is also where G1's global key lands. The per-call `TransactionManager` / cast half is false: a missing db fails closed as a failed operation.                                                                                                                            | patch (G5)           |
| B7b   | `sprint-status.yaml` still lists retro item 20 as open                                                                                                                                                 | low         | Real tracking lag; flip it alongside the commit.                                                                                                                                                                                                                                                       | patch (orchestrator) |
| E2    | A consent write nested inside a foreign async transaction that spans real I/O only RELEASEs a savepoint and is undone by the outer rollback                                                            | maybe-false | Pre-existing: a plain auto-commit write in that window joined the foreign transaction before this change too. To settle: audit whether any async `withTransaction` body awaits network, fs, or timers while open.                                                                                      | defer (D1)           |
| VG-o2 | Any unrelated async write landing between the consent body's awaits joins, and is rolled back with, the consent transaction                                                                            | maybe-false | Same connection-level class as E2. A local fix would need `TransactionManager`/`recordDecline` changes, which the frozen Never forbids. Same settling check as E2.                                                                                                                                     | defer (D1)           |
| E3    | `MainDatabaseService.commit` decrements depth before COMMIT; a failing COMMIT makes `rollback()` throw "No active transaction", masking the error and wedging the connection                           | medium      | Verified at `MainDatabaseService.ts:455-470`. Pre-existing, affects every transaction user.                                                                                                                                                                                                            | defer (D2)           |
| B5    | Pre-fix installs keep unaudited `user_granted` grants or revokes                                                                                                                                       | low         | Pre-existing data; reachable only after a historical audit failure (rare). The fix needs detection/migration machinery. Rejected.                                                                                                                                                                      | reject               |
| B6    | New deferred-work entries break the ledger format                                                                                                                                                      | false       | They use the workflow-mandated `source_spec/summary/evidence` format, identical to the preceding tail entry (`spec-dw-2…`), and cite the retro item numbers.                                                                                                                                           | reject               |
| B7a   | Spec file untracked / missing from the diff                                                                                                                                                            | false       | The spec is excluded from reviewer diffs by design and is committed with the change.                                                                                                                                                                                                                   | reject               |
| B9    | Transaction stub copied into three test files                                                                                                                                                          | low         | Developer-only. A shared helper adds machinery for a three-line stub. Rejected.                                                                                                                                                                                                                        | reject               |

## Design Notes

**Transaction over compensation:** `updateEntity` merges properties and deletes `null`-valued keys, so restoring a prior row is fiddly; undoing a create needs a tombstone; the undo can itself fail. More than ten paths already run async facade calls in `withTransaction` (e.g. `ContactCreationWorkflow.ts:159`).

**Accepted residuals:** entity events fire pre-commit, but embeddings skip Consent/AuditLog and `AppleWriteBackTap` no-ops for non-Apple-linked ids; a rolled-back create leaves an unreachable cache entry (`findConsentEntity` reads SQL); a microtask-interleaved read on the shared connection can glimpse an uncommitted grant — far narrower than today's committed-then-failed state and the same risk every async `withTransaction` user accepts.

## Verification

**Commands:**

- `npx vitest run tests/unit/services/kg/ConsentService.test.ts tests/unit/electron/initialization/consent-backfill.test.ts tests/unit/handlers/privacyHandlers.test.ts tests/unit/plugins/apple-contacts/services` -- expected: all pass
- `npx vitest run --project node-db tests/integration/privacy` and `npx vitest run --project node-db-isolated tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: all pass (node-ABI `better-sqlite3`; never switch the shared tree's ABI)
- `npm run typecheck && npm run lint` -- expected: clean
