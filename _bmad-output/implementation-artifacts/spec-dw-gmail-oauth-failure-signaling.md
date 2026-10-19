---
title: 'Gmail loopback OAuth failures report as failures end to end (DW-201, DW-203)'
type: 'bugfix'
created: '2026-10-16'
status: 'done'
baseline_revision: 'cd65b90b3d488ce70a3722276c9d0f8b33674bfa'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: ['multiple-goals', 'oversized']
deferred:
  - summary: >-
      An abandoned Gmail loopback attempt (the user closes the Google tab) never gets a terminal outcome. The Integration stays `pending`, and the renderer's connect flows keep waiting.
    evidence: |-
      OAuthRedirectHandler auto-stops the loopback server after LOOPBACK_SERVER_TIMEOUT_MS but never invokes or unregisters the callback. Gmail has no equivalent of Outlook's scheduleAbandonCleanup, so no gmail:oauth:failed is emitted. useGmailStatus keeps loading:true, and GmailOnboarding polls gmail:getStatus until it unmounts or the user presses Cancel. This predates DW-201, which covers callbacks that fail; here no callback ever arrives.
    location: >-
      src/plugins/gmail/services/oauth/GmailOAuthService.ts startOAuthFlow (no abandon timer)
    severity: medium
  - summary: >-
      A Gmail startOAuthFlow that fails after flipping the Integration to `pending` cancels the still-live earlier attempt and leaves the status unsettled. The usual cause is a second Connect hitting the busy loopback.
    evidence: |-
      resolveGmailIntegrationEntity writes `pending` and liveStateByIntegration is re-pointed before startLoopbackServer, so a busy slot or an openExternal failure happens after both. The catch then runs abandonLiveAttempt, which adds the id to cancelledIntegrations and drops the live state. The first attempt's callback stays registered: an approval then fails as invalid state, and a denial leaves `pending`, because releaseFailedAttempt sees a cancelled attempt. Refresh is blocked until the next start. Outlook avoids this by acquiring the loopback before touching any entity or attempt state.
    location: >-
      src/plugins/gmail/services/oauth/GmailOAuthService.ts startOAuthFlow catch (abandonLiveAttempt)
    severity: medium
---

<intent-contract>

## Intent

**Problem:** The loopback handler registered in `GmailOAuthService.startOAuthFlow` returns normally both when Google sends `error` and when `handleCallback` fails (consent refused, invalid state, exchange error). `OAuthRedirectHandler` therefore serves "Authorization Successful", the Integration stays `pending`, and the renderer gets no signal, so its connect flow waits forever. Separately, `gmail:completeOAuth` drops `result.code` on failure, while `gmail:startOAuth` forwards it.

**Approach:** Mirror `OutlookOAuthService.onLoopbackCallback`. On denial (`error`, or no `code`) or on a `handleCallback` failure: settle the attempt's Integration status, unregister the callback, stop the loopback server, emit a new `gmail:oauth:failed` event keyed by `oauth_state`, then throw so the host serves "Authorization Failed". The renderer's app-root bridge turns that event into an error toast, drops the attempt's consent marker, and publishes it so the onboarding wizard and `useGmailStatus` stop waiting. `gmail:completeOAuth` forwards `code` the same way `startOAuth` does.

## Boundaries & Constraints

**Always:**

- Payloads are main-side snake_case: `{ integration_id, oauth_state, error, code? }`.
- The event name is one shared constant, `GMAIL_OAUTH_FAILED_EVENT`, in `src/shared/ipcChannelAllowlist.ts` and listed in `IPC_EVENT_CHANNELS`.
- Status settles only when this attempt is still the live one: `liveStateByIntegration.get(id) === state` and the id is not in `cancelledIntegrations`. Otherwise Disconnect or a newer attempt owns the status.
- A first-time connect is marked `status:'error'`. A reconnect, meaning the entity was `connected` before start flipped it to `pending`, gets `connected` back.
- The status write and the state-store cleanup are best-effort: logged, never thrown. The callback is always unregistered, the server always stopped, and the failure always emitted and thrown.
- The failure path never calls `getEntity`, `getSetting` or `getPassword`.

**Never:**

- No change to `handleCallback`. Status marking lives only in the loopback path, so the `gmail:completeOAuth` path and the existing direct-`handleCallback` tests keep their behaviour.
- No change to `OAuthRedirectHandler`, the consent gate, or the success path.
- `resolveGmailIntegrationEntity` must keep writing `status:'pending'` at start.
- No change to the Outlook or other renderer surfaces: `useIntegrationStatus`, `GmailSyncPanel`.
- No edits to the deferred-work ledger.

## I/O & Edge-Case Matrix

