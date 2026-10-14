---
title: 'Harden consent backfill inputs, unavailable startup wiring, and the absent Diagnostics counter'
type: 'bugfix'
created: '2026-10-09'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '1eabe0cd2751e21fef4a0755f7862fd94eba4859'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 62 retro item 22 (findings 5 and 10) covers three related failures.

- **Unrecorded skip.** When the KG or privacy services are missing at startup, the consent backfill is skipped silently: `buildConsentBackfillDeps` returns `null`, and FR29's persisted failure counter never moves. Diagnostics never learns that the backfill cannot run.
- **Weak Mac Contacts evidence.** Any string in `macContacts.lastImportAt`, even an empty or malformed one, counts as evidence that Mac Contacts was in use, and grandfathers a consent from junk.
- **Misread absent counter.** Diagnostics reports an absent failure counter (`success:true, data:null`) as "status unavailable". That is the normal state before the first backfill outcome, and the permanent state on installs sealed before the counter reset existed.

**Approach:**

- Count a missing-dependency startup as a backfill failure through the existing failure path, and log the greppable marker when even settings are missing.
- Accept only a parseable, non-empty timestamp as Mac Contacts activation evidence.
- Decode the failure counter in one shared pure decoder, used by both the backfill and Diagnostics, that reads absence as zero.

## Boundaries & Constraints

**Always:** The backfill and its startup hook never reject or throw into bootstrap. The seal is still written only after a fully successful run. Seal semantics, the failure threshold (3) and the marker text are unchanged. A malformed `lastImportAt` is "no evidence": the run still completes and seals. Making it fail would keep the store unsealed and the absence-allows branch open for every integration. The shared decoder lives in `consentInterlock.ts`, which stays pure with zero imports.

**Never:** Do not grandfather from a malformed or empty timestamp. Do not change `ConsentService`, the gates, the Gmail activation check, or the `writeBack` signal. Do not touch item-24 concerns. `src/main/index.ts` gains no net lines (it is near its lint limit). No new user-facing strings.

## I/O & Edge-Case Matrix

| Scenario                                  | Input / State                                   | Expected Output / Behavior                                                                              | Error Handling            |
| ----------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------- |
| Deps present                              | all three services                              | Unchanged: backfill scheduled                                                                           | N/A                       |
| Entity or consent service missing         | `kgSettingsService` present                     | Backfill not run; failure counter +1; marker logged at the threshold (same as a failed run)             | Never rejects             |
| Settings service missing                  | `kgSettingsService` absent                      | Backfill not run; `CONSENT_BACKFILL_REPEATED_FAILURE` logged at error level naming the missing services | Counter cannot be written |
| Unreadable counter on a missing-deps path | counter read fails                              | Same as `handleFailure` today: marker logged, no write                                                  | Never rejects             |
| `lastImportAt` valid                      | `'2026-03-17T10:00:00.000Z'`                    | Mac Contacts grandfathered (unchanged)                                                                  | N/A                       |
| `lastImportAt` empty / malformed          | `''`, `'yesterday'`, `'   '`                    | Not evidence; no Mac grant from it; run still seals; a warning for a non-empty malformed value          | N/A                       |
| `lastImportAt` non-string / absent        | `null`, `123`, missing                          | Not evidence (unchanged)                                                                                | N/A                       |
| Counter absent                            | `{success:true, data:null}` or `data` undefined | Backfill reads 0; Diagnostics shows no warning and no "unavailable"                                     | N/A                       |
| Counter valid                             | non-negative safe integer                       | Unchanged in both readers                                                                               | N/A                       |
| Counter malformed                         | `-1`, `1.5`, `'3'`, `{}`                        | Both readers treat it as unreadable (Diagnostics "unavailable"; backfill marker, no write)              | Fail visible              |
| Counter read failed                       | `success:false` or throw                        | Unchanged (unreadable)                                                                                  | N/A                       |

</frozen-after-approval>

## Code Map

- `src/electron/initialization/consent-backfill-wiring.ts` -- `buildConsentBackfillDeps` (`:23-44`) returns `null` and logs a warning when any of `kgEntityService` / `kgSettingsService` / `consentService` is missing. Add the startup entry point (e.g. `startConsentBackfill(services)`): it schedules when the deps build, otherwise hands the settings service (possibly absent) and the missing names to the new reporter, fire-and-forget. Keep `buildConsentBackfillDeps` and its tests.
- `src/main/index.ts:337-344` -- replace the `buildConsentBackfillDeps` + `if` + `scheduleConsentBackfill` block with one call to the new entry point. Drop the then-unused imports (`:49-50`). Net lines ≤ 0.
- `src/electron/initialization/consent-backfill.ts`
  - `handleFailure` / `readFailureCount` / `recordOutcome` / `writeSetting` (`:213-300`) take the full deps but only use `settingsService`. Narrow them to `Pick<ConsentBackfillDependencies, 'settingsService'>`.
  - Export a reporter that never rejects: with a settings service it routes an Error naming the missing services through `handleFailure`; without one it logs `${CONSENT_BACKFILL_FAILURE_MARKER}: …` at error level.
  - `readFailureCount` decodes through the shared decoder.
  - `grandfatherMacContacts` (`:165-188`): `imported` requires a non-empty string that `Date.parse` accepts. A non-empty malformed value logs a warning naming the setting key and is not evidence.
  - Every writer stores `new Date().toISOString()`: `AppleContactsWelcomeModal.tsx:99`, `useAppleSync.settings.ts:52`. Disconnect and reset clear the key to `null` (`SyncStateOperations.ts:364,420`).
