---
title: 'Close Gmail OAuth-callback and 401-refresh consent leaks (DW-158, DW-178)'
type: 'bugfix'
created: '2026-10-06'
status: 'done'
baseline_revision: 'f97385676e01a514f28237227e7f011f5dca09b1'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred:
  - summary: >-
      Loopback OAuth callback failures (now including consent refusals) still serve the browser "Authorization Successful" page and leave the renderer waiting on a pending Integration.
    evidence: |-
      The registered loopback handler in GmailOAuthService.startOAuthFlow returns normally when handleCallback fails, so OAuthRedirectHandler takes its success branch. This happens for every handleCallback failure (invalid state, exchange error), so it predates this change.
    location: >-
      src/plugins/gmail/services/oauth/GmailOAuthService.ts startOAuthFlow registerCallback handler
    severity: medium
  - summary: >-
      No renderer surface reads the Gmail scan progress error_code, so a consent-stopped scan shows only the raw message, with no grant-consent call to action.
    evidence: |-
      grep for error_code/errorCode under src/renderer/src finds only AIAssistant chat types; GmailScanProgress and DataSourceScanProgress do not read it. Pre-existing UI gap.
    location: >-
      src/renderer/src (Gmail scan progress components)
    severity: medium
  - summary: >-
      The gmail:completeOAuth IPC handler drops result.code on failure, unlike gmail:startOAuth, which forwards it.
    evidence: |-
      gmailHandlers.ts completeOAuth returns only { success:false, error }. Its only consumer, OAuthCallback.tsx, renders result.error and never reads a code, so nothing is observable today. Out of the spec's IPC-contract boundary.
    location: >-
      src/plugins/gmail/handlers/gmailHandlers.ts gmail:completeOAuth
    severity: low
---

<intent-contract>

## Intent

**Problem:** Two Gmail paths still ignore the `gmail` consent gate's code. (1) The OAuth callback — both the `gmail:completeOAuth` IPC path (`GmailService.handleCallback`) and the RFC 8252 loopback callback registered inside `GmailOAuthService.startOAuthFlow` — exchanges the code and writes tokens to the keychain even when consent was revoked between start and callback. (2) When a scan batch hits a 401, `handleGmailBatchError` calls the (already gated) `refreshTokens`, but on a consent refusal it reports the generic "Authentication expired. Please re-connect Gmail." and the raw 401 is rethrown, so `scanProgress.error_code` never carries `CONSENT_*`; the background `startScan` catch also rewrites progress without a code.

**Approach:** Consult the consent gate at the single choke point `GmailOAuthService.handleCallback` (gate injected by `GmailService`), refusing before state lookup, token exchange, or keychain write with `{ success:false, error, code }`. In `handleGmailBatchError`, when the refresh result carries a `CONSENT_*` code, throw `ConsentGatedError(code, error)` so it flows to `applyGmailScanError`; make the background catch in `GmailScanService.startScan` reuse `applyGmailScanError` so the code survives.

## Boundaries & Constraints

**Always:** Refusal returns/propagates the exact gate code (`CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`). Gate is re-read per callback (no memoisation). Non-consent refresh failures keep today's generic re-connect behaviour and return `false`.

**Never:** No change to the gate/interlock semantics, the IPC handler contract, renderer, or the deferred-work ledger. Do not gate inside `GmailOAuthService.refreshTokens` (the facade already gates; double-blocking granted callers is a documented non-goal).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Callback, consent revoked | `handleCallback(code,state)`, gate refuses | `{success:false, code:CONSENT_REQUIRED}`; no `fetch`, no `setPassword`, no `getEntity` | Logged warn |
| Callback, store unreadable | gate returns `CONSENT_UNAVAILABLE` | `{success:false, code:CONSENT_UNAVAILABLE}`; no token exchange | Logged warn |
| Loopback callback, consent revoked | registered loopback handler fires | same refusal; `onOAuthCompleted` listeners not notified | — |
| Callback, consent granted | gate allows | existing flow unchanged | — |
| 401 + refresh refused by consent | `refreshTokens` → `{success:false, code}` | throws `ConsentGatedError` with that code; scan progress ends `status:'error'`, `error_code` = code | — |
| 401 + refresh fails generically | `refreshTokens` → `{success:false}` or throws | returns `false`, "Authentication expired…" message, no `error_code` | unchanged |

</intent-contract>

## Code Map