| Scenario                                | Input / State                                       | Expected Output / Behavior                                                                                                                                                                        | Error Handling  |
| --------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Provider denied                         | loopback `?error=access_denied&state=S`             | No `handleCallback`. Status → `error`. Callback unregistered, server stopped, state deleted. Failure event sent with `error` containing `access_denied`. Browser gets 500 "Authorization Failed". | handler rejects |
| No code, no error                       | `?state=S`                                          | Same as denied, reason `missing_code`                                                                                                                                                             | handler rejects |
| Consent refused at callback             | gate refuses                                        | Same release, status, page and event, with `code: CONSENT_REQUIRED`/`CONSENT_UNAVAILABLE`. No fetch, no keychain read.                                                                            | handler rejects |
| Invalid/expired state                   | state store has no record                           | Failure event with `error:'Invalid or expired OAuth state'`; browser 500                                                                                                                          | handler rejects |
| Token exchange error                    | Google `/token` non-2xx                             | Failure event with the exchange error, no tokens kept, browser 500                                                                                                                                | handler rejects |
| Reconnect fails                         | entity was `connected` at start                     | Status written back to `connected`, never `error`                                                                                                                                                 | handler rejects |
| Attempt no longer live                  | Disconnect or a newer state replaced S mid-callback | No status write. Still unregister, stop, emit, throw.                                                                                                                                             | handler rejects |
| Success                                 | valid code                                          | Unchanged: completed event, 200 page                                                                                                                                                              | —               |
| `gmail:completeOAuth` failure with code | service returns `{success:false, error, code}`      | `{success:false, error, code}`                                                                                                                                                                    | —               |

</intent-contract>

## Code Map

- `src/plugins/gmail/services/oauth/GmailOAuthService.ts`
  - Inline `registerCallback` handler at :240-262 (to replace).
  - Completion listener set at :88-94; `onOAuthCompleted`/`emitOAuthCompleted` at :134-160.
  - `grantSafety()` at :685.
  - **Lint limit:** ESLint `max-lines` is 500 and this file counts 490, so move the listener plumbing out.
- `src/plugins/outlook/services/oauth/OutlookOAuthService.ts:519-549` -- template: `onLoopbackCallback` and `releaseLoopback` (unregister + stop). Read-only.
- `src/plugins/outlook/services/oauth/outlookOAuthRollback.ts:38-50` -- template for `markAttemptFailedQuietly` (the `was_connected` guard). Read-only.
- `src/plugins/gmail/services/oauth/gmailOAuthGrantSafety.ts` -- `GmailGrantSafety` (unregisterCallback, liveStateByIntegration, cancelledIntegrations, oauthStateStore).
  - Do NOT reuse `abandonLiveAttempt` here: it adds the id to `cancelledIntegrations` and blocks refresh.
- `src/plugins/gmail/services/oauth/gmailOAuthEntities.ts:57-91` -- `resolveGmailIntegrationEntity` (single caller: GmailOAuthService:206). It returns the pre-update entity and flips it to `pending`.
- `src/electron/oauth/OAuthRedirectHandler.ts:356-397` -- loopback `.then` sends 200 and stops the server itself. `.catch` sends 500 "Authorization Failed" and keeps the callback and server. Read-only.
- `src/plugins/gmail/services/GmailService.ts:132-145` -- facade `onOAuthCompleted` delegate.
- `src/plugins/gmail/handlers/gmailHandlers.ts`
  - `gmail:completeOAuth` failure return at :332-335; the `startOAuth` code-forwarding idiom is at :241.
  - Completion bridge at :597-616.
  - **Lint limit:** this file counts 494 of 500.
- `src/shared/ipcChannelAllowlist.ts:78-116` -- `OUTLOOK_OAUTH_COMPLETED_EVENT` constant precedent, and `IPC_EVENT_CHANNELS`. Preload passes event payloads raw (no case transform).
- `src/renderer/src/hooks/app/useGmailOAuthCompleted.ts` -- app-root `kg.on` bridge, mounted in `App.tsx:28`. Has a `handledAttemptsRef` dedupe.
- `src/renderer/src/hooks/app/gmailOAuthCompletionStore.ts` -- module pub/sub. Route hooks subscribe to it.
- `src/renderer/src/hooks/privacy/pendingConsentGrant.ts:96` -- `consumePendingOAuthConsentGrant` (read-and-delete by attempt id).
- `src/renderer/src/pages/onboarding/GmailOnboarding.tsx`
  - `activeOAuthAttemptRef` is set right after `startOAuth` (:119). It polls every 2s and never stops on a denial.
  - `onFailure` (:149) is the settle idiom.
  - check:components counts 446/500 lines.
- `src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus.ts:64` -- `loading` stays `true` after start until a completion publish (:90).
- Tests to update:
  - `tests/unit/plugins/gmail/services/oauth/GmailOAuthService.test.ts:999-1027` assert that the handler resolves on failure. Flip them to `rejects`; the `driveLoopbackCallback` helper is at :954.
  - `tests/unit/plugins/gmail/services/GmailService.consentGate.test.ts:483-534` awaits the handler. Its `buildService` settings mock lacks `deleteSetting`.
  - `tests/unit/handlers/gmailHandlers.test.ts` has the bridge tests at :139-213 and completeOAuth at :738.
  - Renderer: `tests/unit/hooks/useGmailOAuthCompleted.test.ts`, `tests/unit/hooks/privacy/pendingConsentGrant.test.ts`, `tests/unit/pages/GmailOnboarding.test.tsx`, `tests/unit/hooks/useGmailStatus.test.tsx`, `tests/unit/shared/ipcChannelAllowlist.test.ts`.
  - Real-host harness pattern (electron `app` mock, `httpGet`): `tests/unit/oauth/OAuthRedirectHandler.test.ts:31-73`.

