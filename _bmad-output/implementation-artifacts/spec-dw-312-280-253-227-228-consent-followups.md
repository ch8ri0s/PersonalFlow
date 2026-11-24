---
title: 'Consent refusals keep their code and their translated copy everywhere (DW-312, DW-280, DW-253, DW-227, DW-228)'
type: 'bugfix'
created: '2026-11-23'
status: 'done'
route: 'dispatch'
baseline_commit: 'f1a9a1601bab1ab2041925f036b834f435c034d8'
review_loop_iteration: 0
context:
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Consent refusals still lose their code or their translated copy on five paths:

- **DW-312.** The Suggestions inbox consent banner keeps saying access is stopped after consent is granted from its own Manage consent row.
- **DW-280.** The Activity Center shows the backend English ("Consent for Gmail is missing or has been withdrawn") for a consent-stopped scan, because the `CONSENT_*` code never reaches the activity record.
- **DW-253.** `readConsentRows` returns English text or raw exception messages as its error, and logs nothing.
- **DW-227.** `GmailConnector.fetchData` drops the `code` of a failed `getMessages`.
- **DW-228.** `AppleContactsConnector.testConnection` reports healthy while `mac_contacts` consent is withdrawn, and its failures drop `code`.

**Approach:** Carry the consent code end to end: activity record → Activity Center, connector results, consent-load reads. Render the translated `consentRefusalMessage` wherever a code is present. Have the banner's consent row report a grant back to the inbox.

## Boundaries & Constraints

**Always:**

- Every user-facing string goes through `useTranslation()`, with keys in both `en.json` and `fr.json`.
- A failure without a consent code keeps today's message: the error text, or `activity.failed` when there is none.
- Consent decisions (`classifyConsentAccess`, the gates, `consentInterlock.ts`) are unchanged.
- Raw backend or exception text is logged, never shown, on the paths this spec touches.

**Never:**

- No database migration. The activity's code is stored inside the existing `context` JSON column.
- No change to `GmailScanSummary` or the dedicated Gmail scan surface: it has no importer (DW-151).
- No new IPC channel.

**Decisions:**

- **DW-312.** A grant from the banner's consent row only hides the banner. No scan starts; the user presses Refresh, as `GmailScanConsentCta` documents.
- **DW-228.** When `mac_contacts` consent is not `allow`, `AppleContactsConnector.testConnection` returns the consent refusal itself: `success: false` with the `CONSENT_*` code, from `consentRefusal`, the same as `authenticate`.

## I/O & Edge-Case Matrix

| Scenario                                | Input / State                                       | Expected Output / Behavior                                                                                                          | Error Handling                  |
| --------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Scan stopped by consent                 | Gmail scan or Apple sync throws `ConsentGatedError` | The activity fails with `error_code` in its context and on the live event. The card and step list show the translated consent copy. | N/A                             |
| Other scan failure                      | Error without a consent code                        | Card shows the error message, as today                                                                                              | N/A                             |
| Persisted history                       | Failed consent activity reloaded from SQLite        | Translated copy, read from `context.error_code`                                                                                     | N/A                             |
| Retry                                   | Retry of a consent-failed activity                  | The new activity's context has no `error_code`                                                                                      | N/A                             |
| Banner grant                            | Consent granted from the banner's row               | Banner hides; no scan starts                                                                                                        | Grant fails: banner stays       |
| Banner revoke                           | Revoke from the banner's row                        | Banner stays                                                                                                                        | N/A                             |
| Consent list read fails                 | `getConsents` fails or throws                       | `error` is the stable `CONSENT_LOAD_FAILED` code; raw cause logged; row shows "could not verify", never the code                    | N/A                             |
| Gmail connector refusal                 | `getMessages` returns `CONSENT_*` code              | `fetchData` returns the same `code`                                                                                                 | N/A                             |
| Apple testConnection, consent not allow | Consent `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`  | `success: false` with the `CONSENT_*` code                                                                                          | Status failure keeps its `code` |

</frozen-after-approval>

## Code Map

