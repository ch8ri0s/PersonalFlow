---
title: 'DW: Apple write-back consent refusal fidelity (DW-166, DW-167, DW-169)'
type: 'bugfix'
created: '2026-10-15'
status: 'done'
baseline_revision: '78dbe5db812679adf26fa8f36a5cef6d8e8796bc'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/src/services/kg/CLAUDE.md'
warnings:
  - multiple-goals
  - oversized
deferred:
  - summary: >-
      The Settings "Process queue" toast always reports "0 change(s) synced" and success, even when entries failed.
    evidence: |-
      useAppleSync.ts:455-459 reads result.data.completed ?? result.data.total_processed, but processWriteBackQueue returns { processed, succeeded, failed } and the macContacts client applies no key transform, so the count is always 0. A drain halted mid-batch by consent (success: true, failed > 0) also shows the success toast. Predates DW-166/167/169.
    location: >-
      src/renderer/src/components/settings/panels/hooks/useAppleSync.ts:455
    severity: medium
  - summary: >-
      The consent-blocked integration card says "Access stopped because consent was withdrawn" for every CONSENT_REQUIRED, including never-granted (sealed + absent) states.
    evidence: |-
      IntegrationCard.tsx:167-171 renders the shared key integrations.consentRequiredMessage (en.json:1273, fr.json:966) whenever consentBlockReason is not CONSENT_UNAVAILABLE, across integrations, so never-granted users read a withdrawal they never made. DW-167's ledger note asked to "align copy in 62.6 surfacing"; the backend wording is now honest, but this renderer copy still is not.
    location: >-
      src/renderer/src/components/settings/panels/IntegrationCard.tsx:167
    severity: low
  - summary: >-
      Apple consent refusal messages name the internal identifier mac_contacts, which renderer toasts show verbatim, whereas the Gmail and plugin-activation refusals use display names.
    evidence: |-
      PRIVACY_CONSENT_REQUIRED_ERROR and PRIVACY_CONSENT_UNAVAILABLE_ERROR both start "Privacy consent for mac_contacts", and useAppleSync shows result.error in toasts and setError. The siblings read "Consent for Gmail ..." / "Consent for ${displayName} ...". Both Apple messages used this subject before this change; this bundle kept it, as replay hunk 60dc29295 did.
    location: >-
      src/plugins/apple-contacts/services/AppleContactsWriteBack.ts:280
    severity: low
---

<intent-contract>

## Intent

**Problem:** Apple's `CONSENT_REQUIRED` refusal says "has been revoked" even when consent was never granted (a sealed store with no record), unlike Gmail and plugin activation. A queue drain checks privacy consent only once, before dequeuing, so a withdrawal mid-batch still writes the rest to Apple. The auto-sync drain also types and logs `processWriteBackQueue` as `{ success, error? }`, which drops the refusal `code`, so a consent stop looks like a generic drain failure. (The seal/consent TOCTOU half of DW-169 is already fixed in `appleConsentGate.ts:143-155`, 6ce362cb3, PR #950.)

**Approach:** Use honest "missing or has been withdrawn" wording, under a constant renamed to match its code. Re-check consent before every queue entry after the first, and stop the batch the same way an OS permission revocation does. Widen the drain's port type, and log `code`.

## Boundaries & Constraints

**Always:** The new message is exactly `'Privacy consent for mac_contacts is missing or has been withdrawn'`. `CONSENT_UNAVAILABLE` keeps `'Privacy consent for mac_contacts could not be read'`. The refusal shape stays `{ success: false, error, code }`. `writeBackEnabled`-first ordering (AC6 row 4) and the pre-dequeue gate stay unchanged. A mid-drain consent stop fails the current entry and every later one with `consentRefusal(decision).error`, and neither reads nor writes them. `AppleContactsWriteBack.ts` stays under eslint `max-lines` (500 counted lines) with no `eslint-disable`.

**Never:** Do not edit the deferred-work ledger. Do not change `appleConsentGate.ts` logic (comment-only edits are fine). Do not re-check before entry 0, which the pre-dequeue gate already covers. Do not move code across SPDX licence headers (the gate is EUPL, write-back is Commercial). Do not add a re-export shim for the old constant name.

## I/O & Edge-Case Matrix