## Tasks & Acceptance

**Execution:**

- `src/shared/ipcChannelAllowlist.ts` -- add an exported `GMAIL_OAUTH_FAILED_EVENT = 'gmail:oauth:failed'` and list it in `IPC_EVENT_CHANNELS` -- one name shared by sender, listener and allowlist.
- `src/plugins/gmail/services/oauth/gmailOAuthEvents.ts` (new) -- completion and failure payload types plus a small emitter class: `onCompleted`/`onFailed` (each returns an unsubscribe), and `emitCompleted`/`emitFailed`, which catch and log listener throws -- keeps GmailOAuthService under max-lines.
- `src/plugins/gmail/services/oauth/gmailOAuthEntities.ts` -- `resolveGmailIntegrationEntity` returns `{ integration, wasConnected }`, still writing `pending`. Add `markGmailAttemptFailed(entityService, id, wasConnected)`, which writes `connected` or `error` and throws when `!success` -- gives the failure path the pre-attempt status.
- `src/plugins/gmail/services/oauth/gmailOAuthGrantSafety.ts` -- add `releaseFailedAttempt(safety, attempt)`. It always unregisters the callback. Only when the attempt is still live, it also deletes the live-state entry and calls `markGmailAttemptFailed` (quiet). It always deletes the state record (quiet) -- the status and cleanup half of the Outlook mirror.
- `src/plugins/gmail/services/oauth/GmailOAuthService.ts` -- use the emitter; add `onOAuthFailed`. Register `(data) => this.onLoopbackCallback(attempt, data)`, where `attempt = { integrationId, state, wasConnected }`. On `error || !code`, or on a failed `handleCallback`: run `releaseFailedAttempt`, `stopLoopbackServer()`, emit the failure, then throw `Error(message)`. The denial message is `Gmail authorization was not completed (<error|missing_code>)`. The success path is unchanged.
- `src/plugins/gmail/services/GmailService.ts` -- `onOAuthFailed(listener)` delegate, beside `onOAuthCompleted`.
- `src/plugins/gmail/handlers/gmailOAuthEventBridge.ts` (new) + `gmailHandlers.ts`:
  - Move the completion bridge into `bridgeGmailOAuthEvents(gmailService)`. It forwards completed and failed to `getMainWindow().webContents.send`, guards a destroyed window, and duck-types each method.
  - `gmail:completeOAuth` failure adds `...(result.code ? { code: result.code } : {})`.
- `src/renderer/src/hooks/app/gmailOAuthCompletionStore.ts` -- add `GmailOAuthFailure { integrationId, oauthAttemptId, error, code? }` with publish/subscribe. Reset clears both.
- `src/renderer/src/hooks/privacy/pendingConsentGrant.ts` -- `discardPendingOAuthConsentGrant(type, attemptId)`.
- `src/renderer/src/hooks/app/useGmailOAuthCompleted.ts` -- also subscribe to `GMAIL_OAUTH_FAILED_EVENT`. Ignore events with no `oauth_state` (log an error) or an already handled one. Otherwise:
  - mark it handled;
  - discard the consent marker;
  - `toast.error(t('companies.failedToConnect', { service: 'Gmail' }), { description: error || t('companies.integrationConnectionFailed') })`;
  - publish the failure.
- `src/renderer/src/pages/onboarding/GmailOnboarding.tsx` -- subscribe to failures. On `oauthAttemptId === activeOAuthAttemptRef.current`: null the ref, clear the poll interval, and `setError(error || t('onboarding.gmail.error.message'))` if mounted.
- `src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus.ts` -- subscribe to failures and re-run `checkGmailStatus()`, so `loading` settles.
- Tests:
  - Update the 3 resolve-on-failure tests and add the matrix rows to `GmailOAuthService.test.ts`.
  - New `tests/unit/plugins/gmail/services/oauth/GmailOAuthService.loopbackFailurePage.test.ts`: real `OAuthRedirectHandler` plus real `GmailOAuthService`, driven over HTTP. It must show 500 "Authorization Failed" for denied, consent-refused, invalid-state and exchange-error, and 200 for success.
  - Add tests for the bridge, the code forwarding, the allowlist, the store/bridge, `pendingConsentGrant`, `GmailOnboarding` and `useGmailStatus`.

**Acceptance Criteria:**

- Given a first-time Gmail connect, when Google redirects with `error=access_denied`, then:
  - the browser receives HTTP 500 "Authorization Failed";
  - the Integration is `error`;
  - `gmail:getStatus` stops reporting `OAuth pending`;
  - `gmail:oauth:failed` reaches the renderer with that attempt's `oauth_state`.
- Given the onboarding wizard is on its connecting step for attempt S, when `gmail:oauth:failed` arrives for S, then polling stops and the error panel shows. A failure for any other attempt changes nothing.
- Given the app root is mounted, when `gmail:oauth:failed` arrives, then exactly one "Failed to connect to Gmail" toast shows, and the attempt's pending consent marker is gone.

## Spec Change Log

## Review Triage Log

### 2026-10-16 — Review pass

