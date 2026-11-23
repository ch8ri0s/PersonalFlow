---
title: 'Every Gmail sign-in attempt ends, and a failed Connect never kills a live one (DW-277, DW-278)'
type: 'bugfix'
created: '2026-11-23'
status: 'done'
route: 'dispatch'
baseline_commit: '079776634207a945373ef0dae2da80670be70c98'
review_loop_iteration: 0
context:
  - '{project-root}/src/electron/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:**

- **DW-277.** When the user closes the Google tab, no callback ever arrives. The loopback server auto-stops after `LOOPBACK_SERVER_TIMEOUT_MS`, but nothing settles the attempt, so the Gmail Integration stays `pending` forever. `useGmailStatus` keeps loading and `GmailOnboarding` keeps polling.
- **DW-278.** `startOAuthFlow` writes `pending` and re-points the live attempt before it acquires the loopback server. When that start then fails (slot busy, `openExternal` error), the catch abandons whatever attempt is live for the integration, including an earlier one still waiting for the user. That earlier attempt's approval then fails and the status never settles.

**Approach:** Acquire the loopback server before touching the Integration entity or the attempt state. Make a failed start release only its own attempt. Give every attempt an abandon timer that, if no callback has arrived when the loopback window closes, settles the Integration and emits the existing `gmail:oauth:failed` signal.

## Boundaries & Constraints

**Always:**

- An abandoned or failed attempt goes through `releaseFailedAttempt`, keeping its stillLive guard. The entity is settled (`connected` if it was connected, otherwise `error`) only when that attempt is still the live one.
- The abandon timer is cleared whenever the attempt ends another way: callback success or failure, cancel, disconnect, or a newer attempt replacing it. It is `unref`'d so it never keeps the app alive.
- The timeout failure reuses `events.emitFailed` with the attempt's `oauth_state`, so the existing renderer pipeline (`useGmailOAuthCompleted`, `useGmailStatus`, `GmailOnboarding`) ends loading and polling unchanged.

**Never:**

- No change to `OAuthRedirectHandler`, `src/shared/oauthLoopback.ts`, or the Outlook OAuth code.
- No new IPC channel, no change to the `gmail:oauth:failed` payload shape beyond a new `code` value.
- No renderer change except, if the failure toast maps codes to copy, a translated message for the new code (both `en.json` and `fr.json`).

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                                                    | Expected Output / Behavior                                                                                                                                             | Error Handling            |
| ------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Tab closed                | Attempt started, no callback within `LOOPBACK_SERVER_TIMEOUT_MS` | Callback unregistered, state record deleted, Integration `error` (or back to `connected` if it was), `gmail:oauth:failed` emitted once with code `GMAIL_OAUTH_TIMEOUT` | N/A                       |
| Tab closed, was connected | Reconnect attempt times out                                      | Integration back to `connected`                                                                                                                                        | N/A                       |
| Callback just in time     | Callback arrives before the timer                                | Normal success/failure; timer cleared, never fires                                                                                                                     | N/A                       |
| Replaced attempt          | Attempt A live, attempt B starts successfully                    | A's timer cleared; only B can time out                                                                                                                                 | N/A                       |
| Cancel or disconnect      | User cancels or disconnects during the window                    | Timer cleared; no timeout failure emitted                                                                                                                              | N/A                       |
| Busy slot                 | Attempt A live, second Connect finds the loopback busy           | Second start returns its error; Integration entity and A untouched; A can still complete                                                                               | N/A                       |
| Open fails                | Loopback acquired, `openExternal` throws                         | Only this attempt released (callback, state, timer); Integration settled; loopback stopped                                                                             | returns `{success:false}` |
| Entity write fails        | Loopback acquired, `resolveGmailIntegrationEntity` throws        | Loopback stopped; no attempt state left behind                                                                                                                         | returns `{success:false}` |

</frozen-after-approval>

## Code Map