| Scenario                           | Input / State                                                                      | Expected Output / Behavior                                                                                                                                      | Error Handling |
| ---------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Mid-drain withdrawal               | 3 entries; the gate allows; the re-check before entry 2 returns `CONSENT_REQUIRED` | q1 completed; q2 and q3 `markFailed` with the REQUIRED message; c2 and c3 never read; `{success:true,data:{processed:3,succeeded:1,failed:2}}`; consent read 2× | no throw       |
| Mid-drain unreadable               | same, but the re-check returns `CONSENT_UNAVAILABLE`                               | q2 and q3 failed with the "could not be read" message                                                                                                           | no throw       |
| Consent holds                      | n entries, all `allow`                                                             | today's behaviour; consent read n× (the gate plus n-1 re-checks)                                                                                                | —              |
| Single entry                       | 1 entry                                                                            | consent read exactly once                                                                                                                                       | —              |
| Permission revoked at entry 1 of 3 | upload throws not-authorized                                                       | unchanged: q1 gets its own error, q2 and q3 get `'Permission revoked'`; no re-check after the halt (consent read 1×)                                            | —              |
| Never granted, sealed              | any gated entrypoint                                                               | `{success:false,error:<new message>,code:'CONSENT_REQUIRED'}`                                                                                                   | —              |
| Auto-sync drain refused            | `processWriteBackQueue` → `{success:false,error,code:'CONSENT_REQUIRED'}`          | `logger.warn('Auto-sync: write-back queue drain failed', {error, code:'CONSENT_REQUIRED'})`                                                                     | never throws   |
| Auto-sync generic failure          | `{success:false,error:'not configured'}`                                           | the same warn, with `code: undefined`                                                                                                                           | never throws   |

</intent-contract>

## Code Map

- `src/plugins/apple-contacts/services/AppleContactsWriteBack.ts` — 491/500 counted lines. `PRIVACY_CONSENT_REVOKED_ERROR` :276-281; `consentRefusal` :291-307 (in both branches `code === decision`, so it collapses to one return); `WriteBackDeps.checkMacContactsConsent` doc :330-336; `failRemainingEntries` :623-635; `processQueueEntries` :637-686 (its Pick lacks `checkMacContactsConsent`); `processWriteBackQueue` :691-734 (gate :706-709, then dequeue → `processQueueEntries` inside a try).
- `src/plugins/apple-contacts/services/appleConsentGate.ts:39-50` — the comment cites `PRIVACY_CONSENT_REVOKED_ERROR`; read-only otherwise. `evaluateMacContactsConsent` never throws (its catch → `CONSENT_UNAVAILABLE`).
- `src/plugins/apple-contacts/services/AutoSyncWriteBackDrain.ts:27-29,48-53` — port type and warn log. Wired from `src/plugins/apple-contacts/index.ts:464` with the real `AppleContactsSyncService`, whose `processWriteBackQueue` (:651-659) returns a `ServiceResult` (`code?: number | string`).
- `consentRefusal` consumers (behaviour unchanged): `connector/AppleContactsConnector.ts:23,103` and `AppleContactsSyncService.ts:416`.
- `WriteBackQueueRepository.markFailed` (:191) sets `failed`, `error_message`, `retry_count+1`. Settings "retry failed" (`macContacts:retryFailedWriteBacks`) re-pends them, so recovery matches `permissionRevoked`.
- Old-wording and old-name pins: `tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts:671,730,813`; `…/AppleContactsSyncService.consentGate.test.ts:35,40,205-209`; `…/appleConsentGate.test.ts:213-218`; `tests/unit/connectors/AppleContactsConnector.test.ts:15,256,297`; `tests/integration/plugins/consent-revoke-gate.test.ts:440,449,455,752` (`REVOKED_ERROR`, used at :777,:801,:883).
- Integration harness: `importAndEnqueueEdit` (:217-244) hard-codes Marie Dupont; real `ConsentService` via `makeConsentService()`; `bridgeMocks.update` is the only write seam (`connector` is null). In this harness the store is unsealed, so absent consent allows.
- Reference hunks (replay selectively): `git show 60dc29295 df8268787` on `backup/pearl-hare-pre-rebuild-20261015`.

## Tasks & Acceptance

**Execution:**

