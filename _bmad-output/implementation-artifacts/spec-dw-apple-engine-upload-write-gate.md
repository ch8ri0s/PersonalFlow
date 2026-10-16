---
title: 'DW-160 — upload-side write gate for the Apple engine pass'
type: 'bugfix'
created: '2026-10-15'
status: 'done'
baseline_revision: '109789747170232965f529c42fab507ab7fec55a'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
warnings: ['oversized']
deferred: []
---

<intent-contract>

## Intent

**Problem:** The bidirectional Apple engine pass writes to the user's real Apple Contacts on `mac_contacts` READ consent alone. `index.ts#buildEngineSyncComposition` hands the raw `MacContactsBridge` to `composeAppleSyncEngine` as `writePort`. `AppleSyncConnector.upload`/`deleteRemote` call it unconditionally. `decideLocalOnly` always seeds the remote side. As a result `macContacts.writeBackEnabled` is never consulted on this path, and FR32 is violated (DW-160).

**Approach:** Add an additive, optional per-write capability check to the shared engine. It is consulted just before every `upload`/`deleteRemote`, and a decline _defers_ that one write: no status commit, no failure, no cursor hold. In `composeAppleSyncEngine`, wrap the Apple write port in a gate that re-reads `macContacts.writeBackEnabled` and `mac_contacts` consent on every call. The connector exposes that gate to the engine, so local rows stay local while the read half keeps importing (FR33).

## Boundaries & Constraints

**Always:**

- The gate is evaluated per call, never cached. Order: `writeBackEnabled` (strict `=== true`) first, then consent `=== 'allow'`. It fails closed on a read failure, a throw, an unwired port, or a non-`allow` decision.
- A deferred write leaves its ident un-synced: no `sync_status` upsert or tombstone, `failed`/`failures` untouched, no failure-counter increment, and `newToken` still advances. It is re-decided on the next run.
- Engine change is additive: connectors without the check behave exactly as before. Every existing SyncEngine and contract test keeps passing unchanged.
- The wrapped port also refuses `create`/`update`/`delete` itself (defence in depth for direct `connector.upload` callers such as the write-back queue).

**Never:**

- Do not gate `runEngineOnce` / the whole pass on `writeBackEnabled`: that would stop reads (FR33).
- Do not return `null`/fake ids from the gated port to signal deferral (null throws and counts as a failure; a fake id marks the row synced).
- No changes to `syncDecisionTable.ts`, the write-back queue gate, `AppleWriteBackTap`, or the deferred-work ledger. No new `IntegrationType`. No planning-artifact edits.

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                                                          | Expected Output / Behavior                                                                                              | Error Handling     |
| ------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Write-back off            | local-only row + remote add; `writeBackEnabled` unset; consent `allow` | 0 write-port calls; remote add imported; `deferred: 1`, `failed: 0`; no `sync_status` row for local ident; cursor saved | none               |
| Consent withdrawn         | same, `writeBackEnabled: true`, consent `CONSENT_REQUIRED`             | identical to the row above                                                                                              | none               |
| Both allow                | same state, then write-back on + `allow`                               | exactly one write-port call; `sync_status` row now present; `deferred: 0`                                               | none               |
| Local delete deferred     | synced row tombstoned locally; gate refuses                            | no `delete` call; base not tombstoned; later allowed run deletes + tombstones                                           | none               |
| Repeated deferral         | gate refuses for > 5 runs                                              | never quarantined; failure count stays 0                                                                                | none               |
| Gate read error           | settings/consent read throws                                           | treated as refuse (deferred)                                                                                            | warn log, no throw |
| Predicate throws (engine) | `canWriteRemote` rejects                                               | item counted failed, cursor held, no write                                                                              | per-item isolation |

</intent-contract>

## Code Map