- `src/plugins/gmail/services/oauth/GmailOAuthService.ts:161-295` -- `startOAuthFlow`. Today: entity `pending` (:193), state record (:205), live-state re-point (:213-215), `startLoopbackServer` (:220), `registerCallback` (:227-230), `openExternal` (:252), catch `abandonLiveAttempt` by integration (:277-294). Move `startLoopbackServer` to the top (after config/client-id checks), as Outlook does at `OutlookOAuthService.ts:209`. In the catch, release only this attempt's own `state`. Never call the integration-keyed `abandonLiveAttempt` from the catch.
- `src/plugins/gmail/services/oauth/GmailOAuthService.ts:~652,~688` -- `onLoopbackCallback` / `rejectAttempt` (`releaseFailedAttempt` → `stopLoopbackServer` → `events.emitFailed`). The timeout path follows the same order, minus the throw. Clear the attempt's timer on entry to `onLoopbackCallback`.
- `src/plugins/gmail/services/oauth/gmailOAuthGrantSafety.ts:34-50,68-98,100` -- `abandonLiveAttempt` (integration-keyed: cancel/disconnect/replacement), `releaseFailedAttempt` (state-keyed, stillLive guard, never throws), `assertAttemptLive`. Both cancel and disconnect paths must clear the live attempt's timer. A small timer map keyed by `state` (like Outlook's `abandonTimers`, `OutlookOAuthService.ts:127,564-599`) fits here or in the service.
- `src/plugins/gmail/services/oauth/gmailOAuthEntities.ts:61,82,112` -- `resolveGmailIntegrationEntity` (writes `pending`), `markGmailAttemptFailed`. Reuse; no change expected.
- `src/plugins/gmail/services/oauth/gmailOAuthEvents.ts:73` -- `emitFailed`. Add `GMAIL_OAUTH_TIMEOUT` next to the existing codes.
- `src/shared/oauthLoopback.ts` -- `LOOPBACK_SERVER_TIMEOUT_MS` (5 min) is the timer duration. Read-only.
- `src/renderer/src/hooks/app/useGmailOAuthCompleted.ts:80-104` -- failure toast. Check whether it maps `code` to translated copy. If it does, add the timeout copy (en "Gmail sign-in timed out. Try connecting again." / fr "La connexion à Gmail a expiré. Réessayez de vous connecter."). If it shows the raw error, make the emitted `error` that English sentence and leave the renderer alone.
- Tests: extend `tests/unit/plugins/gmail/services/oauth/GmailOAuthService.test.ts` (busy slot :1068, later-step failure :1085, DW-201 release :1483, disconnect :897). Add a real-timeout case using the fake-timer, real-`OAuthRedirectHandler` harness in `GmailOAuthService.loopbackFailurePage.test.ts:207-212`. Precedent: `tests/unit/plugins/outlook/OutlookOAuthService.test.ts:436,721,740-840`.

## Tasks & Acceptance

**Execution:**

- [x] `GmailOAuthService.ts` -- acquire the loopback first; catch releases only its own attempt -- DW-278.
- [x] `GmailOAuthService.ts` (+ grant-safety helpers if cleaner) -- per-attempt abandon timer, cleared on every other ending; on fire, release, stop the loopback and emit failed with `GMAIL_OAUTH_TIMEOUT` -- DW-277.
- [x] `gmailOAuthEvents.ts` (+ renderer copy only if codes are mapped) -- new code.
- [x] Unit tests covering every matrix row.

**Acceptance Criteria:**

- Given a Gmail Connect where the user closes the Google tab, when the loopback window closes, then the Gmail card stops loading and shows the connection as failed, without the user pressing Cancel or reloading.
- Given the change, `npm run typecheck`, `npm run lint` and the Gmail OAuth unit tests pass.

## Implementation Notes

- Start order is now: config/client-id check → `startLoopbackServer` → state/PKCE → `resolveGmailIntegrationEntity` → `replaceLiveAttempt` → state record → `registerCallback` → abandon timer → `redirect_uri` write → `openExternal`. The catch calls `releaseFailedAttempt` for its own attempt only; `abandonLiveAttempt` is used by Disconnect alone.
- `replaceLiveAttempt` (grant safety) re-points the live state without ever setting the cancel flag, so a refresh running at that moment is not mistaken for a Disconnect; the replaced attempt's callback, timer and state record go (its server is gone, since the slot was free).
- The timer lives in the new `gmailOAuthAbandonTimer.ts` (`GmailOAuthAbandonTimers` + `endTimedOutAttempt`), extracted to keep `GmailOAuthService.ts` under the 500-line `max-lines` gate; the client-id check moved to `assertGmailClientIdConfigured` in `gmailOAuthHelpers.ts` for the same reason. `GmailGrantSafety` gained `clearAbandonTimer`, called by `abandonLiveAttempt`, `releaseFailedAttempt`, `replaceLiveAttempt` and a successful `commitGmailGrant`; `onLoopbackCallback` clears it on entry.
- On fire, the loopback server is stopped only if `getCurrentLoopbackRedirectUri()` still equals the attempt's redirect URI: the host's own auto-stop (same duration, armed first) normally ran already, and the single slot may then belong to another sign-in.
- `GMAIL_OAUTH_TIMEOUT_CODE` is defined in `src/shared/ipcChannelAllowlist.ts` next to `GMAIL_OAUTH_FAILED_EVENT` (the renderer cannot import the main-side events module) and re-exported from `gmailOAuthEvents.ts` as `GMAIL_OAUTH_TIMEOUT`. The toast maps codes, so it shows `companies.gmailSignInTimedOut` (en + fr).