- `src/plugins/apple-contacts/services/AppleContactsWriteBack.ts` -- rename the constant to `PRIVACY_CONSENT_REQUIRED_ERROR` with the new wording and an honest doc. Collapse `consentRefusal` to pick the message and return `code: decision`, dropping the now-unused `CONSENT_UNAVAILABLE_CODE` import. Add `checkMacContactsConsent` to `processQueueEntries`' Pick and re-check before every entry `i > 0`. Generalise `failRemainingEntries` to `(repo, entries, { startIndex, reason })`. Update the `processQueueEntries` and `checkMacContactsConsent` docs (DW-169) -- the core fix.
- `src/plugins/apple-contacts/services/appleConsentGate.ts` -- comment-only: point at `PRIVACY_CONSENT_REQUIRED_ERROR` -- keep the docs truthful.
- `src/plugins/apple-contacts/services/AutoSyncWriteBackDrain.ts` -- `processWriteBackQueue(): Promise<Pick<ServiceResult<unknown>, 'success' | 'error' | 'code'>>`, and add `code: result.code` to the warn payload -- DW-166.
- `tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts` -- repin the three strings. Add mid-drain REQUIRED and UNAVAILABLE tests (assert marks, the ids never read, upload count, consent call count) and a consent-holds n-entry call-count test. Assert one consent read on the permission-revoked test -- I/O matrix.
- `tests/unit/plugins/apple-contacts/services/AppleContactsSyncService.consentGate.test.ts`, `…/appleConsentGate.test.ts`, `tests/unit/connectors/AppleContactsConnector.test.ts` -- update to the new name and string -- the rename.
- `tests/unit/plugins/apple-contacts/services/AutoSyncWriteBackDrain.test.ts` -- assert the warn payload carries the code for the consent refusal, and `code: undefined` for the generic failure -- DW-166.
- `tests/integration/plugins/consent-revoke-gate.test.ts` -- repin the strings (rename `REVOKED_ERROR` → `REQUIRED_ERROR`). Give `importAndEnqueueEdit` an optional `familyName`. Add the real-services mid-drain test from the AC below.

**Acceptance Criteria:**

- Given a real `ConsentService` grant, `writeBackEnabled` on, and two queued edits for distinct contacts, when consent is revoked through the real `ConsentService` inside the first `bridge.update` call, then `syncService.processWriteBackQueue()` returns `{success:true,data:{processed:2,succeeded:1,failed:1}}`, `bridge.update` ran exactly once, and the unwritten contact's `write_back_queue` row is `failed` with `error_message` equal to the new REQUIRED message.
- Given the finished change, when `src/` and `tests/` are grepped for `mac_contacts has been revoked` or `PRIVACY_CONSENT_REVOKED_ERROR`, then nothing matches.
- Given the finished change, when eslint runs on `AppleContactsWriteBack.ts`, then it passes `max-lines` with headroom (≤ 495 counted) and no disable comment.

## Spec Change Log

## Review Triage Log

### 2026-10-15 — Review pass

