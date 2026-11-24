---
title: 'Consent refusals are actionable on the activity card, connectors report consent, the focused graph shows its load error (DW-320, DW-321, DW-322)'
type: 'bugfix'
created: '2026-11-24'
status: 'done'
route: 'dispatch'
baseline_commit: '6747d58d798b9307210054b824e3fc1cbb45071b'
review_loop_iteration: 0
context:
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Three follow-ups from Lots F and H remain:

- **DW-320.** `GmailConnector` inherits `BaseDataConnector.testConnection`, which reports healthy while `gmail` consent is withdrawn. Its `authenticate` and `fetchData` catches drop the `code` of a thrown `ConsentGatedError`. `AppleContactsConnector.isAuthenticated` ignores consent, while its `testConnection` now refuses.
- **DW-321.** A consent-stopped activity card shows the consent message, but offers no way to act on it. Its Retry reruns straight into the same refusal, and the message is cut off by `truncate`.
- **DW-322.** A failed focused-network (ego) graph load shows an empty canvas, with no message and no Retry.

**Approach:**

- Give both connectors the same consent answer on health and auth checks, and keep thrown codes.
- Let the activity card manage consent in place.
- Route the focused-network error into the existing `'error'` state and Retry.

## Boundaries & Constraints

**Always:**

- Every new user-facing string goes through `useTranslation()`, with keys in both `en.json` and `fr.json`.
- The consent decision itself (`classifyConsentAccess`, the gates, `consentInterlock.ts`) is unchanged.
- A failure without a consent code keeps today's card: the error text and Retry.
- A failed focused-network refresh (not the first load) keeps the network on screen.

**Never:**

- No new IPC channel and no change to `activity:retry` / `reinvokeWorkflow`.
- No navigation away from the current page to manage consent.

**Decisions:**

- **DW-321 (user decision 2026-11-24).** The card manages consent in place. For a failed card with a consent code, the expanded body shows:
  - the full consent message;
  - a "Manage consent" disclosure, which reveals the Gmail consent row (the same component as the Suggestions inbox banner).

  Retry stays hidden until consent is granted from that card.

- **DW-320.**
  - `testConnection` on both connectors returns the consent refusal (`success: false` and the `CONSENT_*` code) before reading credentials or status.
  - `isAuthenticated` on both returns `false` while consent is not `allow`.
  - A thrown `ConsentGatedError` keeps its `code` in every connector catch.

## I/O & Edge-Case Matrix

| Scenario                         | Input / State                                                 | Expected Output / Behavior                                        | Error Handling                  |
| -------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------- |
| Gmail health, consent refused    | `testConnection` with `gmail` consent withdrawn or unreadable | `success: false` with that `CONSENT_*` code; credentials not read | N/A                             |
| Gmail health, consent allowed    | Consent `allow`                                               | Today's result (healthy when authenticated)                       | N/A                             |
| Thrown consent error             | `ConsentGatedError` thrown into `authenticate` or `fetchData` | `success: false` with its `code`                                  | N/A                             |
| isAuthenticated, consent refused | Either connector, consent not `allow`                         | `false`                                                           | N/A                             |
| Consent card                     | Failed activity with a consent code                           | Expanded body: full consent message and Manage consent; no Retry  | N/A                             |
| Grant from the card              | Consent granted from the card's row                           | Retry appears on that card                                        | Grant fails: Retry stays hidden |
| Other failure                    | Failed activity without a consent code                        | Today's card: error text, Retry, no consent control               | N/A                             |
| Focused load fails               | `useFocusedNetworkSeed` `'load'` rejects                      | Error card with Retry; Retry calls the focused-network refetch    | N/A                             |
| Focused retry loading            | Retry pressed                                                 | Error card held, Retry disabled; on success the network renders   | N/A                             |
| Focused refresh fails            | A `'refresh'` rejects with a network shown                    | Network stays                                                     | N/A                             |

</frozen-after-approval>

## Code Map