- `src/services/kg/sync/SyncConnector.types.ts` -- `SyncConnector` (:60) gets optional `canWriteRemote?(): Promise<boolean>`; `SyncRunSummary` (:267) gets required `deferred: number` (only built in SyncEngine.ts:165 — verified by grep).
- `src/services/kg/sync/SyncEngine.ts` -- `applyItem` cases `COPY_LOCAL_TO_REMOTE` (:286) / `DELETE_REMOTE` (:309) call a new private helper before the connector write. `run()` summary init (:165). `reconcileOne` (:429) already resets failures on non-throw; `SyncStatusRepository.resetFailure` is UPDATE-only (no row created). Complexity budget 15, max-lines 500 (code lines).
- `src/plugins/apple-contacts/sync/AppleSyncConnector.ts` -- `AppleContactWritePort` (:69) gets optional `isWriteAllowed?(): Promise<boolean>`. The class gains `canWriteRemote()` delegating to it (absent ⇒ `true`, keeps 40 direct test constructions unchanged). Constructor is already at max-params 5: do not add a parameter.
- `src/plugins/apple-contacts/sync/AppleRemoteWriteGate.ts` -- NEW: `isAppleRemoteWriteAllowed(deps)` and `gateAppleWritePort(port, isAllowed)`, plus `AppleRemoteWriteRefusedError`. `ConsentDecision` type comes from `../services/appleConsentGate`. The settings shape is `AppleSyncTokenSettingsPort.getSetting` (AppleSyncTokenStore.ts:35).
- `src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts` -- `AppleSyncEngineDeps` (:106) gets required `checkMacContactsConsent: () => Promise<ConsentDecision>`. Wrap `deps.writePort` before `new AppleSyncConnector` (:385). The only `new SyncEngine` site is :397.
- `src/plugins/apple-contacts/index.ts` -- `buildEngineSyncComposition` (:584) passes `checkMacContactsConsent` bound lazily to `this._appleSyncService`, returning `CONSENT_UNAVAILABLE_CODE` (`src/services/kg/privacy/consentInterlock`) when null. `runEngineOnce` (:426) logs info when `summary.deferred > 0`. Its doc comment notes the per-write gate.
- `src/plugins/apple-contacts/services/AppleContactsSyncService.ts:602,627` -- reference only: same setting key and the public consent check that is reused.
- Tests: `tests/unit/services/kg/sync/fakes/FakeConnector.ts` + `FakeStatusStore` (`failureCount`, `getQuarantined`); `tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.test.ts` (real in-memory sqlite harness, `makeDefaultEntityResolver`, `AppleLocalStore` for seeding); `tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts` (`mocks.composeEngineImpl` captures compose args; `runAppleSyncOnce` mocked).
- Compose call sites needing the new dep: `composeAppleSyncEngine.test.ts`, `composeAppleSyncEngine.policySink.test.ts`, `tests/integration/apple-sync-cutover.test.ts`, `tests/integration/apple-sync-full-loop.test.ts`, `tests/integration/plugins/apple-contacts-sync-rekey.test.ts`. The integration suites assert Apple writes or a conflict-hold "zero writes", so they must pass `'allow'` AND seed `macContacts.writeBackEnabled: true` to keep their proofs non-vacuous.

## Tasks & Acceptance

**Execution:**

- `src/services/kg/sync/SyncConnector.types.ts` -- add `canWriteRemote?` (doc: per-call, decline = defer) and `deferred` -- additive engine contract.
- `src/services/kg/sync/SyncEngine.ts` -- init `deferred: 0`; add `deferRemoteWrite(connector, ident, summary)`, which returns true and increments `deferred` (debug log) when `canWriteRemote` exists and resolves false; guard both remote-write cases.
- `src/plugins/apple-contacts/sync/AppleRemoteWriteGate.ts` -- create the gate + gated port per the Always rules.
- `src/plugins/apple-contacts/sync/AppleSyncConnector.ts` -- optional `isWriteAllowed` on the port; `canWriteRemote()`.
- `src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts` -- new dep; wrap port; update module doc.
- `src/plugins/apple-contacts/index.ts` -- wire the consent dep (fail closed when the service is gone); deferred info log.
- `tests/unit/services/kg/sync/SyncEngine.remote-write-gate.test.ts` -- NEW: matrix rows 1/3/4/5/7 at engine level with a `FakeConnector` subclass; the check is consulted only for remote writes; a connector without the check still uploads.
- `tests/unit/plugins/apple-contacts/sync/AppleRemoteWriteGate.test.ts` -- NEW: ordering (consent not read when write-back off), strict boolean, every refusal code, both throw paths, gated port refuses without touching the raw port and delegates args/results when allowed.
- `tests/unit/plugins/apple-contacts/sync/AppleSyncConnector.test.ts` -- `canWriteRemote` delegates; absent ⇒ true.
- `tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.test.ts` -- add the dep everywhere. New `describe` for the DW-160 engine-level matrix rows 1–5 over real sqlite with a recording write port.
- `tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts` -- the compose dep delegates to the sync service and returns `CONSENT_UNAVAILABLE` after unload; the deferred log fires.
- `composeAppleSyncEngine.policySink.test.ts` + the 3 integration suites -- pass the dep, and seed write-back on in integration.