- verdicts: 31 findings — high 0, medium 10, low 14, false 7, maybe-false 0
- findings:
  - `[medium]` `[defer]` BH: the user closes the Google tab, so there is never a terminal outcome. The host auto-stops the server without calling the handler, and Gmail has no abandon timer, so the status stays `pending` and `useGmailStatus` and onboarding keep waiting. — Real, but this predates the change: no callback ever fires, and DW-201 is about callbacks that fail. Deferred.
  - `[medium]` `[defer]` BH: a failed start (busy loopback, or `openExternal` failing) runs `abandonLiveAttempt`. That cancels the still-live earlier attempt and leaves the status flipped to `pending`, so the liveness guard never settles it. — Verified in `startOAuthFlow`'s catch. The catch and the pending-before-acquire order predate this change; the fix is Outlook's acquire-loopback-first reorder. Deferred, grouped with ECH-2, ECH-9 and VG-O1.
  - `[low]` `[reject]` BH: `wasConnected` reads an entity status that an earlier unsettled attempt already set to `pending`, so a later denied reconnect writes `error` over a grant still in the keychain. — Real, but it only follows an abandoned or busy reconnect. The account already showed "not connected" (`pending`), and `error` looks the same to every reader. The fix adds a keychain read at start.
  - `[medium]` `[patch]` BH: users see untranslated backend English (the toast description and the onboarding error), although `consentRefusalMessage` exists. — Verified. The spec's task text prescribed the passthrough, but the fix is a trivial local swap. Patched: both surfaces now render `consentRefusalMessage(code, t)` or the existing translated fallback key, and the tests were updated.
  - `[false]` `[reject]` BH: a deliberate cancel at Google cannot be told apart from a failure, and it gets a "Failed to connect" toast plus `error`. — The intent asks for provider-denied to report as a failure, the way Outlook marks denial `error`; this is the intended behaviour.
  - `[false]` `[reject]` BH: the forwarded `code` has no consumer, so DW-203 is unobservable. — The intent asks only that `gmail:completeOAuth` forward `code` like `startOAuth` does, and it now does. After the i18n patch, the renderer reads the failure event's `code`.
  - `[low]` `[reject]` BH: the Settings card (`useIntegrationStatus`) does not listen for failures, so it goes stale after a reconnect is written back to `connected`. — On a first-time connect, `pending` and `error` render the same. The only Settings reconnect is `handleGmailReauth`, whose tokens are already dead, so a "not connected" card is accurate. Rare in practice, and the fix adds a subscription.
  - `[low]` `[reject]` BH: the failure event races the status write; a poll in that gap sees a restored `connected`, the wizard advances, and the toast says the connect failed. — The window is a few milliseconds against a 2 s poll, and only on a reconnect. Dropped events need an unmounted renderer, where nothing is waiting. Reordering would trade this race for another.
  - `[low]` `[reject]` BH: `rejectAttempt` always stops the loopback server, and the newer-attempt test is unrealistic. — Stopping another flow's server needs either port reuse or a callback landing at the 5-minute boundary, so it practically never happens. The test still pins the liveness logic.
  - `[medium]` `[patch]` BH: a duplicate callback (a reload or a re-sent GET during the exchange) re-enters the handler. It writes `error` and emits a failure, and the renderer then drops the real completion. — Verified: the host keeps the handler registered until it resolves. Patched: `onLoopbackCallback` now unregisters the callback synchronously on entry, with a held-`handleCallback` test.
  - `[low]` `[reject]` BH: nothing tears down listeners or in-flight attempts on plugin unload, and the bridge discards its unsubscribes. — The completion bridge already discarded its unsubscribe before this change, and an unload mid-attempt is rare. The fix needs a dispose path across the plugin, the service and the bridge.
  - `[low]` `[patch]` BH: doc drift. The `getStatus` comment says only `handleCallback` sets `connected`, and the `onOAuthFailed` JSDoc says the status always settles. — Patched both comments. The completed-event literal repeated in three places predates this change and is left as is.
  - `[medium]` `[patch]` ECH: a duplicate loopback GET during the exchange. — Same root cause as the BH duplicate-callback row; patched there.
  - `[medium]` `[defer]` ECH: a second Connect hits busy and cancels the first attempt. — Grouped with the BH failed-start row (pre-existing).
  - `[low]` `[reject]` ECH: a retry after an abandoned reconnect gets `wasConnected:false`. — Same as the BH `wasConnected` row.
  - `[medium]` `[defer]` ECH: the user closes the tab, so no failed event is sent. — Grouped with the BH abandon row (pre-existing).
  - `[low]` `[reject]` ECH: a host auto-stop during the exchange, followed by another flow acquiring the slot, lets the Gmail failure stop that flow's server. — Needs a callback at the 5-minute boundary plus a concurrent Outlook start within seconds. Same reason as the BH loopback-stop row.
  - `[low]` `[reject]` ECH: `useIntegrationStatus` has no failure subscription. — Same as the BH Settings-card row.
  - `[low]` `[patch]` ECH: cancelling onboarding and then denying in the browser pops an error overlay over the explanation step. — Verified: `handleCancelConnect` left `activeOAuthAttemptRef` set. Patched: Cancel now nulls the ref, and a test covers cancel-then-failure.
  - `[low]` `[reject]` ECH: the poll reads a restored `connected` before the failure event lands. — Same as the BH race row.
  - `[medium]` `[defer]` ECH (claim): after a busy second start, a denied first-time attempt stays `pending`. — Grouped with the BH failed-start row (pre-existing).
  - `[low]` `[reject]` ECH (claim): Gmail can demote a working connection to `error`. — Same as the BH `wasConnected` row.
  - `[medium]` `[defer]` VG (other): a double-click on Connect leaves the Integration `pending`. — Grouped with the BH failed-start row (pre-existing).
  - `[medium]` `[patch]` VG (other): untranslated English strings reach the UI. — Grouped with the BH i18n row; patched there.
  - `[false]` `[reject]` IA: a reconnect writes `connected` rather than a literal "failed" status. — The intent points at `markAttemptFailedQuietly`, which leaves a reconnect's connection in place. Because Gmail's start already flipped it to `pending`, writing `connected` back is that same rule.
  - `[false]` `[reject]` IA: `handleCallback` is untouched, so a failure on the `gmail:completeOAuth` path leaves `pending`. — `startOAuthFlow` always registers a loopback redirect (Google rejects custom schemes), so no reachable Gmail flow finishes through that path.
  - `[low]` `[reject]` IA: `useIntegrationStatus` and `GmailSyncPanel` keep a stale snapshot after a failure. — Same as the BH Settings-card row. `GmailSyncPanel` clears `isConnecting` in `finally`.
  - `[low]` `[reject]` IA: a failure that arrives before its consent marker leaves the marker until its TTL. — Nothing calls the type-wide `consumePendingConsentGrant`, and an attempt-keyed consume can never fire for a failed attempt, so a leftover marker is inert.
  - `[false]` `[reject]` IA: no single test runs from the main emit to the renderer settling. — Preload forwards payloads raw. The bridge test and the renderer test pin the same snake_case keys, and the verification-gap layer found no gap.
  - `[false]` `[reject]` IA: the renderer half goes beyond Outlook parity. — The intent explicitly asks for a renderer terminal outcome per attempt.
  - `[false]` `[reject]` IA: DW-203 is not observable to users. — Same as the BH forwarded-code row.

