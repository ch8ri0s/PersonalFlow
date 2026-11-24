---
title: 'Gmail and consent failures are shown, announced and worded correctly (DW-279, DW-281, DW-308, DW-310, DW-311)'
type: 'bugfix'
created: '2026-11-23'
status: 'done'
route: 'dispatch'
baseline_commit: '63c5000cee8a148853459ada3f1559439eeba3c8'
review_loop_iteration: 1
context:
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:**

- **DW-279.** The Suggestions inbox scan (the Refresh button, plus the automatic scan on an empty inbox) never tells the user when consent stopped it.
- **DW-281.** The Gmail scan error box and the onboarding error panel are not live regions, so screen readers never announce them.
- **DW-308.** Outside the Integrations card, every `CONSENT_REQUIRED` refusal says consent was _withdrawn_, even when it was never given.
- **DW-310.** A Gmail sign-in attempt replaced by a newer Connect ends silently, so its renderer pending-consent marker never clears.
- **DW-311.** The onboarding wizard shows the generic error for a timed-out sign-in.

**Approach:**

- Add a consent-stopped state to the inbox scan trigger, with translated copy and Manage consent.
- Make the Gmail failure messages live regions.
- Pick consent refusal copy that stays true without the consent record.
- Emit a quiet `replaced` failure for a dropped Gmail attempt.
- Map the timeout code in onboarding.

## Boundaries & Constraints

**Always:**

- The inbox shows a scan problem **only** for a consent refusal (`CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`, from the `gmail:refresh` result `code` or progress `error_code`). Any other failure, including "Gmail is not connected" on the automatic scan, stays silent as today.
- New strings go through `useTranslation()` with keys in both `en.json` and `fr.json`. Backend English is never shown.
- A `replaced` failure never produces a toast or an error panel. It only clears the pending-consent marker: it is not published to route-level subscribers (`useGmailStatus`, onboarding), because the newer attempt owns their state (human decision 2026-11-23, review row 1).
- The Settings Integrations card keeps its record-aware withdrawn / never-given copy from DW-258.

**Decision (DW-308):** `consentRefusalMessage` maps `CONSENT_REQUIRED` to a new key `settings.integrations.consentInactiveMessage`:

- en: "Access is stopped because consent for this integration is not active."
- fr: "L'accès est arrêté car le consentement pour cette intégration n'est pas actif."

No consent read is added at the call sites.

**Never:**

- No change to consent gates, `consentInterlock.ts` codes, or main-process consent services.
- No new IPC channel. The `replaced` failure rides the existing `gmail:oauth:failed` event, with a new code constant in `src/shared/ipcChannelAllowlist.ts` next to `GMAIL_OAUTH_TIMEOUT_CODE`.
- Disconnect (`abandonLiveAttempt`) stays silent: it is the user's own action, and it is out of scope.

## I/O & Edge-Case Matrix