**Acceptance Criteria:**

- Given the production composition, when an engine pass runs with write-back off or consent not `allow`, then the Apple write port receives zero calls while remote changes are imported and the cursor is persisted.
- Given write-back is later enabled with consent allowed, when the next pass runs, then the previously deferred local change is written exactly once and recorded in `sync_status`.
- Given `npm run typecheck`, `npm run lint`, and the touched unit + integration suites, when run, then all pass.

## Spec Change Log

## Review Triage Log

### 2026-10-15 — Review pass

- verdicts: 26 findings — high 0, medium 1, low 20, false 5, maybe-false 0
- findings:
  - `[low]` `[reject]` (blind) Gate flips between `canWriteRemote()` and the gated port's re-check → per-item failure + held cursor for that run; allowed writes read the gate twice — real but needs a toggle/revoke inside a single item's await window, self-heals next run (deferred → streak reset), never writes; fix needs a new provider-neutral deferral error + catch branch, and the double check is the spec's mandated defence in depth.
  - `[low]` `[patch]` (blind) Deferral runs `onItemSuccess` and resets an existing failure streak — consistent with existing semantics (NONE/REFRESH also reset; "a run processed without throwing"); quarantine is only delayed under repeated toggling. Patched the docs (`SyncConnector.types.ts`, `SyncEngine.deferRemoteWrite`) to state it instead of adding a branch.
  - `[low]` `[reject]` (blind) Write-back queue marks entries failed when the gated port refuses — reachable only if write-back flips mid-drain (both queue entrypoints check `writeBackEnabled` first); marking failed matches the existing DW-169 mid-drain consent halt (`failRemainingEntries`), and before this change those entries would have been written to Apple. Fix would add halt branches.
  - `[low]` `[reject]` (blind) Deferred backlog is invisible and flushes on enable with no preview — the tap only projects edits while write-back is on, so a backlog needs a toggle-off inside the debounce window (or the rare local-only row); a health/UI surface is new feature scope, well beyond a direct correction.
  - `[low]` `[reject]` (blind) Deferral log loses the reason and repeats each pass — in production a refused consent already skips the pass, so a deferral effectively means write-back is off; one info line per poll only while a rare backlog exists; reason codes would add surface.
  - `[low]` `[patch]` (blind) Stale docs (`composeAppleSyncEngine.ts` "No `SyncEngine.ts` edits (AC7)", "the one … engine change"; `AppleIdentMapStore.ts` "UNMODIFIED `SyncEngine`", `applyItem` branches) — rewrote the AC7 sentence to scope it to 53.5 and name the DW-160 seam; `AppleIdentMapStore` now names `copyLocalToRemote`/`deleteFromRemote`. The DARK LAUNCH paragraph and the `SyncEngine.ts` header rule are pre-existing and unaffected and were left as they were.
  - `[low]` `[reject]` (blind) `canWriteRemote()` allows writes when the port carries no gate — the spec chose this deliberately to keep 40 direct test constructions; `composeAppleSyncEngine` is the only production construction site, and the 7 composition gate tests fail if the raw port is passed through (checked by mutation during implementation); retyping would touch every test site.
  - `[false]` `[reject]` (blind) No-arg `canWriteRemote()` would need a breaking change later, and contract suites lack it — adding an optional argument later stays assignable for existing implementers; engine semantics are pinned in `SyncEngine.remote-write-gate.test.ts`, and no other connector implements the check.
  - `[low]` `[reject]` (blind) Deferred local update + later Apple edit → CONFLICT held under `review` — this is the engine's standard both-changed semantics (data-safe, surfaced to the Review Inbox), and it needs an edit projected while write-back was on and then a toggle-off before the debounced pass; changing it is a policy decision, not a direct fix.
  - `[low]` `[reject]` (blind) The `macContacts.writeBackEnabled` key constant is not reused by the 4 other readers — the harm needs a rename of a persisted setting key; consolidating them is a cross-file refactor outside this fix.
  - `[low]` `[reject]` (edge) Deferred resurrection (remote delete + local change) loses the delete once the cursor advances — same terminal outcome as the ungated path (Patch C routes the upload to `update` on the deleted card, which fails until quarantined); recorded in Design Notes; rare, and the fix needs base-row branching.
  - `[low]` `[patch]` (edge) Deferral clears the failure streak via `onItemSuccess` — grouped with the blind streak finding; doc patch applied.
  - `[low]` `[reject]` (edge) Gate flip between the two reads → failure, plus an inert `sync_status` counter row — grouped with the blind flip finding; the inert row has null sync columns (no decision impact) and is reset by the next deferral.
  - `[low]` `[reject]` (edge) KG delete undone while write-back is off replays a stale DELETE_REMOTE once re-enabled — needs delete → toggle-off within the debounce window → undo while off → re-enable; the fix spans tap/entity currency checks.
  - `[low]` `[patch]` (edge) Doc claim "no `sync_status` row is written" is contradicted by `resetFailure`'s UPDATE — grouped with the streak finding; docs now say a deferral writes/tombstones no base row but breaks the streak.
  - `[low]` `[reject]` (edge) Claim "the engine never reaches the gated port on a refusal" fails in the flip window — grouped with the blind flip finding.
  - `[low]` `[reject]` (edge) Claim "a deferred ident is later written exactly once" fails for a resurrection — grouped with the resurrection finding; that case is documented as an exception in Design Notes.
  - `[medium]` `[patch]` (verification-gap) No test changes consent on an existing composition, so capturing consent at compose time would pass — added "re-reads consent on every pass of the same composition (never captured at compose time)" to `composeAppleSyncEngine.test.ts` (CONSENT_REQUIRED → 0 writes, deferred 1; then allow → exactly one update, deferred 0).
  - `[false]` `[reject]` (intent) The mechanism is a pre-write predicate, not the named return-value or decision-table options — the intent's two options were offered as an "either/or" for an additive engine outcome; the predicate is additive in `SyncConnector.types.ts`/`SyncEngine.ts` and meets every required property (stay local, not synced, no failure, no cursor block).
  - `[false]` `[reject]` (intent) Consent-withdrawn import tests drive a state production can't reach (`runEngineOnce` skips the pass) — the intent asked for engine-level tests, which these are; the outer pass gate is pre-existing and covered in `AppleContactsPlugin.test.ts`; per-pass consent re-reading is now pinned by the verification-gap patch.
  - `[low]` `[reject]` (intent) No test drives `runEngineOnce` through the real composition to a write port — covered piecewise (plugin closure + settings wiring, composition gate tests over real sqlite); an end-to-end plugin harness is heavy and unlikely to hide a defect in this thin join.
  - `[low]` `[reject]` (intent) Write-back queue now double-reads and can throw `AppleRemoteWriteRefusedError` — grouped with the blind queue finding.
  - `[low]` `[reject]` (intent) Flip window inside the engine pass — grouped with the blind flip finding.
  - `[false]` `[reject]` (intent) Composition refusal is shown only for `update`/`delete`, not `create` — the engine defers before `connector.upload` runs at all, so whether it would create or update doesn't matter; the gated `create` refusal is unit-tested.
  - `[false]` `[reject]` (intent) Backlog replay on enable was not requested — "stay local / not marked synced" means the ident is re-decided and written once allowed, which is the ledger decision's intended outcome; log repetition is triaged under the blind log finding.
  - `[low]` `[patch]` (intent) `composeAppleSyncEngine` header still says "No `SyncEngine.ts` edits" — grouped with the blind stale-docs finding; patched.