- `src/plugins/gmail/services/GmailService.ts:63,75-85,184` -- the gate is a private `consentGate` (`GmailConsentGate = () => Promise<GmailConsentRefusal | null>`, from `gmailConsentGate.ts`). Add a public `checkConsent()` that delegates to it.
- `src/plugins/gmail/GmailConnector.ts:60-163` -- override `testConnection`: on a refusal, return `{ success: false, error, code }` before the auth check, else defer to `super.testConnection`. `isAuthenticated` returns `false` on a refusal. In the `authenticate` and `fetchData` catches (`:91-97`, `:156-162`), spread `code` when the error is a `ConsentGatedError` (`src/services/kg/privacy/consentInterlock.ts:85`).
- `src/services/kg/integrations/connectors/BaseDataConnector.ts:172-221` -- read only; do not change the base.
- `src/plugins/apple-contacts/connector/AppleContactsConnector.ts:143-152` -- `isAuthenticated` checks `checkMacContactsConsent()` first and returns `false` unless `'allow'`.
- `src/renderer/src/components/integrations/GmailScan/GmailScanConsentCta.tsx` -- reuse it as is in the card, with `onConsentGranted`. Every consent code on an activity today comes from Gmail: `GmailScanHelpers`, `ContactSuggestionPipeline` and `DataSourceScanOrchestrator` pass it, while `AppleContactsImportSync` never does.
- `src/renderer/src/components/activity/ActivityCard.tsx:210-240,287-310` -- the failed row (`truncate` span with `activityErrorMessage`, Retry `(onRetry ?? onCancel)(id)`) and the collapsible body.
  - For a consent code (`isConsentRefusalCode(activity.errorCode)`):
    - hide Retry in the row, and give the span a `title` with the full text;
    - in the expanded body, render the full consent message and `<GmailScanConsentCta onConsentGranted={…}/>`;
    - a local `consentGranted` flag shows Retry once a grant succeeds.
  - Keep the card within the component-size limits. A small `ActivityConsentActions` component is fine.