- verdicts: 23 findings — high 0, medium 1, low 12, false 10, maybe-false 0
- findings:
  - `[low]` `[reject]` Blind: a mid-drain refusal marks never-attempted entries `failed` instead of re-pending them, unlike the pre-dequeue gate — Real, but the intent mandates it: "stops the batch the same way permissionRevoked does", and that path bulk-fails via `markFailed`. Requeue semantics are excluded by the intent.
  - `[false]` `[reject]` Blind: a mid-drain halt returns `success:true` with no code, so it looks like N ordinary write failures — Each halted row stores the refusal message in `error_message`, and `markFailed` logs it (`WriteBackQueueRepository.ts:202-205`), so it is distinguishable. The `success:true` + counts shape is the intent-mandated permissionRevoked shape.
  - `[low]` `[reject]` Blind: the re-check runs before an entry's reads, not right before the native write, which leaves a within-entry window — Real but narrow. Any check leaves some check-to-write window, and the intent specifies a re-check "between entries". A pre-write check inside `executeSyncToApple` adds a branch and is not worth it for a millisecond window.
  - `[false]` `[reject]` Blind: a rejecting re-check after dequeue strands entries `processing` and breaks never-throw — The only production wiring, `AppleContactsSyncService.checkMacContactsConsent` (:627-643), never rejects: missing ports → `CONSENT_UNAVAILABLE`, and `evaluateMacContactsConsent` catches every throw. `processWriteBackQueue`'s try/catch would also turn a rejection into a ServiceResult, not a crash.
  - `[false]` `[reject]` Blind: `consentRefusal` passes `decision` through as `code` with a non-exhaustive ternary, so a third member would mismatch — `ConsentDecision` is closed (`appleConsentGate.ts:36-37`), so `Exclude<…,'allow'>` admits exactly two values, both mapped correctly. The pre-change ternary had the same non-exhaustive shape.
  - `[false]` `[reject]` Blind: the rename and wording were only swept where the compiler sees them (renderer text matching, old rows) — A repo-wide grep (ts/tsx/js/cjs/json, excluding build output) finds no `PRIVACY_CONSENT_REVOKED_ERROR` or old text. `useAppleSync` only displays `result.error`. The old consent text was never written to queue rows, because the pre-dequeue refusal marks nothing.
  - `[false]` `[reject]` Blind: an English sentence in `write_back_queue.error_message` breaks i18n, and Settings cannot tell consent halts apart — No renderer file reads write-back `error_message` (grep of `src/renderer`), so nothing user-facing is untranslated. A reason string matches the mandated permissionRevoked path (`'Permission revoked'`).
  - `[false]` `[reject]` Blind: the auto-sync drain warns on every tick while consent is withdrawn — `runEngineOnce` checks consent first and returns before the drain (`index.ts:431-437`, info log with code), so the drain sees a consent refusal only in a race. `code: undefined` on a generic failure is harmless.
  - `[low]` `[patch]` Blind: the "matches the Gmail and plugin activation refusals" wording-parity claim is prose only, and overclaims — The subjects differ ("Privacy consent for mac_contacts" vs "Consent for Gmail"). Patched: the doc now says the message shares their "missing or has been withdrawn" wording.
  - `[low]` `[patch]` Blind: test gaps — (a) the integration case covers 2 entries and REQUIRED only; (b) the unit halt always lands at index 1, so a hard-coded `startIndex: 1` would pass; (c) `queueRow` uses `.get()` by `contact_id` — (a) is covered at unit level (UNAVAILABLE, multi-entry). (c) is refuted: each seeded contact has exactly one queue row, the same pattern as the existing tests. (b) is real. Patched: the mid-drain `it.each` now uses 4 entries with the refusal before q3, asserting q1/q2 completed, q3/q4 failed, only c1/c2 read and uploaded, and 3 consent reads.
  - `[low]` `[patch]` Blind: the `failRemainingEntries` doc "without reading or writing them" is ambiguous (it writes queue rows) — Patched: it now says it marks the entries' queue rows failed without reading or writing their contacts in the KG or Apple.
  - `[low]` `[patch]` Edge: a mid-drain halt bumps `retry_count` on never-attempted entries, so after 3 halts `retryFailed(3)` skips them and the doc's "retry failed re-pends them" is false — The behaviour is the intent-mandated permissionRevoked semantics (`markFailed` :191-199; handler default `maxRetries ?? 3`, `macContactHandlers.ts:424`), but the doc overclaimed. Patched: the `checkMacContactsConsent` doc now says retry re-pends them only while under the cap, and that each halt counts as a retry, as with a permission revocation. Shares a root cause with the Verification-gap retry finding.
  - `[false]` `[reject]` Edge: `checkMacContactsConsent` rejecting in-loop leaves entries `processing` for good — The production port never rejects (see the Blind rejected-re-check row).
  - `[low]` `[reject]` Edge: `markFailed` throwing partway through a bulk fail strands later entries — This predates the change (the same loop existed for permission revocation, and `markCompleted` has the same exposure). It needs a DB write failure mid-loop, which is unlikely in everyday use, and the fix adds per-entry guards.
  - `[low]` `[reject]` Edge: a revocation after the consent read but before the native write lets one more contact be written — Same as the Blind within-entry-window row: inherent to any check, and the intent specifies "between entries".
  - `[false]` `[reject]` Edge: a mid-drain halt on auto-sync goes completely unlogged — `markFailed` logs `'Write-back entry failed'` with the refusal message for every halted entry (`WriteBackQueueRepository.ts:202-205`).
  - `[false]` `[reject]` Edge: non-exhaustive `consentRefusal` mapping — Same as the Blind `consentRefusal` row: closed two-value domain, correctly mapped.
  - `[low]` `[patch]` Verification-gap (other): a consent stop uses up a retry on never-attempted entries, and the doc line holds only below the cap — Same root cause as the Edge retry row. Patched by the same doc correction.
  - `[medium]` `[defer]` Verification-gap (other): the Process-queue toast always reports 0 and success, even when entries failed — `useAppleSync.ts:455-459` reads `data.completed ?? data.total_processed`, but `processWriteBackQueue` returns `{processed, succeeded, failed}`. The bug predates this diff. Deferred.
  - `[low]` `[defer]` Intent (R1d): the consent-blocked card copy "Access stopped because consent was withdrawn" also shows for never-granted (sealed + absent) states — The shared key `integrations.consentRequiredMessage` (`en.json:1273`, `fr.json:966`) is rendered for every `CONSENT_REQUIRED` (`IntegrationCard.tsx:167-171`), across integrations. Predates this change. Deferred.
  - `[low]` `[defer]` Intent (R1c): Apple refusal messages name the internal identifier `mac_contacts` (toasts show it verbatim) where the siblings use display names — The subject was already `mac_contacts` in both messages before the change. Keeping it follows the referenced replay hunk 60dc29295. Deferred.
  - `[low]` `[reject]` Intent: DW-169 leaves a within-entry window, and halted entries are failed rather than re-pended (R2a vs R2b) — Descriptive divergence. The intent chooses both "between entries" and "the same way permissionRevoked does". See the matching Blind rows.
  - `[false]` `[reject]` Intent (R3b): a mid-drain stop is not code-logged by the drain, and the drain test is isolated — The intent names the `:50-52` log line (R3a), which the diff implements and tests. The engine pass refuses before the drain (`index.ts:431-437`), and mid-drain halts are logged per entry by `markFailed`.