- `src/plugins/gmail/services/oauth/GmailOAuthService.ts` -- constructor (:80) builds sub-service; `startOAuthFlow` registers loopback handler calling `this.handleCallback` (:197-218) — bypasses the facade; `handleCallback` (:285-385) does state retrieve → `exchangeCodeForTokens` → `tokenStore.store`. Choke point for both entry paths.
- `src/plugins/gmail/services/GmailService.ts` -- facade; constructs `GmailOAuthService` (:82); `handleCallback` (:113-123) pure delegate; `startOAuthFlow`/`refreshTokens` show the refusal idiom (`logger.warn` + `{success:false,error,code}`).
- `src/plugins/gmail/services/gmailConsentGate.ts` -- `GmailConsentGate` type (`() => Promise<GmailConsentRefusal|null>`). Read-only.
- `src/plugins/gmail/services/GmailScanHelpers.ts` -- `handleGmailBatchError` (:205-243) 401 branch; `applyGmailScanError` (:282) already maps `ConsentGatedError.code` → `scanProgress.error_code`.
- `src/plugins/gmail/services/gmailScan/messageProcessor.ts` -- `runBatchIteration` (:139-149) awaits `handleGmailBatchError` inside its catch; a throw there propagates to `executeScan`'s catch. Read-only.
- `src/plugins/gmail/services/GmailScanService.ts` -- background `.catch` in `startScan` (:211-219) overwrites status/message only; `executeScan` catch (:419) uses `applyGmailScanError`.
- `src/services/kg/privacy/consentInterlock.ts` -- `ConsentGatedError`, `CONSENT_REQUIRED_CODE`, `CONSENT_UNAVAILABLE_CODE`. Read-only.
- `tests/unit/plugins/gmail/services/GmailService.consentGate.test.ts` -- real-gate harness `buildService` (:52); add callback tests here.
- `tests/unit/services/integrations/gmail/GmailScanRefresh.test.ts` -- `callHandleBatchError` (:1002); existing 401 test (:1170); `createMockGmailService` (:125) lacks `refreshTokens`.

## Tasks & Acceptance

**Execution:**
- `src/plugins/gmail/services/oauth/GmailOAuthService.ts` -- accept optional 4th ctor param `consentGate?: GmailConsentGate` (type-only import); at the top of `handleCallback`, if present and refusing, warn-log and return `{success:false,error,code}` before any other work -- one choke point covers IPC and loopback.
- `src/plugins/gmail/services/GmailService.ts` -- pass `consentGate` into `GmailOAuthService`; update `handleCallback` doc comment to state the gate is enforced in the delegate -- avoids double gate reads.
- `src/plugins/gmail/services/GmailScanHelpers.ts` -- in the 401 branch, capture the refresh result; if its `code` is `CONSENT_REQUIRED`/`CONSENT_UNAVAILABLE`, throw `ConsentGatedError(code, error ?? fallback)` outside the try -- propagates code to `applyGmailScanError`.
- `src/plugins/gmail/services/GmailScanService.ts` -- replace the background `.catch` body's inline progress mutation with `applyGmailScanError` (keep the `logger.error`) -- background path no longer drops `error_code`.
- `tests/unit/plugins/gmail/services/GmailService.consentGate.test.ts` -- add `handleCallback` suite: revoked → `CONSENT_REQUIRED`, unreadable → `CONSENT_UNAVAILABLE`, neither touches fetch/keychain/state; loopback handler path refuses and does not emit `onOAuthCompleted`.
- `tests/unit/services/integrations/gmail/GmailScanRefresh.test.ts` -- 401 + consent-refused refresh rejects with `ConsentGatedError` carrying each code; full-scan test asserts final progress `error_code`; generic refresh failure still returns `false` without `error_code`.

**Acceptance Criteria:**
- Given consent was revoked after `startOAuthFlow`, when Google redirects to the loopback callback, then no token exchange or keychain write happens and `gmail:oauth:completed` is not emitted.
- Given a scan in progress whose consent is revoked, when the next batch 401s and refresh is refused, then the emitted scan progress has `status:'error'` and `error_code` equal to the gate's code.

## Spec Change Log

## Review Triage Log