### 2026-10-16 — Review pass (follow-up)

- verdicts: 34 findings — high 0, medium 4, low 13, false 17, maybe-false 0
- findings:
  - `[low]` `[patch]` BH: no real-HTTP test for a duplicate loopback GET. The first pass's duplicate guard was proven only with a held mock, so a second request through the real `OAuthRedirectHandler` was never shown to get 400 while the first still gets 200 and emits once. — Patched: `GmailOAuthService.loopbackFailurePage.test.ts` now holds the first `/token` exchange over real HTTP. A duplicate GET gets 400 "Invalid or expired OAuth state"; the original gets 200 "Authorization Successful", `connected`, one completion, no failure, and one `/token` call. Mutation-checked: removing the unregister-on-entry line fails it with `expected 200 to be 400`.
  - `[false]` `[reject]` BH: only consent refusals carry a machine `code`, so a user's own Cancel at Google, an invalid state, and an exchange error all show generic "try again" copy. — The Cancel half is the first pass's deliberate-cancel row (the intent reports provider denial as a failure). The intent asks for an error toast and a failure event and sets no per-kind copy, and the translated generic fallback is accurate for every non-consent failure.
  - `[false]` `[reject]` BH: the failure payload drops `stillLive`/`wasConnected`, so the app root toasts "Failed to connect" for a Disconnect-cancelled attempt and for a failed reconnect whose old connection was written back. — The intent's "Attempt no longer live" and "Reconnect fails" rows both require the emit, and the app-root bridge must turn every failure event into an error toast. In both cases the connect did fail.
  - `[false]` `[reject]` BH: Cancel in the onboarding wizard only nulls its ref, so a later denial in the open Google tab still writes `error` and still toasts at the app root. A retry within 5 minutes hits the busy slot. — The user denied at Google, which the intent reports as a failure: `error` on a first-time connect, plus a toast. Cancel never abandoned the main-side attempt at baseline either. The busy retry is the carried DW-278 defer row.
  - `[low]` `[reject]` BH: `bridgeGmailOAuthEvents` duck-types `onOAuthFailed` on an `any`-typed service, so a rename would silently stop failure forwarding. — Real, but it mirrors the baseline completion bridge's duck-typing. A rename of that method is unlikely in everyday work, and the fix adds a branch or typed service plumbing.
  - `[false]` `[reject]` BH: `markGmailAttemptFailed` writes `connected` back without checking that the grant still exists, and without a `loadIntegration`/`assertNotDisconnected` re-read. — The intent defines a reconnect as "the entity was `connected` before start", and it forbids `getEntity` on the failure path. Writing `connected` returns the entity to its pre-attempt state. In every path that writes it, the keychain still holds the pre-attempt blob: no token write happened, or `commitGmailGrant` rolled back to `previousTokens`.
  - `[low]` `[reject]` BH: a failure mid-`commitGmailGrant` (after the `connected` + identity write, at `createConsentEntity` or the state delete) leaves the identity fields and the Consent entity, and the release rewrites only `status`. — Real, but it lives in the unchanged `commitGmailGrant`. At baseline the entity stayed `connected` with rolled-back tokens; this change now settles it. The trigger needs a store write to fail after a successful update, and the fix restructures the commit.
  - `[false]` `[reject]` BH: a rejecting `handleCallback` would skip `rejectAttempt`, leaving `pending`, the server up and no event. — `handleCallback` can reject only through the injected gate, and production's `createGmailConsentGate` wraps its body in try/catch. Every other step sits inside `handleCallback`'s own try. Even then, the host would serve its 500 page.
  - `[false]` `[reject]` BH: the renderer failure handler publishes `integrationId: ''` when `integration_id` is missing. — No subscriber reads `integrationId`: `GmailOnboarding` matches `oauthAttemptId`, and `useGmailStatus` just refetches. Main always sends `integration_id` from the attempt.
  - `[low]` `[reject]` BH: the failure payload is declared separately on the main and renderer sides with no shared type, and the completed-event name gained a fourth copy. — The main/renderer split is real, but it is the same split as the baseline completion payload, and the bridge and renderer tests pin the same snake_case keys. The completed literal moved from `gmailHandlers.ts` to the bridge; there are 3 code copies before and after. Hoisting a shared type adds public surface.
  - `[low]` `[patch]` BH: the callback is unregistered up to three times, and the `releaseFailedAttempt` doc says the state record is "always dropped" although a failed delete is only logged. — The extra unregister is an idempotent `Map` delete and causes no harm. Patched the doc to "the state record's delete always attempted".
  - `[false]` `[reject]` BH: `useGmailStatus` reacts to any failure and clears its `error` slot, so the panel shows no reason. — `startOAuthFlow` already cleared `error` when the attempt started, so nothing is lost, and the intent puts the reason in the app-root toast. With one loopback slot, a second Gmail attempt cannot be in flight (a second start fails busy). This matches the hook's existing completion handling.
  - `[false]` `[reject]` BH: the real-HTTP suite checks cleanup only for the denial; there is no reconnect over HTTP. — Every `handleCallback` failure kind shares the `!result.success → rejectAttempt` branch, whose unregister and stop are asserted on the consent-refusal row and over HTTP for the denial. The host's reject→500 mapping is proven over HTTP for every kind. The reconnect row differs only in the status write, a service-side concern pinned at the service.
  - `[medium]` `[defer]` ECH: a reconnect whose start fails after the `pending` flip leaves a connected account at `pending`. — carried: same as the first pass's failed-start row. `startOAuthFlow`'s catch still runs `abandonLiveAttempt` with no status restore. Already deferred.
  - `[low]` `[reject]` ECH: an earlier abandoned attempt left `pending`, so `wasConnected` is false and a failed reconnect writes `error` over a valid grant. — carried: same as the first pass's `wasConnected` row.
  - `[medium]` `[defer]` ECH: the user closes the Google tab, so no failed event is ever sent. — carried: same as the first pass's abandon row. Already deferred.
  - `[false]` `[reject]` ECH: a failure for an attempt that was cancelled in the wizard, superseded, or Disconnected mid-exchange still toasts. — Same refutation as the BH payload and Cancel rows: the intent requires the emit for not-live attempts and a toast for every failure event.
  - `[low]` `[reject]` ECH: carried: same as the first pass's Settings-card row: `useIntegrationStatus` has no failure subscription.
  - `[low]` `[reject]` ECH: a `gmail:oauth:failed` that lands before `startOAuth` resolves is dropped, and the wizard polls forever. — `buildAuthUrl` sends `prompt=consent`, so Google always waits for a user click. `GmailOnboarding` sets `activeOAuthAttemptRef` right after `startOAuth` resolves, with no await in between (unlike the Settings reload race behind the completion buffer). The marker half is the first pass's marker row. The fix adds a failure buffer.
  - `[low]` `[reject]` ECH: carried: same as the first pass's auto-stop row: a host auto-stop mid-exchange, followed by another flow taking the slot, lets the Gmail failure stop that flow's server.
  - `[false]` `[reject]` ECH (claim): the toast description is not `error || t(...)` as the task text says. — This is the first pass's deliberate i18n patch: `error` is main-process English, which the project i18n rule keeps off the UI. The only fix would edit this spec's task text, so it is rejected.
  - `[false]` `[reject]` ECH (claim): the onboarding `setError` ignores `failure.error`. — Same as the toast-description claim.
  - `[low]` `[reject]` ECH (claim): unregister-on-entry changes the success path. A reload during a successful exchange now shows "Invalid or expired OAuth state" while the connect succeeds; at baseline the success page happened to show. — Real, but it needs a reload inside the sub-second exchange window. The alternatives either bring back the medium duplicate-callback defect or add shared in-flight state. The new real-HTTP test pins the behaviour on purpose.
  - `[low]` `[reject]` IA: success path. Unregister-on-entry departs from Outlook's literal shape and answers a duplicate GET during a successful exchange with 400; the success tests check only single-callback outcomes. — Same as the ECH success-path claim. The duplicate case is now pinned over real HTTP.
  - `[false]` `[reject]` IA: the Disconnect not-live test calls `disconnect()` and then the captured closure, an order the real host cannot produce. — Either way, the not-live branch is the same `releaseFailedAttempt` liveness check. A real mid-exchange Disconnect makes `handleCallback` fail through `assertAttemptLive` (covered by "cancels an in-flight reconnect…") and then reaches the same `rejectAttempt`, so the guarded logic is pinned.
  - `[low]` `[reject]` IA: carried: same as the first pass's loopback-stop row (the newer-attempt test mocks a second server).
  - `[medium]` `[defer]` IA: a busy second Connect cancels the earlier attempt, so that attempt's denial skips the status write and leaves `pending`. — carried: same as the first pass's failed-start row. Already deferred.
  - `[false]` `[reject]` IA: the browser page is driven over HTTP only for denied, consent, invalid-state, exchange and success; reconnect, not-live and status-write-failure only through the mocked host. — Same as the BH real-HTTP-cleanup row: the host's page depends only on whether the handler rejects, which is proven over HTTP, and each of those rows is pinned to reject at the service.
  - `[false]` `[reject]` IA: the "no reads" rule is asserted only for the denial and consent rows. — The matrix asks for "no fetch, no keychain read" only on consent refusal. The invalid-state and exchange rows must read inside `handleCallback`, which the intent forbids changing, so the release-step reading is the only one that can be met, and it is pinned.
  - `[false]` `[reject]` IA: carried: same as the first pass's end-to-end row: no single test runs from the main emit to the renderer settling.
  - `[false]` `[reject]` IA: `useGmailStatus` refetches on any failure, not only its own attempt. — Same as the BH `useGmailStatus` row.
  - `[low]` `[reject]` IA: carried: same as the first pass's race row: the status write lands before the emit, so a poll can see a restored `connected` first.
  - `[false]` `[reject]` IA: the `gmailHandlers.ts` comment says `connected` comes back when "the previous grant still stands", but the code checks only the earlier status. — Same as the BH `markGmailAttemptFailed` row: whenever `connected` is written back, the keychain holds the pre-attempt blob, so the comment holds.
  - `[medium]` `[defer]` IA: a closed Google tab still never gets an outcome. — carried: same as the first pass's abandon row. Already deferred.