## Spec Change Log

## Review Triage Log

Layers: blind-hunter (12), edge-case-hunter (7), verification-gap (1 gap + 2 other). Duplicates merged per root cause.

| #   | Finding (layers)                                                                                                                            | Verdict                      | Route  | Evidence                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Timer clear on entry to `onLoopbackCallback` untested; a slow exchange past the deadline would time out an approved sign-in (VG)            | medium                       | patch  | Pre-verified by VG mutation (line deleted, 261 tests green). Deferred-fetch fake-timer test added.                                                                                                                                                                           |
| 2   | Plugin unload leaves abandon timers armed (BH, ECH x2, VG)                                                                                  | medium                       | patch  | `GmailPlugin.onUnload` never reaches the timers; `unref` does not stop them firing. `dispose()` clears them on unload.                                                                                                                                                       |
| 3   | `resolveGmailIntegrationEntity` failing after the `pending` write leaves the Integration `pending` forever (BH, ECH)                        | medium                       | patch  | `setPassword` runs after `updateEntity(pending)`; the start's catch has no attempt yet. Resolve now restores the status before rethrowing.                                                                                                                                   |
| 4   | Timer's `stopLoopbackServer` branch is dead in practice and can stop another flow on ephemeral-port reuse (BH, ECH)                         | medium                       | patch  | Host auto-stop is armed first with the same duration; the URI check matches on port only. Branch removed.                                                                                                                                                                    |
| 5   | Timeout emits the failure even when the attempt is no longer live (BH)                                                                      | low                          | patch  | Defensive today (every ending clears the timer) but unenforced; emit gated on `releaseFailedAttempt`'s liveness result.                                                                                                                                                      |
| 6   | Replacing a live reconnect attempt reads `wasConnected` after the entity was already flipped to `pending` (ECH)                             | medium                       | patch  | A replacement timeout would set `error` while the grant is still stored. `wasConnected` inherited from the replaced attempt.                                                                                                                                                 |
| 7   | No test that a failed second Connect leaves A's timer armed (BH)                                                                            | low                          | patch  | Busy-slot test extended to time A out.                                                                                                                                                                                                                                       |
| 8   | Timeout code has two names; message duplicated as test literals (BH)                                                                        | low                          | patch  | One exported name; tests import the constants.                                                                                                                                                                                                                               |
| 9   | Timer logs carry no integration id (BH)                                                                                                     | low                          | patch  | Truncated id added.                                                                                                                                                                                                                                                          |
| 10  | A Connect in the ~1 s after a served callback can replace an attempt whose token exchange is still in flight (BH, ECH)                      | maybe-false (medium if true) | defer  | Depends on whether `OAuthRedirectHandler` frees the slot before the handler's exchange settles; the integration-keyed live state predates this change. Settle by tracing the host's success path (`OAuthRedirectHandler.ts:360-379`) against `onLoopbackCallback`. DW entry. |
| 11  | A replaced attempt is dropped without a failure for its `oauth_state`, so the renderer's pending consent marker for it never resolves (ECH) | low                          | defer  | Pre-existing (replacement was silent before). DW entry.                                                                                                                                                                                                                      |
| 12  | Onboarding wizard shows the generic error for a timeout while the toast shows the timeout copy (VG other)                                   | low                          | defer  | `GmailOnboarding.tsx:103-116` maps only consent codes; the spec limits renderer changes to the toast. DW entry.                                                                                                                                                              |
| 13  | Abandon timer length copied from the host's default instead of passed through (BH)                                                          | low                          | reject | Nothing passes a custom `timeout`; the fix adds a parameter.                                                                                                                                                                                                                 |
| 14  | Spec names a Cancel path Gmail does not have (BH)                                                                                           | false                        | reject | Wording only; Disconnect is the cancel path, and the fix would edit the frozen spec.                                                                                                                                                                                         |
| 15  | AC1 not verified by a rendered card (BH)                                                                                                    | low                          | reject | Renderer unchanged; `gmail:oauth:failed` → `useGmailStatus`/`GmailOnboarding` handling is already tested; the timeout path is tested up to that signal.                                                                                                                      |
| 16  | Code Map line anchors stale after the diff (BH)                                                                                             | low                          | reject | Planning-time reference.                                                                                                                                                                                                                                                     |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/plugins/gmail tests/unit/hooks/useGmailOAuthCompleted.test.ts tests/unit/hooks/useGmailStatus.test.tsx` -- expected: all pass