- `src/renderer/src/components/integrations/GmailScan/GmailScanConsentCta.tsx` -- add optional `onConsentGranted`. Pass it to the row.
- `src/renderer/src/components/settings/privacy/IntegrationConsentRow.tsx:47,336-353` -- `onConsentChange` fires after both grant and revoke. Add an optional `onConsentGranted`, called only after `handleAllow` succeeds.
- `src/renderer/src/components/suggestions/ScanConsentBanner.tsx`, `useSuggestionsInbox.ts:141-214,347,424`, `SuggestionsInbox.tsx:388` -- expose a callback that clears `scanConsentCode`. Hold the component-size baseline (112).
- `src/services/kg/orchestration/ActivityRegistryService.ts:180,247-254,356-372` -- `failActivity(id, message?, errorCode?)` writes `context.error_code`. `toEvent` emits `error_code` from it. Retry strips `error_code` from the copied context.
- `src/services/kg/orchestration/ActivityRegistry.types.ts` -- add `error_code?: string | null` to `ActivityProgressEvent`.
- `src/plugins/gmail/services/GmailScanHelpers.ts:345`, `src/services/kg/integrations/scanning/DataSourceScanOrchestrator.ts:404-421`, `src/plugins/apple-contacts/services/AppleContactsImportSync.ts:403-409` -- pass `error.code` when the error is a `ConsentGatedError`.
- `src/renderer/src/types/kg-api-domains.d.ts:~48,~462`, `src/renderer/src/hooks/activity/useActivityCenter.ts:~41,~75,~114,~137` -- add `errorCode` to the event and `ActivityItem`. Live: `event.errorCode`. History: `context.error_code ?? context.errorCode`.
- New `src/renderer/src/components/activity/activityErrorMessage.ts` -- `consentRefusalMessage(errorCode, t) ?? errorMessage ?? t('activity.failed')`. Use it in `ActivityCard.tsx:215` and `ActivityStepList.tsx:143-149`.
- `src/renderer/src/hooks/useConsent.ts:76,90-112` -- `CONSENT_LOAD_FAILED` code instead of the English constant, `result.error` or `err.message`. `logger.warn` the raw cause. The row already hides the hook error when `loadError` is set (DW-225).
- `src/plugins/gmail/GmailConnector.ts:132-137` -- spread `messagesResult.code`, as `AppleContactsConnector.createSyncFailure` does (`:240-254`).
- `src/plugins/apple-contacts/connector/AppleContactsConnector.ts:117-122,158-182` -- `testConnection` checks consent first (the DW-228 decision), using `checkMacContactsConsent` and `consentRefusal`. `createFailureResult` and the `requestPermission` failure keep `code`.
- `_bmad-output/implementation-artifacts/deferred-work.md:3403,3412` -- renumber the second `DW-307`/`DW-308` (agent-scoped, from PR #1065) to `DW-313`/`DW-314`.
- Tests: `tests/unit/components/suggestions/SuggestionsInbox.test.tsx`, `GmailScanConsentCta` and `IntegrationConsentRow` tests, `ActivityRegistryService` tests, the `ActivityCard`/`ActivityStepList` tests, `useActivityCenter`, `tests/unit/hooks/useConsent.test.tsx`, `tests/unit/plugins/gmail/gmail-consent-code-preservation.test.ts`, `tests/unit/connectors/AppleContactsConnector.test.ts`, plus the three `failActivity` callers' tests.

## Tasks & Acceptance

**Execution:**

- [x] `IntegrationConsentRow.tsx`, `GmailScanConsentCta.tsx`, `ScanConsentBanner.tsx`, `useSuggestionsInbox.ts`, `SuggestionsInbox.tsx` -- grant callback clears the banner (DW-312).
- [x] `ActivityRegistryService.ts` + types + three callers -- consent code on the activity and the event, stripped on retry (DW-280).
- [x] Renderer activity types, `useActivityCenter.ts`, `activityErrorMessage.ts`, `ActivityCard.tsx`, `ActivityStepList.tsx` -- translated consent copy (DW-280).
- [x] `useConsent.ts` -- stable load-error code plus a log (DW-253).
- [x] `GmailConnector.ts`, `AppleContactsConnector.ts` -- keep codes; consent-aware `testConnection` (DW-227/228).
- [x] `deferred-work.md` -- renumber the duplicate ids.
- [x] Unit tests for every matrix row.

**Acceptance Criteria:**

- Given a consent-stopped Gmail scan, when the Activity Center opens (live or after restart), then the failed card shows the translated consent message and no backend English.
- Given the change, then `npm run typecheck`, `npm run lint`, `npm run check:components` and the listed tests pass.

## Implementation Notes

- **DW renumber deviation.** DW-313 / DW-314 were already taken on the baseline (Story 72.4 entries), so the second DW-307 / DW-308 became **DW-318 / DW-319** (DW-315..317 were then taken on dev by Story 70.5). References in `spec-72-5-…md` and `sprint-status.yaml` were updated to match.
- **Live event wiring.** `activityHandlers.transformProgressEvent` also forwards `errorCode` (the main process camelCases `activity:progress` itself), otherwise the live card never sees the code.
- **Step list.** Shows the consent copy for a consent code (even with no message), else the error message; a failure with neither still shows no error line (unchanged).
- **Inbox hook size.** `useGmailScanTrigger` returns `consent: { scanConsentCode, clearScanConsentCode }`, spread into the inbox return, to hold the 112-line baseline.

## Spec Change Log

## Review Triage Log

Layers: blind-hunter (13), edge-case-hunter (7), verification-gap (0 gaps + 1 other). Duplicates merged per root cause.

| #   | Finding (layers)                                                                                                                              | Verdict | Route  | Evidence                                                                                                                                                                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Retry re-invoke `failActivity` drops the consent code (BH)                                                                                    | medium  | patch  | `activityHandlers.ts:198-207` catch passes only the message, so a retried consent-stopped scan shows backend English. Code passed.                                                                                                                                      |
| 2   | `ContactSuggestionPipeline` `failActivity` not swept (BH)                                                                                     | low     | patch  | `ContactSuggestionPipeline.ts:126` drops the code; a Gmail `ConsentGatedError` (`resolveGmailAccessToken.ts:31`) can propagate there. Code passed.                                                                                                                      |
| 3   | Apple import never throws `ConsentGatedError`; added branch unreachable and its test contrived (ECH x3 claim, outer catch, per-contact catch) | low     | patch  | Only Gmail files throw `ConsentGatedError`; Apple refuses by returning a result. Branch and test reverted. The outer-catch and per-contact-catch findings are false for the same reason.                                                                                |
| 4   | Hook's raw write text shows in the row while a write is in flight (BH)                                                                        | low     | patch  | `displayError = error ?? hookError`: the row clears its own error at the start of a write, so `result.error`/`err.message` show until it settles. The row now shows only its translated error.                                                                          |
| 5   | `context.errorCode` fallback reads a key nothing writes (BH)                                                                                  | false   | reject | `activityDirectClient` uses `transformToCamelCase: true`, which renames keys inside `context`, so a stored `error_code` reaches the hook as `errorCode`; dropping the read broke the history test. Kept, commented; the backend retry strips the stored snake_case key. |
| 6   | Retry persists `"{}"` instead of null (BH)                                                                                                    | low     | patch  | `contextWithoutErrorCode` returns `{}` for a context holding only `error_code`. Returns undefined when empty.                                                                                                                                                           |
| 7   | Duplicate ternaries in `setErrorStatus` (BH)                                                                                                  | low     | patch  | Message and code each computed twice. Locals.                                                                                                                                                                                                                           |
| 8   | Grant from the banner unmounts the focused Allow button (BH)                                                                                  | low     | patch  | Clearing the code removes the banner with focus inside it; focus drops to body. Focus moves to Refresh.                                                                                                                                                                 |
| 9   | sprint-status 72.5 row and spec-72-5 bullet still lead with DW-307/308 (VG other, BH)                                                         | low     | patch  | `sprint-status.yaml:694` says "DW-307..308", which now point to other entries. Updated.                                                                                                                                                                                 |
| 10  | Gmail `testConnection` healthy while consent withdrawn; Gmail `authenticate`/`fetchData` catches drop a thrown code (BH)                      | medium  | defer  | `BaseDataConnector.testConnection` is pre-existing; DW-227/228 named the returned-result Gmail path and Apple health only. DW entry.                                                                                                                                    |
| 11  | Apple `isAuthenticated` ignores consent (ECH)                                                                                                 | low     | defer  | Pre-existing; `connector:check` has no production caller. Folded into the DW-10 entry.                                                                                                                                                                                  |
| 12  | Activity card offers no Manage consent control, Retry reruns into the refusal, consent copy truncated (BH)                                    | medium  | defer  | The card showed raw English with the same controls before; adding a consent CTA is new UI. DW entry.                                                                                                                                                                    |
| 13  | Five fixed DWs still `open` in the ledger (BH)                                                                                                | false   | reject | Closed at commit (step 5).                                                                                                                                                                                                                                              |
| 14  | Spec Code Map still says DW-313/314 (BH)                                                                                                      | false   | reject | Fix edits this build's spec; Implementation Notes record the deviation.                                                                                                                                                                                                 |
| 15  | DW-318/319 sit above DW-313/314 (BH)                                                                                                          | low     | reject | Append order of the ledger; nothing sorts by id.                                                                                                                                                                                                                        |
| 16  | sprint-status `last_updated` not bumped (BH)                                                                                                  | false   | reject | Done at commit.                                                                                                                                                                                                                                                         |
| 17  | Poll in flight re-shows the banner after a grant (ECH)                                                                                        | false   | reject | The banner shows only after the poll stopped (`error` clears the interval) or a refused refresh (no poll starts); no tick is in flight when the user can grant.                                                                                                         |
| 18  | `testConnection` catch drops a thrown code (ECH)                                                                                              | low     | reject | `checkMacContactsConsent` and `getStatus` return results; no coded throw shown.                                                                                                                                                                                         |
| 19  | No end-to-end SQLite → hook test for persisted history (BH)                                                                                   | low     | reject | Each hop is tested (registry row, `transformActivity` context passthrough, hook mapping); VG found no gap.                                                                                                                                                              |
| 20  | Inbox test mocks the CTA; failed-grant row only at row level (BH)                                                                             | low     | reject | Row test covers success/failure/revoke; CTA test covers pass-through; VG found no gap.                                                                                                                                                                                  |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npm run check:components` -- expected: pass
- `npx vitest run tests/unit/components/suggestions tests/unit/components/activity tests/unit/hooks/useConsent.test.tsx tests/unit/connectors/AppleContactsConnector.test.ts tests/unit/plugins/gmail tests/unit/components/settings/privacy` plus the `ActivityRegistryService`/`useActivityCenter` tests -- expected: all pass