| Scenario                                | Input / State                                                                       | Expected Output / Behavior                                                                                                 | Error Handling    |
| --------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Inbox scan stopped by consent           | progress `status:'error'`, `error_code:'CONSENT_REQUIRED'`                          | Alert banner with the consent copy and `GmailScanConsentCta`; suggestions still refresh                                    | N/A               |
| Inbox scan, other error / not connected | refresh `success:false` without a consent code, or progress error without a code    | No banner (unchanged)                                                                                                      | console.warn kept |
| Inbox re-scan succeeds                  | banner shown, next trigger completes                                                | Banner cleared when a new trigger starts                                                                                   | N/A               |
| Scan summary / onboarding error         | any error rendered                                                                  | Message is in a `role="alert"` region                                                                                      | N/A               |
| Consent refusal outside the card        | `CONSENT_REQUIRED` at Apple sync, write-back, scan summary, OAuth toast, onboarding | Neutral copy `settings.integrations.consentInactiveMessage` (true for both withdrawn and never-given)                      | N/A               |
| Gmail Connect replaces a live attempt   | the previous state is dropped by `replaceLiveAttempt`                               | `gmail:oauth:failed` with code `GMAIL_OAUTH_REPLACED` for the old state; no toast; marker discarded; onboarding ignores it | N/A               |
| Onboarding sign-in times out            | failure code `GMAIL_OAUTH_TIMEOUT`                                                  | Error panel shows `companies.gmailSignInTimedOut`                                                                          | N/A               |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/suggestions/useSuggestionsInbox.ts:138-203` -- `useGmailScanTrigger`:
  - add `scanConsentCode` state;
  - set it from `result.code` on a failed `gmailClient.refresh` and from `pr.data.error_code` when status is `'error'` (raw snake_case: `integrationConfig` has no case transform);
  - clear it when a trigger starts;
  - return it through `useSuggestionsInbox` (keep that function's size near its 113-line baseline in `.component-size-baseline.json`).
- `src/renderer/src/components/suggestions/SuggestionsInbox.tsx:321-386` -- render a new small `role="alert"` banner beside `ErrorBanner`, using `consentRefusalMessage(code, t)` plus `GmailScanConsentCta` (`components/integrations/GmailScan/GmailScanConsentCta.tsx`, no props). Put it in its own file under `components/suggestions/` if `check:components` needs it.
- `src/renderer/src/components/integrations/GmailScan/GmailScanSummary.tsx:36-46` -- `role="alert"` on the error box.
- `src/renderer/src/pages/onboarding/GmailOnboardingPanels.tsx:44` -- `role="alert"` on the message `<p>`.
- `src/renderer/src/utils/consentRefusalMessage.ts` -- `CONSENT_REQUIRED` maps to `consentInactiveMessage` (keep `consentRequiredMessage`: the card still uses it). All five callers use this file. `IntegrationCard` does not, so DW-258 is untouched.
- `src/shared/ipcChannelAllowlist.ts:101` -- add `GMAIL_OAUTH_REPLACED_CODE` (+ English error constant).
- `src/plugins/gmail/services/oauth/gmailOAuthGrantSafety.ts:58-72` -- `replaceLiveAttempt` returns the dropped state (or `null`).
- `src/plugins/gmail/services/oauth/GmailOAuthService.ts:221-226` -- emit `this.events.emitFailed({ integration_id, oauth_state: dropped, error, code: GMAIL_OAUTH_REPLACED_CODE })` when a state was dropped.
- `src/renderer/src/hooks/app/useGmailOAuthCompleted.ts:85-114` -- on the replaced code:
  - mark the attempt handled and discard the marker;
  - do not publish it (a re-read would clear the newer attempt's `loading`);
  - no toast.
- `src/renderer/src/pages/onboarding/GmailOnboarding.tsx:101-118` -- map `GMAIL_OAUTH_TIMEOUT_CODE` to `companies.gmailSignInTimedOut`.
- Tests:
  - `tests/unit/components/suggestions/SuggestionsInbox.test.tsx`
  - `tests/unit/components/integrations/GmailScanSummary.test.tsx`
  - `tests/unit/pages/GmailOnboarding.test.tsx`
  - `tests/unit/utils/consentRefusalMessage.test.ts`
  - `tests/unit/hooks/useGmailOAuthCompleted.test.ts`
  - `tests/unit/plugins/gmail/services/oauth/gmailOAuthGrantSafety.test.ts`
  - `GmailOAuthService.test.ts`

## Tasks & Acceptance

**Execution:**

- [x] `useSuggestionsInbox.ts` + `SuggestionsInbox.tsx` -- consent-stopped scan banner -- DW-279.
- [x] `GmailScanSummary.tsx`, `GmailOnboardingPanels.tsx` -- live regions -- DW-281.
- [x] `consentRefusalMessage.ts` + `en.json`/`fr.json` -- refusal copy -- DW-308.
- [x] `ipcChannelAllowlist.ts`, `gmailOAuthGrantSafety.ts`, `GmailOAuthService.ts`, `useGmailOAuthCompleted.ts`, `GmailOnboarding.tsx` -- replaced failure -- DW-310.
- [x] `GmailOnboarding.tsx` -- timeout copy -- DW-311.
- [x] Unit tests for every matrix row.

**Acceptance Criteria:**

- Given withdrawn Gmail consent, when the user opens the Suggestions inbox and presses Refresh, then a banner announced to screen readers shows the consent copy and a Manage consent button.
- Given a pending Gmail sign-in, when the user presses Connect again, then the old attempt's pending-consent marker is discarded and no failure toast appears.
- Given the change, `npm run typecheck`, `npm run lint`, `npm run check:components` and the listed tests pass.

## Implementation Notes

- `GmailOAuthService.ts` sat at the 500-line ESLint cap. The replaced emit therefore lives in a new `GmailOAuthEvents.emitReplaced`, and the service makes a one-line call.
- The inbox banner is its own file, `components/suggestions/ScanConsentBanner.tsx`. The only consent predicate is `isConsentRefusalCode`, exported from `consentRefusalMessage.ts`.
- `gmail:refresh` never returns a consent `code` today. In production the banner comes from the progress `error_code`; the `result.code` branch is defensive.
- **DW-310 is rarer than its ledger entry says.** While an attempt waits for the user, its loopback server holds the slot, so a second Connect fails with LOOPBACK_BUSY (DW-278) and replaces nothing. A replacement happens only when the old server is gone while the attempt is still live: after its callback was served (the DW-309 window), or in the timeout race. The second acceptance criterion therefore describes that narrower case (review row 13).
- `SuggestionsInbox.test.tsx` mocks `GmailScanConsentCta`. Importing the real component loaded the app's i18n over the test resources.

## Spec Change Log

- 2026-11-23, review row 1 (intent gap): publishing the replaced failure made `useGmailStatus` re-read status mid-`startOAuth`, clearing the newer attempt's `loading` and re-enabling Connect. The human amended the frozen Always line: a replaced failure only clears the marker and is not published. Code patched in place (human-approved) instead of re-derived. KEEP: `replaceLiveAttempt` return value, `GmailOAuthEvents.emitReplaced`, no toast.

## Review Triage Log

Layers: blind-hunter (13), edge-case-hunter (7), verification-gap (1 gap + 2 other). Duplicates are merged by root cause.

| #   | Finding (layers)                                                                                                                               | Verdict | Route                      | Evidence                                                                                                                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | The replaced failure is published, so `useGmailStatus` re-reads status mid-`startOAuth` and clears the newer attempt's `loading` (BH, ECH, VG) | medium  | intent_gap → human → patch | `useGmailStatus.ts:98` → `checkGmailStatus` sets `loading:false` while `startOAuth` is still pending, which re-enables Connect. The human amended the frozen line: the failure is not published. Patched in place. |
| 2   | Inbox tests assert a `gmail:refresh` consent `code` the handler never returns (VG gap, ECH)                                                    | medium  | patch                      | `startScan` fails only with not-connected, busy or a thrown error; consent arrives as progress `error_code`. Tests now use the progress path; one test is kept for the defensive branch.                           |
| 3   | The banner was cleared at every trigger, so a refresh refused for another reason hid a valid consent banner (ECH)                              | low     | patch                      | `refresh` is rate-limited to 2 per minute. The code is now cleared only on an accepted refresh. Tested.                                                                                                            |
| 4   | `asConsentCode` duplicated the consent predicate (BH)                                                                                          | low     | patch                      | One `isConsentRefusalCode` now lives in `consentRefusalMessage.ts`.                                                                                                                                                |
| 5   | The CTA sat inside the `role=alert` container, so expanding it re-announced the region (ECH)                                                   | low     | patch                      | The alert now wraps the message only, as `GmailScanSummary` does.                                                                                                                                                  |
| 6   | The onboarding alert left out the error title (BH)                                                                                             | low     | patch                      | The heading and message are now wrapped in one alert.                                                                                                                                                              |
| 7   | The inbox banner stays after consent is granted through its CTA, until the next Refresh (BH, ECH)                                              | low     | defer                      | `GmailScanSummary` has the same pattern. The fix needs a consent-granted callback through `GmailScanConsentCta`, which is new surface. DW entry.                                                                   |
| 8   | The neutral copy has no action clause (BH)                                                                                                     | false   | reject                     | The wording was decided by the human (DW-308 decision).                                                                                                                                                            |
| 9   | Both `replaced` and `dropped` hold the same state (BH)                                                                                         | low     | reject                     | Cosmetic. `dropped` is the authoritative read after the map write.                                                                                                                                                 |
| 10  | Spec Code Map out of date and record sections empty (BH)                                                                                       | low     | reject                     | Fixing it means editing the spec. Notes are filled at commit.                                                                                                                                                      |
| 11  | `emitReplaced` has no dedicated unit test; store-failure ordering untested (BH)                                                                | low     | reject                     | Covered through `GmailOAuthService.loopbackFailurePage.test.ts`. A store failure after the emit only means the old attempt was already reported as dropped, which is true.                                         |
| 12  | Size baseline 113 → 112 although the function grew (BH)                                                                                        | false   | reject                     | `check:components` passes and reported 112 itself.                                                                                                                                                                 |
| 13  | The acceptance criterion's "pending sign-in, Connect again" case gets LOOPBACK_BUSY, so nothing is replaced (ECH claim)                        | low     | reject                     | True: the replaced path is narrower (see Implementation Notes). The code is correct for the cases that do reach it. Fixing it would mean editing the spec.                                                         |
| 14  | Wizard keeps waiting on a replaced attempt started from another surface (ECH)                                                                  | false   | reject                     | The onboarding wizard is full-screen outside the shell, so no other Gmail Connect surface is reachable while it runs.                                                                                              |
| 15  | Prettier reformatted `SuggestionsInbox.test.tsx` (BH)                                                                                          | false   | reject                     | lint-staged applies the same formatting at commit.                                                                                                                                                                 |
| 16  | Exact-string locale tests are brittle (BH)                                                                                                     | low     | reject                     | Exact copy assertions are the project's convention for consent copy (see Lot C).                                                                                                                                   |
| 17  | The banner has hard-coded colours with no dark variant (BH)                                                                                    | false   | reject                     | `destructive` is a theme token, used the same way as `ErrorBanner`.                                                                                                                                                |
| 18  | The Verification command misses the settings tests (BH)                                                                                        | low     | reject                     | It is a spec edit. The full renderer and gmail sweep was run: 407 files, 6,605 tests passing.                                                                                                                      |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npm run check:components` -- expected: pass
- `npx vitest run tests/unit/components/suggestions tests/unit/components/integrations/GmailScanSummary.test.tsx tests/unit/pages/GmailOnboarding.test.tsx tests/unit/renderer/pages/onboarding tests/unit/utils/consentRefusalMessage.test.ts tests/unit/hooks/useGmailOAuthCompleted.test.ts tests/unit/plugins/gmail/services/oauth` -- expected: all pass