## Design Notes

A per-call predicate on the connector was chosen over a decision-table input. The ledger decision requires the check per call, and the epic rule says gates re-read on every call. The decision table stays pure. A deferred resurrection (remote deleted + local changed) loses its remote-delete event once the cursor advances. The later allowed upload then hits the same `update`-on-missing-card failure that the ungated path hits today, so this is not a regression. It is out of scope.

## Verification

**Commands:**

- `npx vitest run tests/unit/services/kg/sync tests/unit/plugins/apple-contacts` -- expected: all pass
- `npx vitest run --project node-db tests/integration/apple-sync-cutover.test.ts tests/integration/apple-sync-full-loop.test.ts tests/integration/plugins/apple-contacts-sync-rekey.test.ts` -- expected: all pass
- `npm run typecheck && npm run lint` -- expected: clean

## Auto Run Result

Status: done

**Summary:** DW-160 is resolved. The bidirectional Apple engine pass can no longer write to Apple Contacts unless `macContacts.writeBackEnabled` is strictly `true` AND the `mac_contacts` consent gate answers `'allow'`, and both are re-read on every write. The shared `SyncEngine` gained an additive, optional `SyncConnector.canWriteRemote()` check, consulted just before each `upload`/`deleteRemote`. A decline defers that one write: no connector call, no base-row write or tombstone, no failure, and the cursor still advances. It is counted in the new `SyncRunSummary.deferred` field. `composeAppleSyncEngine` wraps the raw Apple write port in the new `AppleRemoteWriteGate`, which the connector exposes to the engine. The wrapped `create`/`update`/`delete` also refuse on their own as defence in depth. The read half of the pass keeps importing (FR33).