- `src/services/kg/privacy/consentInterlock.ts` -- add `decodeConsentBackfillFailureCount(data: unknown): number | null`. `null` / `undefined` → 0; a non-negative safe integer → itself; anything else → `null`. It sits beside `CONSENT_BACKFILL_FAILURE_COUNT_KEY`, which already lives here for the renderer.
- `src/renderer/src/components/settings/panels/DiagnosticsPanel.tsx` -- delete the local `parseBackfillFailureCount` (`:45-53`; it accepts digit strings and rejects `null`). `loadBackfillFailures` (`:270-295`) uses the shared decoder; its `!result.success` / throw handling is unchanged.
- Tests:
  - `tests/unit/electron/initialization/consent-backfill.test.ts`: `buildConsentBackfillDeps` (`:669`), `scheduleConsentBackfill` (`:695`), failure counter (`:340`).
  - `tests/unit/components/settings/panels/DiagnosticsPanel.test.tsx` (`mockSettingsGet`, consent backfill describe `:307`).
  - `tests/unit/services/kg/privacy/consentInterlock.test.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `src/services/kg/privacy/consentInterlock.ts` -- add the counter decoder with a doc comment.
- [x] `src/electron/initialization/consent-backfill.ts` -- narrow the failure helpers, export the reporter, decode the counter, validate `lastImportAt`.
- [x] `src/electron/initialization/consent-backfill-wiring.ts` -- add the startup entry point.
- [x] `src/main/index.ts` -- call the entry point; remove unused imports; no net lines.
- [x] `src/renderer/src/components/settings/panels/DiagnosticsPanel.tsx` -- shared decoder; delete the local parser.
- [x] Tests -- one per I/O Matrix row:
  - decoder truth table;
  - entry point: deps present schedules; entity or consent missing increments the counter (fake settings store) and logs the marker at the threshold; settings missing logs the marker and never rejects;
  - `lastImportAt`: valid, empty, whitespace, malformed, non-string;
  - Diagnostics: absent counter shows neither alert; a malformed counter (including `'3'`) shows "unavailable".

**Acceptance Criteria:**

- Given a startup where the consent service is missing three times in a row, when Diagnostics opens, then it shows the consent-backfill failure warning.
- Given a store with no failure counter, when Diagnostics opens, then no consent-backfill alert is shown.
- Given only a malformed `lastImportAt` and write-back off, when the backfill runs, then no Mac Contacts consent is written and the seal is still set.

## Implementation Notes

- `startConsentBackfill(services)` (wiring) replaces the `main/index.ts` block (663 → 660 lines). When deps don't build, it lists the missing service names and calls `reportConsentBackfillUnavailable(missing, kgSettingsService ?? null)` fire-and-forget. With settings, that routes through `handleFailure`; without, it logs `CONSENT_BACKFILL_REPEATED_FAILURE: consent backfill could not run: missing …` at error level.
- The failure helpers take `FailureCounterDependencies` (`Pick<…, 'settingsService'>`). `readFailureCount` and `DiagnosticsPanel` both use `decodeConsentBackfillFailureCount`; the local `parseBackfillFailureCount` is deleted, so digit strings are now unreadable.
- `isImportTimestamp`: `''` is silent no-evidence. A non-empty unparseable value, including whitespace-only, logs a warning that names the key, not the value. V8's `Date.parse` accepts some loose strings (e.g. `'1'`), which still satisfies the spec rule; no writer produces them.
- Verification (orchestrator re-run): the spec unit command passes 3 files and 157 tests; `composition-root-gate` and `consent-single-writer` pass 18 tests; `typecheck`, `lint` and `check:components` are clean. Implementer mutation check: swapping back the old Diagnostics parser fails 3 tests, and the old `typeof === 'string'` evidence check fails 3.

- Review pass 1 patches (2026-10-09), applied by the same implementer:
  - **Sealed store:** `reportConsentBackfillUnavailable` reads the seal first (`isSealed(...).catch(() => false)`). On a sealed store it logs `Consent backfill not needed: … but the store is already sealed` and leaves the counter alone.
  - **`lastImportAt`:** must match `ISO_UTC_TIMESTAMP` (`YYYY-MM-DDTHH:mm:ss(.sss)Z`) before `Date.parse`. A well-shaped impossible date (`2026-02-30…`) still rolls over in V8; no writer produces one.
  - **One list:** `missingServices()` derives both the null check and the reported names from `REQUIRED_SERVICES`.
  - **Wording:** doc and log corrections (the reporter rejects only if logging throws; "cannot run … reporting it"; the marker comment).
  - **Tests:** a sealed healthy-startup test, sealed missing-service tests, numeric and loose `lastImportAt` cases; the redundant decoder assertion is dropped.
  - **Mutation checks (implementer):** deleting the post-schedule `return;` fails 2 tests; removing the seal check fails both sealed tests; removing the shape check fails 5 cases.
- Final verification (orchestrator):
  - The spec unit command passes 3 files and 166 tests.
  - `composition-root-gate` and `consent-single-writer` pass 18 tests.
  - `typecheck`, `lint` and `check:components` are clean.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-09): blind-hunter (B), edge-case-hunter (E), verification-gap (VG).

| #               | Finding                                                                                                                                                                                                                                                                  | Verdict | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Route  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| VG-o1 / B1 / E1 | On a SEALED store, a missing-service startup still increments the counter, and nothing ever resets it there. Three such startups, however far apart, leave a permanent false "failed 3 times in a row" Diagnostics warning.                                              | medium  | VG reproduced it on the real code: sealed, then missing / healthy alternating → counter 3, seal true. `runConsentBackfill` returns at the sealed check before the reset (`consent-backfill.ts:103-112`). Before this change a sealed store could not hold a non-zero counter. Only one reading fits the intent ("Diagnostics never learns the backfill cannot run"): on a sealed store it has nothing left to do, and the warning copy ("may remain available until a run succeeds") is true only while unsealed. The frozen matrix's missing-service row is read as the unsealed case. | patch  |
| B2 / E2 / E4    | `isImportTimestamp` relies on V8's lenient `Date.parse`, which accepts `'0'`, `'1'`, `'-1'`, `'2026'` and `'abc 2'`, so numeric junk still grandfathers Mac Contacts.                                                                                                    | medium  | Confirmed in Node by B and E. Every writer since `a0c38e2b4` stores `toISOString()`, so a strict ISO-8601 UTC pattern costs nothing. The frozen Never forbids grandfathering from a malformed timestamp.                                                                                                                                                                                                                                                                                                                                                                                | patch  |
| VG1             | The healthy-startup path never asserts that no failure is recorded; deleting the `return;` after `scheduleConsentBackfill` passes all 54 tests.                                                                                                                          | medium  | Pre-verified by VG mutation: on the unsealed fixture, the run's reset to 0 hides the reporter's write of 1. A sealed fixture would expose it.                                                                                                                                                                                                                                                                                                                                                                                                                                           | patch  |
| B5              | `REQUIRED_SERVICES` duplicates the three hand-written checks in `buildConsentBackfillDeps`; drift yields "missing " with no name.                                                                                                                                        | low     | `consent-backfill-wiring.ts`. Direct: derive the null check from the array.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | patch  |
| B3 / B4         | The docs and logs are stale. The reporter says "NEVER rejects", but it can when logging throws, and only the caller's `.catch` saves it. `buildConsentBackfillDeps` still logs "skipped". The marker comment says "logged once the failure count reaches the threshold". | low     | `consent-backfill.ts`, `consent-backfill-wiring.ts`. Direct doc and wording corrections.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | patch  |
| B6              | The acceptance test's closing `decodeConsentBackfillFailureCount(3) >= 3` re-checks the decoder and adds nothing.                                                                                                                                                        | low     | The loop already waits for the stored 3. The existing Diagnostics test covers data 3 → warning, and the shared decoder plus key tie them. Direct deletion.                                                                                                                                                                                                                                                                                                                                                                                                                              | patch  |
| VG2             | The production wiring (`main/index.ts:341` → `startConsentBackfill`) is untested; reverting it fails nothing.                                                                                                                                                            | medium  | `main/index.ts` is coverage-excluded and nothing in the suite runs `registerServiceHandlers`. A startup harness is beyond this change.                                                                                                                                                                                                                                                                                                                                                                                                                                                  | defer  |
| E3              | `startConsentBackfill` has no try/catch, so a synchronously throwing logger would escape into bootstrap.                                                                                                                                                                 | false   | A throwing logger is never shown to be reachable. The pre-change block called the same logging functions unguarded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | reject |
| B7              | When the whole services bag is missing, `registerServiceHandlers` returns before the backfill and no marker is logged.                                                                                                                                                   | low     | It already logs `Services not available after initialization`; with no handlers the app (and Diagnostics) is non-functional anyway.                                                                                                                                                                                                                                                                                                                                                                                                                                                     | reject |
| B8              | The absent-counter Diagnostics tests prove "no alert" only by timing.                                                                                                                                                                                                    | low     | VG's mutation (old parser restored) fails 3 of them today; a refresh-driven rewrite adds machinery.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | reject |

## Verification

**Commands:**

- `npx vitest run tests/unit/electron/initialization/consent-backfill.test.ts tests/unit/services/kg/privacy/consentInterlock.test.ts tests/unit/components/settings/panels/DiagnosticsPanel.test.tsx` -- expected: all pass
- `npm run typecheck && npm run lint && npm run check:components` -- expected: clean