## Design Notes

The wording keeps the `Privacy consent for mac_contacts` prefix, which pairs it with the UNAVAILABLE message, and takes the honest tail Gmail and activation use. Replayed reference 60dc29295 chose the same. The rename is in scope: a constant named REVOKED that also covers "never granted" is how DW-167 happened. Every reader is touched anyway when the string is repinned. Collapsing `consentRefusal` is what pays for the re-check within the line budget, without a cross-module extraction. The loop sketch:

```ts
let halt: { startIndex: number; reason: string } | null = null;
for (let i = 0; i < entries.length; i++) {
  const decision = i > 0 ? await deps.checkMacContactsConsent() : 'allow';
  if (decision !== 'allow') {
    halt = { startIndex: i, reason: consentRefusal(decision).error };
    break;
  }
  // …attempt, mark…
  if (permissionRevoked) {
    halt = { startIndex: i + 1, reason: 'Permission revoked' };
    break;
  }
}
if (halt)
  failed += await failRemainingEntries(deps.writeBackRepo, entries, halt);
```

## Verification

**Commands:**

- `npx vitest run tests/unit/plugins/apple-contacts tests/unit/connectors/AppleContactsConnector.test.ts` -- expected: all pass
- `npx vitest run tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: all pass
- `npm run typecheck` -- expected: exit 0
- `npx eslint --no-warn-ignored --pass-on-unpruned-suppressions src/plugins/apple-contacts <each changed test file>` -- expected: exit 0 (test dirs are globally ignored, so name files explicitly; a subset run needs the suppressions flag `npm run lint` passes)
- `grep -rn "mac_contacts has been revoked\|PRIVACY_CONSENT_REVOKED_ERROR" src tests` -- expected: no output

## Auto Run Result

Status: done

**Summary:** Apple write-back consent refusals now say exactly what happened, end to end:

- **DW-167:** a `CONSENT_REQUIRED` refusal now reads "Privacy consent for mac_contacts is missing or has been withdrawn". The constant is renamed `PRIVACY_CONSENT_REQUIRED_ERROR` to match its code, and `consentRefusal` collapses to `code: decision`.
- **DW-169:** a queue drain re-checks `mac_contacts` consent before every entry after the first. A mid-drain withdrawal (or an unreadable store) fails the current entry and every later one with the refusal message, without reading or writing them, the same way a permission revocation stops the batch. The seal TOCTOU half was already fixed on dev (6ce362cb3) and was re-verified.
- **DW-166:** the auto-sync drain types `processWriteBackQueue` as `Pick<ServiceResult, 'success'|'error'|'code'>` and logs `code`, so a consent refusal is distinguishable from a generic drain failure.

**Files changed:**

- `src/plugins/apple-contacts/services/AppleContactsWriteBack.ts`: renames the constant and changes its wording; compacts `consentRefusal`; adds the mid-drain consent re-check and a generalised `failRemainingEntries` halt. Counts 492/500 for max-lines.
- `src/plugins/apple-contacts/services/AutoSyncWriteBackDrain.ts`: widens the port type and adds `code` to the warn payload.
- `src/plugins/apple-contacts/services/appleConsentGate.ts`: comment now points at the renamed constant.
- `tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts`: repins the strings. Adds tests for a mid-drain REQUIRED or UNAVAILABLE halt at index 2, and for 1- and 4-entry drains reading consent once per entry while it holds. The permission-revoked test now pins a single consent read.
- `tests/unit/plugins/apple-contacts/services/AutoSyncWriteBackDrain.test.ts`: asserts the warn payload carries the code (consent refusal) and `code: undefined` (generic failure).
- `tests/unit/plugins/apple-contacts/services/AppleContactsSyncService.consentGate.test.ts`, `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts`, `tests/unit/connectors/AppleContactsConnector.test.ts`: updated for the rename and the new wording.
- `tests/integration/plugins/consent-revoke-gate.test.ts`: repins the strings and gives `importAndEnqueueEdit` an optional `familyName`. Adds a real-services test: consent revoked through `ConsentService` during the first `bridge.update`; one write happens, and the other row is `failed` with the REQUIRED message.

**Review findings (23):**

- **Patches applied (4 entries, all `low`):**
  - the retry-cap doc overclaim (Edge and Verification-gap, grouped);
  - the wording-parity doc overclaim;
  - the ambiguous `failRemainingEntries` doc;
  - a unit test now halts past index 1, so a hard-coded `startIndex` mutant fails.
- **Deferred (3):**
  - the Process-queue toast count/key mismatch (medium, predates this change);
  - the consent-blocked card copy saying "withdrawn" for never-granted states (low);
  - the `mac_contacts` identifier in user-visible refusal text (low).
- **Rejected:**
  - 10 `false` findings: a rejecting re-check (the production port never rejects); a consent halt being indistinguishable or unlogged (`markFailed` logs the reason); `consentRefusal` exhaustiveness (closed two-value domain); stale renderer or row text (none found); i18n of `error_message` (never rendered); a warn on every tick (the engine pass refuses first); a missing drain code-log on mid-drain stops (out of the intent's `:50-52` surface).
  - 5 `low` findings: failing instead of re-pending halted entries, and the remaining within-entry window (intent-mandated, twice from Blind/Intent and once from Edge); a `markFailed` throw mid bulk-fail (predates this change, unlikely, needs added guards).

**Follow-up review recommendation:** `false`. This first pass patched 0 high, 0 medium and 4 low entries.

**Verification:**

- `npx vitest run tests/unit/plugins/apple-contacts tests/unit/connectors/AppleContactsConnector.test.ts`: 27 files / 420 tests passed.
- `npx vitest run tests/integration/plugins/consent-revoke-gate.test.ts`: 35/35 passed.
- `npm run typecheck`: exit 0.
- `npx eslint --no-warn-ignored --pass-on-unpruned-suppressions src/plugins/apple-contacts <changed test files>`: exit 0.
- `prettier --check` on changed src/tests: clean.
- The stale-name/wording grep over `src` and `tests`: no output.
- The matrix audit passed: every I/O row is covered by a test that ran and passed.

**Residual risks:**

- A withdrawal can still land between an entry's re-check and its native write. That window is inherent to any check, and the intent asked for a re-check between entries.
- Mid-drain halts consume one retry per halted entry, the same as permission revocations.
- `tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts:95` (`makeSourceRecord` missing `source`) has a type error in the test file that predates this change. Test files are outside `npm run typecheck`.