**Files changed:**

- `src/services/kg/sync/SyncConnector.types.ts` -- optional `canWriteRemote?()`; required `SyncRunSummary.deferred`.
- `src/services/kg/sync/SyncEngine.ts` -- `deferRemoteWrite` check; upload/remote-delete moved into `copyLocalToRemote`/`deleteFromRemote` (complexity budget).
- `src/plugins/apple-contacts/sync/AppleRemoteWriteGate.ts` -- NEW: fail-closed per-call gate `isAppleRemoteWriteAllowed`, `gateAppleWritePort`, `AppleRemoteWriteRefusedError`.
- `src/plugins/apple-contacts/sync/AppleSyncConnector.ts` -- optional `AppleContactWritePort.isWriteAllowed`; `canWriteRemote()` delegates.
- `src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts` -- required `checkMacContactsConsent` dep; wraps the write port; header docs.
- `src/plugins/apple-contacts/sync/AppleIdentMapStore.ts` -- doc correction (engine method names).
- `src/plugins/apple-contacts/index.ts` -- lazy consent dep (fails closed to `CONSENT_UNAVAILABLE` once unloaded); info log when a pass deferred writes.
- `tests/unit/services/kg/sync/SyncEngine.remote-write-gate.test.ts` -- NEW engine-level suite (7).
- `tests/unit/plugins/apple-contacts/sync/AppleRemoteWriteGate.test.ts` -- NEW gate suite (21).
- `tests/unit/plugins/apple-contacts/sync/composeAppleSyncEngine.test.ts` -- DW-160 composition block over real sqlite (8), plus the new dep at every call site.
- `tests/unit/plugins/apple-contacts/sync/AppleSyncConnector.test.ts`, `tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts`, `composeAppleSyncEngine.policySink.test.ts` -- seam, wiring and log tests; new dep.
- `tests/integration/apple-sync-cutover.test.ts`, `tests/integration/apple-sync-full-loop.test.ts`, `tests/integration/plugins/apple-contacts-sync-rekey.test.ts` -- pass consent `'allow'` and seed write-back on, so their write and "zero writes" proofs stay non-vacuous.

**Review findings:** 26 findings (high 0, medium 1, low 20, false 5).

- **Patches applied (3 entries):**
  - Deferral/streak doc correction (low, grouped 3 findings).
  - Stale engine-frozen docs (low, grouped 2 findings).
  - Per-pass consent re-read test (medium, 1 finding).
- **Deferred:** none.
- **Rejected:** every other finding is rejected; each one's reason is recorded in the Review Triage Log above. In summary:
  - mid-item gate-flip race;
  - write-back queue mid-drain refusal;
  - invisible backlog / flush on enable;
  - log reason and repetition;
  - fail-open connector default for ungated ports;
  - deferred-edit-meets-remote-edit conflict hold;
  - unshared setting-key constant;
  - deferred resurrection (pre-existing equivalent outcome);
  - undo-after-tombstone replay;
  - no end-to-end plugin test.
  - **false:** narrow contract, mechanism choice, unreachable consent test state, create-refusal surface, replay semantics.

**Follow-up review recommendation:** false. This was the first pass; the patches were 0 high, 1 medium and 2 low, below the threshold of one high or two mediums.

**Verification:**

- `npx vitest run tests/unit/services/kg/sync tests/unit/plugins/apple-contacts`: 42 files, 533 tests passed.
- `npx vitest run --project node-db` on the 3 Apple integration suites: 15 passed.
- `npm run typecheck`: exit 0.
- `npm run lint`: exit 0.
- Matrix audit: all 7 I/O rows are covered by tests that ran (verbose run, none skipped).

**Residual risks:**

- A toggle or revoke landing between the engine's check and the port's re-check fails that item for one run instead of deferring it. No write happens, and it self-heals on the next run.
- A deferred resurrection (Apple-side delete plus a PersonalFLOW edit) still ends in the pre-existing `update`-on-missing-card failure and quarantine once writes are allowed.
- Deferred work, including remote deletes recorded while write-back was on, is flushed without a preview when write-back is re-enabled.