### 2026-10-06 — Review pass
- verdicts: 19 findings — high 0, medium 4, low 7, false 8, maybe-false 0
- findings:
  - `[false]` `[reject]` BH: background catch applies/emits the scan error twice — the old background catch also re-set status/message and re-emitted after executeScan's catch, so the emit count is unchanged; the second applyGmailScanError sees activityId=null and does not double-fail the activity.
  - `[low]` `[reject]` BH: the refused callback leaves the PKCE state/verifier in the keychain — real, but every abandoned flow already behaves this way (retrieve is the only cleanup); the verifier is useless without Google's single-use code; the fix needs extra delete error handling to keep the code; a revocation inside the 10-min window is rare.
  - `[medium]` `[defer]` BH: a loopback refusal still serves the "Authorization Successful" page and the UI waits — the success page is served for every handleCallback failure, so this predates the change; deferred.
  - `[low]` `[patch]` BH: consentGate is optional in GmailOAuthService — a future composition root would silently reopen DW-158, against GmailService's documented required-gate invariant. Patched: parameter now required with a throw guard; the 3 GmailOAuthService.test.ts sites pass an allowing gate.
  - `[false]` `[reject]` BH: the gate is awaited outside try — the gate is now a required GmailConsentGate, and the only implementation (createGmailConsentGate) catches every error and fails closed; the existing facade methods use the same shape.
  - `[medium]` `[defer]` BH: the renderer never reads the scan error_code — confirmed by grep; a pre-existing UI gap the intent does not ask for (its surface is scanProgress.error_code); deferred.
  - `[low]` `[reject]` BH: stale Code Map line numbers — the fix would be a spec edit.
  - `[low]` `[reject]` BH: the fallback refusal message is a third copy of the wording — unreachable in practice (the gate always supplies `error`); the fix means exporting new constants, which is more than a direct correction.
  - `[medium]` `[defer]` ECH: browser success page on loopback refusal — same root cause as the deferred BH loopback row; grouped and shares that defer entry.
  - `[low]` `[reject]` ECH: state not deleted, so it could be replayed after a re-grant — any replay within the expiry window happens after consent is granted again, which is legitimately allowed; the leak half is handled in the BH row above.
  - `[false]` `[reject]` ECH: a throwing gate breaks the ServiceResult contract — same refutation as the BH gate-outside-try row.
  - `[false]` `[reject]` ECH: double emission — same refutation as the first BH row.
  - `[low]` `[reject]` ECH (claim): the spec's premise that the background catch drops error_code is inaccurate for errors inside executeScan's try — true, the change only matters for throws before the try (getLastScanTimestamp); the fix would be a spec edit.
  - `[low]` `[patch]` VG: no test pins failActivity on the background-catch path — patched: added a test with a mock ActivityRegistryService; executeScan rejects and failActivity('act-1', message) is called once. Mutation-checked by reverting GmailScanService.ts.
  - `[false]` `[reject]` IA-1: the gate sits in GmailOAuthService, not the facade — the facade tests call GmailService.handleCallback and observe the refusal; the behavior holds at the named surface and also covers loopback.
  - `[medium]` `[defer]` IA-2: gmail:completeOAuth drops result.code — verified; the only consumer (OAuthCallback.tsx) renders only result.error, so nothing is observable today, and the handler shape predates this change; deferred (logged as low in frontmatter).
  - `[false]` `[reject]` IA-3: the full-scan test reaches error_code via executeScan's catch, not the background catch — both paths are covered; the background catch has its own test.
  - `[false]` `[reject]` IA-4: refresh half of DW-158 untouched — GmailService.refreshTokens was already gated before this change, with tests in GmailService.consentGate.test.ts.
  - `[false]` `[reject]` IA-5: gmail:oauth:completed forwarding not exercised — the IPC layer forwards only via onOAuthCompleted listeners, and the test proves the listener is never invoked.

## Verification

**Commands:**
- `npx vitest run tests/unit/plugins/gmail tests/unit/services/integrations/gmail tests/unit/oauth tests/unit/handlers/gmailHandlers.test.ts` -- expected: all pass
- `npm run typecheck` -- expected: no errors
- `npx eslint <changed files>` -- expected: no errors

## Auto Run Result

Status: done

**Summary:** Closed both Gmail consent-enforcement leaks. The OAuth callback is now consent-gated at its single choke point, `GmailOAuthService.handleCallback`, which covers both `gmail:completeOAuth` and the RFC 8252 loopback callback. A refusal returns the exact `CONSENT_*` code before any state lookup, token exchange, or keychain write, and no completion event fires. When a scan batch hits a 401 and the token refresh is refused by consent, `handleGmailBatchError` now throws `ConsentGatedError` with the gate's code, so the code reaches `scanProgress.error_code`. The `startScan` background catch now reuses `applyGmailScanError`.

**Files changed:**
- `src/plugins/gmail/services/oauth/GmailOAuthService.ts` — required `consentGate` ctor param; gate check at top of `handleCallback`.
- `src/plugins/gmail/services/GmailService.ts` — passes gate into the OAuth sub-service; doc on `handleCallback`.
- `src/plugins/gmail/services/GmailScanHelpers.ts` — 401 branch extracted to `handleGmailAuthError`; throws `ConsentGatedError` on consent-refused refresh.
- `src/plugins/gmail/services/GmailScanService.ts` — background `.catch` uses `applyGmailScanError` (keeps `error_code`, fails activity).
- `tests/unit/plugins/gmail/services/GmailService.consentGate.test.ts` — callback refusal tests (revoked, unreadable, granted) and the loopback path.
- `tests/unit/plugins/gmail/services/oauth/GmailOAuthService.test.ts` — constructions pass an allowing gate.
- `tests/unit/services/integrations/gmail/GmailScanRefresh.test.ts` — 401 consent-refusal (both codes), generic failure, full-scan error_code, background catch, failActivity tests.

**Review findings:** 19 total. 2 patched: the required gate (low) and the failActivity test (low). 4 deferred findings in 3 entries: the loopback success page (2 findings), renderer error_code, and completeOAuth code forwarding. 13 rejected, each with its reason in the Review Triage Log above.

**Follow-up review recommendation:** false. This first pass patched 0 high and 0 medium findings (2 low).

**Verification:** I ran the spec's vitest command: 27 files, 634 passed and 1 skipped. `npm run typecheck` exited 0. `eslint --pass-on-unpruned-suppressions` on the changed source files exited 0. Every row of the I/O matrix is covered by a test that passed.

**Residual risks:** The three deferred items above. A refused callback leaves its OAuth state to expire, the same way an abandoned flow does.