- `src/renderer/src/hooks/domain/useFocusedNetworkSeed.ts:66-161` -- returns `{ seedNodes, seedOrigin, isLoading, error, refetch }`. `error` is set only on a failed `'load'`; `refetch` clears it and sets `isLoading`.
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx:157-158,310-317,484-489` -- destructure `error`, `isLoading` and `refetch` from `useFocusedNetworkSeed`. While `centerEntityId` is set, pass the focused error and loading state as `seedError` / `seedLoading`, and point `GraphModeEmptyState` `onRetry` / `retrying` at the focused refetch and loading state.
- `src/renderer/src/hooks/domain/useGraphDeclutterDisclosure.ts:160-224` -- `nextEmptyDecision` returns `canvas` for `isFocusedNetwork` before `errorDecision` runs. Run `errorDecision` first. Check that `GraphModeEmptyState`'s `'error'` copy is not mode-specific (`:67`); if it is, use the `graphMode.emptyState.error.*` keys regardless of mode.
- Tests:
  - `tests/unit/connectors/GmailConnector.test.ts`, `AppleContactsConnector.test.ts`, `tests/unit/plugins/gmail/services/gmailConsentGate.test.ts` (or the `GmailService` tests for `checkConsent`).
  - `tests/unit/components/activity/ActivityCard.test.tsx`.
  - `src/renderer/src/hooks/domain/__tests__/useFocusedNetworkSeed.test.ts`, `tests/unit/hooks/useGraphDeclutterDisclosure.test.ts`, `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx`.

## Tasks & Acceptance

**Execution:**

- [x] `GmailService.ts`, `GmailConnector.ts`, `AppleContactsConnector.ts` -- consent-aware health and auth checks, thrown codes kept (DW-320).
- [x] `ActivityCard.tsx` (+ optional `ActivityConsentActions.tsx`), locales if needed -- manage consent in place; Retry only after a grant (DW-321).
- [x] `KnowledgeGraphView.tsx`, `useGraphDeclutterDisclosure.ts` -- focused-network error and Retry (DW-322).
- [x] Unit tests for every matrix row.

**Acceptance Criteria:**

- Given a Gmail scan stopped by consent, when the user expands its activity card and grants consent there, then Retry appears and reruns the scan.
- Given the change, then `npm run typecheck`, `npm run lint`, `npm run check:components`, `npm run check:circular` and the listed tests pass.

## Implementation Notes

- DW-320: `GmailService.checkConsent()` delegates to the gate. `GmailConnector.testConnection` returns the refusal before `super.testConnection`; a thrown gate error keeps its code. A local `consentCodeOf` helper (in each connector) spreads the `ConsentGatedError` code in every `ServiceResult` catch (Gmail: authenticate, fetchData, disconnect; Apple: authenticate, testConnection, fetchData, getSyncStats).
- DW-321: `useActivityConsentRetry` (consent message, `retryBlocked`, `markConsentGranted`) keeps `ActivityCard` under the complexity limit; `ActivityConsentActions` renders the full message and `GmailScanConsentCta`. No new strings (reuses `settings.integrations.manageConsent`). When stages exist, the expanded step list also shows the consent copy under the failed step (DW-280), so the message appears twice in the expanded body.
- DW-322: `GraphModeEmptyState` error copy is mode-neutral; no change needed there. The old `nextEmptyDecision` test "a focused network never shows the error shell" was replaced by the DW-322 cases.

## Spec Change Log

## Review Triage Log

Layers: blind-hunter (12), edge-case-hunter (6), verification-gap (1 gap). Duplicates merged per root cause.

| #   | Finding (layers)                                                                                                                                                                             | Verdict | Route  | Evidence                                                                                                                                                                                                                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Retry depends on a per-card grant flag: consent granted elsewhere never shows Retry; grant-then-revoke shows it while withdrawn; a card without Dismiss is left with no control (BH, ECH x3) | medium  | patch  | `useActivityConsentRetry` keeps `consentGranted` in local state set only by that card's row. Retry now follows the gmail consent record (read on mount, refreshed on the row's changes), which keeps the frozen decision (hidden until consent is granted) and covers the other paths. |
| 2   | "Grant fails" test cannot fail (BH)                                                                                                                                                          | medium  | patch  | Its stub button has no handler. Stub now models a failed grant.                                                                                                                                                                                                                        |
| 3   | Gmail consent row shown for any workflow's consent code (BH, ECH)                                                                                                                            | low     | patch  | The retry path stores any `ConsentGatedError` code; only Gmail workflows get the CTA now.                                                                                                                                                                                              |
| 4   | Full message only in a `title` on the collapsed row (BH)                                                                                                                                     | low     | patch  | `title` is not reliably announced. `aria-describedby` to an `sr-only` copy.                                                                                                                                                                                                            |
| 5   | Consent copy shown twice with stages (BH)                                                                                                                                                    | low     | patch  | Actions block and step list both render it; the actions block omits it when the step list shows it.                                                                                                                                                                                    |
| 6   | `consentCodeOf` copied into both connectors plus five inline copies (BH)                                                                                                                     | low     | patch  | One helper exported from `consentInterlock.ts`, used at every site.                                                                                                                                                                                                                    |
| 7   | Gmail `testConnection` reads the gate twice; refusal lacks `data.healthy` (BH, ECH)                                                                                                          | low     | patch  | Base `isAuthenticated` re-runs `checkConsent`; a change in between yields 'Not authenticated' without a code. Single read, base-shaped results.                                                                                                                                        |
| 8   | Untested catch spreads: Apple authenticate/testConnection/getSyncStats, Gmail disconnect, Gmail isAuthenticated throw (VG gap, BH)                                                           | medium  | patch  | Deleting any spread passes every test. One test each.                                                                                                                                                                                                                                  |
| 9   | Removed test leaves no regression for focused network with no error ⇒ canvas (BH)                                                                                                            | low     | patch  | Case added.                                                                                                                                                                                                                                                                            |
| 10  | A persistent focused-network failure leaves only Retry; the canvas's exit-focus control is gone (ECH)                                                                                        | medium  | patch  | The error shell replaces the canvas. Secondary action leaves the focused view.                                                                                                                                                                                                         |
| 11  | `isAuthenticated` false now means logged out or consent refused (BH)                                                                                                                         | low     | reject | Recorded decision; neither `connector:is-authenticated` nor `connector:test-connection` has a production caller (`useConnectors` is unused).                                                                                                                                           |
| 12  | "Focused refresh fails" row untested (BH)                                                                                                                                                    | false   | reject | `useFocusedNetworkSeed.refresh.test.ts:108` asserts a failed refresh leaves `error` null (VG).                                                                                                                                                                                         |
| 13  | Spec frontmatter and logs out of step (BH)                                                                                                                                                   | false   | reject | Logs filled now; Code Map is planning-time; the shipped hook and no new keys are recorded in Implementation Notes.                                                                                                                                                                     |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npm run check:components` -- expected: pass
- `npm run check:circular` -- expected: pass
- `timeout 600 npx vitest run tests/unit/connectors tests/unit/plugins/gmail tests/unit/components/activity tests/unit/hooks tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx src/renderer/src/hooks/domain src/renderer/src/components/RelationshipGraph` -- expected: all pass