## Design Notes

**Why `connected` is written back on a failed reconnect:** Gmail's start flips a `connected` entity to `pending`, which Outlook never does. Outlook's documented rule is that a failed reconnect "leaves that connection in place". The previous grant is still in the keychain, because `commitGmailGrant` rolls back. So the faithful mirror is to write `connected` back. Writing `error` would break that rule, and leaving `pending` would never settle the attempt.

**Liveness guard:** it uses the existing maps, the same ones `assertAttemptLive` reads, so a Disconnect's `disconnected` status always stands.

**Control flow to keep:**

```ts
if (data.error || !data.code)
  return this.rejectAttempt(attempt, {
    error: `Gmail authorization was not completed (${data.error ?? 'missing_code'})`,
  });
const result = await this.handleCallback(data.code, attempt.state);
if (!result.success || !result.data)
  return this.rejectAttempt(attempt, {
    error: result.error || 'Gmail OAuth callback failed',
    code: result.code,
  });
// rejectAttempt: await releaseFailedAttempt(...); stopLoopbackServer(); emitFailed(...); throw new Error(error)
```

## Verification

**Commands:**

- `npx vitest run tests/unit/plugins/gmail tests/unit/oauth tests/unit/handlers/gmailHandlers.test.ts tests/unit/shared/ipcChannelAllowlist.test.ts tests/unit/hooks tests/unit/pages tests/unit/renderer` -- expected: all pass
- `npx vitest run tests/integration/GmailService.token-lifecycle.test.ts tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: all pass (the files span the `node-db` and `node-db-isolated` projects)
- `npm run typecheck` -- expected: no errors
- `npx eslint --pass-on-unpruned-suppressions <changed files>` -- expected: no errors, max-lines held
- `npm run check:components` -- expected: pass

## Auto Run Result

Status: done

**Summary:** Gmail loopback OAuth failures report as failures end to end, the same way Outlook's do (DW-201). When Google returns `error` or no `code`, or `handleCallback` fails (consent refused, invalid state, exchange error), the loopback handler:

- unregisters its callback on entry, so a duplicate GET gets the host's invalid-state page instead of re-entering the exchange;
- settles the Integration: `error` on a first-time connect, `connected` written back on a failed reconnect, nothing when the attempt is no longer live;
- drops the state record and stops the loopback server;
- emits `gmail:oauth:failed` keyed by `oauth_state`;
- throws, so the browser gets the 500 "Authorization Failed" page.

The app-root renderer bridge turns the event into one translated error toast, discards the attempt's consent marker, and publishes it. The onboarding wizard then stops polling and shows its error panel, and `useGmailStatus` clears `loading`. `gmail:completeOAuth` forwards `result.code` on failure, like `gmail:startOAuth` (DW-203). Only the test and doc patches below are new in this follow-up pass; the rest landed in `1ef36226121695d0804242a858ca708a391afeaf`.

**Files changed (whole change since the baseline):**

- `src/shared/ipcChannelAllowlist.ts` — `GMAIL_OAUTH_FAILED_EVENT`, listed in `IPC_EVENT_CHANNELS`.
- `src/plugins/gmail/services/oauth/gmailOAuthEvents.ts` (new) — completion/failure payload types and the listener sets.
- `src/plugins/gmail/services/oauth/gmailOAuthEntities.ts` — `resolveGmailIntegrationEntity` also returns `wasConnected`; new `markGmailAttemptFailed`.
- `src/plugins/gmail/services/oauth/gmailOAuthGrantSafety.ts` — `releaseFailedAttempt`, guarded by liveness. This pass corrected its doc: the state delete is best-effort.
- `src/plugins/gmail/services/oauth/GmailOAuthService.ts` — `onLoopbackCallback` (unregisters on entry), `rejectAttempt`, and `onOAuthFailed`.
- `src/plugins/gmail/services/GmailService.ts` — `onOAuthFailed` delegate.
- `src/plugins/gmail/handlers/gmailOAuthEventBridge.ts` (new) — forwards completed and failed events to the main window.
- `src/plugins/gmail/handlers/gmailHandlers.ts` — uses the bridge; `completeOAuth` forwards `code`.
- `src/renderer/src/hooks/app/gmailOAuthCompletionStore.ts` — failure publish/subscribe.
- `src/renderer/src/hooks/privacy/pendingConsentGrant.ts` — `discardPendingOAuthConsentGrant`.
- `src/renderer/src/hooks/app/useGmailOAuthCompleted.ts` — subscribes to failures: translated toast, marker discard, publish.
- `src/renderer/src/pages/onboarding/GmailOnboarding.tsx` — settles the connecting step for its own attempt; Cancel forgets the attempt.
- `src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus.ts` — re-checks status on a failure.
- Tests:
  - `tests/unit/plugins/gmail/services/oauth/GmailOAuthService.loopbackFailurePage.test.ts` — real-host HTTP suite. This pass added the duplicate-GET case.
  - Also updated or extended: `GmailOAuthService.test.ts`, `GmailService.consentGate.test.ts`, `gmailOAuthGrantSafety.test.ts`, `gmailOAuthEntities.test.ts`, `gmailHandlers.test.ts`, `ipcChannelAllowlist.test.ts`, `useGmailOAuthCompleted.test.ts`, `pendingConsentGrant.test.ts`, `GmailOnboarding.test.tsx`, `useGmailStatus.test.tsx`.

**Review findings (this follow-up pass):** 34 findings from 4 layers (Blind Hunter 13, Edge Case Hunter 10, Verification Gap 0, Intent Alignment 11). Every row is in the triage log above.

- **Patched (2, both low):**
  - The real-HTTP duplicate-GET test, which settles the first pass's named risk. Mutation-checked: removing the unregister-on-entry line fails it fast.
  - The `releaseFailedAttempt` doc: the state delete is attempted, not guaranteed.
- **Deferred:** nothing new. The 4 medium rows all repeat already-deferred items from the first pass: the abandoned attempt has no terminal outcome, and a failed or busy start cancels the live earlier attempt and leaves `pending`.
- **Rejected (28):**
  - 17 `false`. Most describe intended behaviour: every failure event gets a toast, not-live attempts still emit, and the i18n swap was deliberate. Others are refuted by the code: the production gate cannot reject, no subscriber reads `integrationId`, the keychain holds the pre-attempt blob whenever `connected` is written back, and every failure kind shares one release branch.
  - 11 `low` that are unlikely in everyday use and whose fix adds complexity:
    - a reload during a successful exchange shows the invalid-state page;
    - the duck-typed bridge;
    - a half-written state after a mid-commit failure, in the unchanged `commitGmailGrant`;
    - the main and renderer payload types are not shared;
    - a failure that lands before `startOAuth` resolves, unreachable under `prompt=consent`;
    - plus the carried first-pass rejects (`wasConnected` after an abandoned attempt, the Settings card, the auto-stop/other-flow server, the newer-attempt test, the status-before-emit race).

**Follow-up review recommendation:** false. This is a follow-up pass, and it patched high 0, medium 0, low 2. The first pass's named unverified risk, the duplicate-request guard over real HTTP, is now verified, so the work has converged.

**Verification:**

- Unit set from `## Verification`: 181 files, 2954 passed, 1 skipped, 1 todo, exit 0.
- Integration (`GmailService.token-lifecycle` + `consent-revoke-gate`): 79 passed, exit 0.
- `npm run typecheck`: exit 0.
- ESLint (`--pass-on-unpruned-suppressions`) on the 24 changed `src/` and `tests/` files: 0 errors. The 11 warnings are all "File ignored" notices for test paths. `max-lines` held: this pass changed only a comment in `src/`.
- `npm run check:components`: pass.
- Mutation check on the new test: with the unregister-on-entry line removed it fails with `expected 200 to be 400`. The source was restored and matches HEAD.

**Residual risks:**

- The two deferred items above remain open.
- `GmailOAuthService.ts` still sits at the `max-lines` edge, 499/500 counted lines per the first pass, so the next addition there will need an extraction.
- A reload during a successful exchange shows the host's "Invalid or expired OAuth state" page while the app connects. This is deliberate (it is the price of the duplicate guard), and the new test pins it.
- The failure path stops the loopback server unconditionally. That could stop another flow's server only at the 5-minute auto-stop boundary, or with port reuse.
