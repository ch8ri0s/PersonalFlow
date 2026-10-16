---
title: 'Consent-stopped Gmail scan: carry error_code to the renderer, translated copy and a Manage-consent CTA (DW-202)'
type: 'bugfix'
created: '2026-10-16'
status: 'done'
baseline_revision: '3300972a0da82b6dba6aafb113400d4675886f97'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: ['oversized']
deferred:
  - summary: >-
      The Suggestions inbox Gmail scan trigger, the one in-app scan surface users can reach, never surfaces a consent-stopped scan: no translated copy and no Manage consent button.
    evidence: |-
      useSuggestionsInbox.ts useGmailScanTrigger (Refresh button, plus auto-trigger on an empty inbox) polls gmailScanClient.progress() and treats status 'error' as finished. It only refreshes suggestions; a failed gmail:refresh result only does console.warn. A user who withdrew Gmail consent (Story 62.5) presses Refresh and sees nothing. This predates DW-202: the inbox never showed any scan error, and it reads no transform DW-202 changed. A fix needs an error state in the inbox and the consent copy plus GmailScanConsentCta there.
    location: >-
      src/renderer/src/components/suggestions/useSuggestionsInbox.ts:154
    severity: medium
  - summary: >-
      The Activity Center shows raw backend English ("Consent for Gmail is missing or has been withdrawn") for a consent-stopped Gmail scan.
    evidence: |-
      applyGmailScanError (GmailScanHelpers.ts:345) and DataSourceScanOrchestrator.setErrorStatus pass error.message to activityRegistryService.failActivity. ActivityCard and ActivityStepList then render that text as-is. The CONSENT_* code never reaches the activity record, so the renderer cannot translate it. This predates DW-202.
    location: >-
      src/plugins/gmail/services/GmailScanHelpers.ts:345
    severity: low
  - summary: >-
      Neither the Gmail scan summary error box nor GmailOnboardingErrorPanel is a live region, so screen-reader users are not told when a scan or onboarding step fails.
    evidence: |-
      GmailOnboardingErrorPanel (used for every onboarding error) renders the message in a plain <p>, with no role="alert" or aria-live. GmailScanSummary's error box is the same. The new Manage consent disclosure follows the WAI-ARIA disclosure pattern, but the error text that introduces it is never announced. This predates DW-202.
    location: >-
      src/renderer/src/pages/onboarding/GmailOnboardingPanels.tsx:41
    severity: low
---

<intent-contract>

## Intent

**Problem:** The main process puts `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` on `scanProgress.error_code` when a Gmail scan is stopped by consent, but both renderer transforms drop it. `useDataSourceScan.transformProgress` and the preload `transformScanProgressFromBackend` map only `error_message`. As a result a consent-stopped scan shows the raw backend English, and the user gets no way to restore consent.

**Approach:** Carry `errorCode` through both transforms and their types. Surfaces map it with `consentRefusalMessage`. When it is a consent code, they offer a "Manage consent" CTA that reveals the existing Gmail `IntegrationConsentRow`. The row's Review & allow is the established grant-only path. This applies to `GmailScanSummary` (named by the intent) and to the onboarding discovery step, which is the only mounted Gmail-scan-progress surface.

## Boundaries & Constraints

**Always:** Any non-consent error keeps today's text: `errorMessage` in the summary, and `errorMessage || t('onboarding.gmail.error.message')` in onboarding. The raw `errorMessage` is never shown when the code is `CONSENT_*`. Try Again / Retry stay available. All copy comes from i18n keys that exist in both en.json and fr.json. This change reuses `settings.integrations.consentRequiredMessage`, `consentUnavailableMessage` and `manageConsent`. Keep every file ≤ 500 code lines and every new function ≤ 100 (`npm run check:components`).

**Never:** Do not edit the deferred-work ledger, the main-process emitters, `consentRefusalMessage.ts`, `IntegrationConsentRow.tsx`, or `useConsentGatedConnect`. Do not route the CTA through `useConsentGatedConnect`: for `gmail` it expects an OAuth attempt id and arms pending-grant markers. Do not call `useConsent().grantConsent` from a new file (`consent-single-writer.test.ts`). Do not mount `GmailScanSummary` anywhere. Do not auto-rescan when consent changes. Do not show the CTA for the onboarding OAuth-failure (DW-201) path.

## I/O & Edge-Case Matrix

| Scenario                     | Input / State                                                                                                       | Expected Output / Behavior                                                                                                               | Error Handling                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Transform carries code       | `scan:progress` payload with `error_code:'CONSENT_REQUIRED'` (datasource channel and `gmail:scan:progress` preload) | `progress.errorCode === 'CONSENT_REQUIRED'`. Absent → `undefined`                                                                        | none                           |
| Summary, consent required    | `status:'error'`, `errorCode:'CONSENT_REQUIRED'`, `errorMessage:'<raw>'`                                            | consentRequiredMessage shown, `<raw>` absent. Manage consent + Try Again shown                                                           | none                           |
| Summary, consent unavailable | `errorCode:'CONSENT_UNAVAILABLE'`                                                                                   | consentUnavailableMessage, same CTA                                                                                                      | none                           |
| CTA click                    | Manage consent clicked                                                                                              | `aria-expanded` true; Gmail `integration-consent-row` revealed; its Review & allow → Allow grants `gmail` once; `onScanAgain` not called | grant failure shown by the row |
| Summary, other error         | no code / other code                                                                                                | raw `errorMessage`, Try Again only, no CTA                                                                                               | none                           |
| Onboarding, consent-stopped  | progress `{status:'error', errorCode:CONSENT_*, errorMessage:'<raw>'}`                                              | error panel: translated consent copy, no `<raw>`, Manage consent CTA, Retry/Manual/Skip kept                                             | none                           |
| Onboarding, other error      | progress error without code                                                                                         | unchanged text, no CTA                                                                                                                   | none                           |

</intent-contract>

## Code Map

- `src/renderer/src/ipc/events/datasourceEvents.ts:12-26` -- `DatasourceScanProgressPayload`. It has no `error_code`.
- `src/renderer/src/hooks/integrations/useDataSourceScan.ts:16-57` -- `DataSourceScanProgress` + `transformProgress` (`:48` maps only `error_message`). `useGmailScan.ts:17` aliases it as `GmailScanProgress`, which is the type `GmailScanSummary` reads.
- `src/main/preload/helpers/transforms.ts:13-30` -- `transformScanProgressFromBackend` feeds `window.kg.gmailScan.onProgress/getProgress/getStatus` (`src/main/preload/gmailScan.ts:27-57`).
- `src/renderer/src/types/kg-api-domains.d.ts:372-388` -- `GmailScanProgress`, the `window.kg.gmailScan` type that onboarding receives.
- `src/renderer/src/components/integrations/GmailScan/GmailScanSummary.tsx:34-52` -- error branch, using react-i18next `t`. It is unmounted: only `GmailScan/index.ts` re-exports it, and `tests/e2e/settings/gmail-scan-suggestions.spec.ts:308-370` pins the product decision to leave it unmounted. Because of that, it is verified at the component surface.
- `src/renderer/src/pages/onboarding/GmailOnboarding.tsx:30-34` (`LatestProgressState`), `:222-251` (progress listener; error branch at `:247`), `:471-478` (error panel render). It already uses `consentRefusalMessage` at `:108-112` (DW-201). The file is at 467/500 code lines.
- `src/renderer/src/pages/onboarding/GmailOnboardingPanels.tsx:18-64` -- `GmailOnboardingErrorPanel`, which is presentational.
- `src/renderer/src/utils/consentRefusalMessage.ts` -- `(code, t) => string | null`. Read-only.
- `src/renderer/src/components/settings/privacy/IntegrationConsentRow.tsx:47-51,278-420` -- self-contained (`integrationType`, `onConsentChange?`). It owns `useConsent` plus Review & allow → `IntegrationConsentDialog` → `grantConsent`. Its header explains why the gated-connect hook is not used for grant-only flows. Read-only.
- `src/renderer/src/components/settings/panels/IntegrationCard.tsx:283-295` -- existing "Manage consent" CTA (precedent for the label).
- `src/renderer/src/hooks/privacy/consentGatedConnectRunner.ts:141-153` -- evidence: a `gmail` action without `oauthAttemptId` logs an error.
- Tests: `tests/unit/pages/GmailOnboarding.test.tsx:625-652` (progress-error pattern: `driveToDiscovery`, `capturedProgressCallback`); `tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx:98-180` (mocking `useConsent` / `IntegrationConsentDialog`); `tests/unit/preload/search.test.ts:1-13` (`electron` mock). `tests/unit/preload` → node project; components/hooks/pages → happy-dom.

## Tasks & Acceptance

**Execution:**

- `src/renderer/src/ipc/events/datasourceEvents.ts` -- add an optional `error_code` (consent refusal code) to the payload.
- `src/renderer/src/hooks/integrations/useDataSourceScan.ts` -- add `errorCode?: string` to `DataSourceScanProgress`; map `raw.error_code` in `transformProgress`.
- `src/renderer/src/types/kg-api-domains.d.ts` -- add `errorCode?: string` to `GmailScanProgress`.
- `src/main/preload/helpers/transforms.ts` -- map `errorCode: raw.error_code` in `transformScanProgressFromBackend`, so the declared type is true.
- `src/renderer/src/components/integrations/GmailScan/GmailScanConsentCta.tsx` (new) -- a "Manage consent" `Button` (`aria-expanded`, `aria-controls` while open) that toggles a region rendering `<IntegrationConsentRow integrationType="gmail" />`. This is shared by both surfaces.
- `src/renderer/src/components/integrations/GmailScan/GmailScanSummary.tsx` -- extract the error branch into its own component. The message is `consentRefusalMessage(errorCode, t) ?? errorMessage`. Render `GmailScanConsentCta` only for a consent code; Try Again is always rendered.
- `src/renderer/src/pages/onboarding/GmailOnboarding.tsx` + `GmailOnboardingPanels.tsx` -- lift `errorCode` into `LatestProgressState`. The progress error branch uses `consentRefusalMessage(progress.errorCode, t) ?? (progress.errorMessage || t('onboarding.gmail.error.message'))`. The error panel gets an optional flag that renders `GmailScanConsentCta`. The flag is true only while `latestProgress` is a consent-coded `error`, which `startDiscovery` resets.
- Tests -- new `tests/unit/preload/gmailScan.test.ts` (drive `gmailScanAPI.onProgress` through a captured `ipcRenderer.on` listener), new `tests/unit/hooks/integrations/useDataSourceScan.test.ts` (mock `ipc/clients`), new `tests/unit/components/integrations/GmailScanSummary.test.tsx` (all summary + CTA matrix rows, both locales' keys exist), extend `tests/unit/pages/GmailOnboarding.test.tsx` (both onboarding rows).

**Acceptance Criteria:**

- Given a `gmail:scan:progress` event `{status:'error', error_code:'CONSENT_REQUIRED', error_message:'<raw>'}` reaches onboarding's discovery step through `window.kg.gmailScan.onProgress`, when the error panel renders, then it shows the translated consent copy and a Manage consent CTA, and never `<raw>`.
- Given the summary shows a consent refusal, when the user clicks Manage consent, then Review & allow, then Allow, then Gmail consent is granted through `IntegrationConsentRow`'s existing path, and Try Again remains available to rescan.
- Given the change, when `npm run check:components` and `tests/unit/architecture/consent-single-writer.test.ts` run, then both pass.

## Spec Change Log

## Review Triage Log

### 2026-10-16 — Review pass

- verdicts: 21 findings — high 0, medium 2, low 14, false 5, maybe-false 0
- findings:
  - `[medium]` `[defer]` BH: the Suggestions inbox, the one Gmail scan trigger users can reach after onboarding, hides consent stops. Verified: `useSuggestionsInbox.ts:154-200` `useGmailScanTrigger` (Refresh button + auto-trigger on an empty inbox) treats `status:'error'` as finished and only refreshes suggestions. A `refresh` failure only does `console.warn`. A user who withdrew Gmail consent gets no feedback at all. This predates the change: the inbox never surfaced any scan error and uses no transform the change touches. Deferred.
  - `[low]` `[reject]` BH: after Allow, the panel still says consent was withdrawn next to a Granted row, because `onConsentChange` is not wired. The outcome is real, but the error box still describes the scan that did fail, and Try Again sits right there. A consent-stopped scan is rare (the summary is unmounted; onboarding just granted consent). The fix needs new state plus new en/fr copy.
  - `[low]` `[reject]` BH: the onboarding panel title "Connection Failed" and the reused copy's "sync" wording do not fit a consent stop. The title was already used for every discovery error. The wording comes from `consentRefusalMessage`, which the intent prescribes. The scenario is rare, and the fix needs new en/fr keys.
  - `[low]` `[reject]` BH: the `CONSENT_UNAVAILABLE` copy says "Use Manage consent" on the DW-201 OAuth-failure path, which shows no button. This copy/button gap shipped with DW-201. It needs the consent store to be unreadable during the OAuth callback (rare). Showing the button there needs new state to track the failure code.
  - `[low]` `[reject]` BH: `startOAuthFlow` (`GmailOnboarding.tsx:133-135`) shows a raw `authResult.error` for a consent refusal. This predates the change. It needs consent to change between `requestConnect`'s fresh `hasConsent` read and `gmail:startOAuth` (a race). The fix adds a `??` fallback branch.
  - `[low]` `[defer]` BH: the Activity Center shows raw backend English for a consent-stopped scan. Verified: `applyGmailScanError` (`GmailScanHelpers.ts:345`) and `DataSourceScanOrchestrator.setErrorStatus` pass `error.message` to `failActivity`, and no code reaches the activity record. A withdrawn-consent user who presses Refresh in the inbox meets it. This predates the change. The fix needs the code carried through the activity registry. Deferred.
  - `[low]` `[reject]` BH: nothing guards against the preload and hook progress transforms drifting apart. They already differ on unrelated fields. New progress fields are rare. A shared module or parity test is more than a direct correction.
  - `[low]` `[reject]` BH: the onboarding tests hard-code English copy instead of looking it up in `en.json`. The harm is to developers only and shows up only when that copy changes. The existing DW-201 tests in the same file use the same convention, and switching is a refactor.
  - `[false]` `[reject]` BH: the `errorCode` comments are too narrow because `error_code` is a general code. Refuted: the backend only assigns `ConsentGatedError.code`, typed `CONSENT_REQUIRED | CONSENT_UNAVAILABLE` (`GmailScanHelpers.ts:340-341`, `DataSourceScanOrchestrator.ts:409-410`, `consentInterlock.ts:86`). `RATE_LIMITED` in the tests is only a robustness probe. The aside about the `LatestProgressState` doc pointing to `window.d.ts` concerns a comment this diff did not change, and `window.d.ts` does expose the type through `GmailScanOperations`.
  - `[false]` `[reject]` BH: effort spent on the unmounted `GmailScanSummary`. Refuted: the intent explicitly names `GmailScanSummary.tsx`'s error branch, and the e2e pin keeps the component undeleted on purpose (story 24-4).
  - `[low]` `[defer]` BH: screen-reader gaps. The new disclosure follows the WAI-ARIA disclosure pattern (`aria-expanded`/`aria-controls`; no region role or focus move needed). The real part predates the change: neither the summary's error box nor `GmailOnboardingErrorPanel` (used for every onboarding error) is a live region, so error text is not announced. Deferred.
  - `[low]` `[patch]` ECH: a consent-coded error that lands after Cancel survives Retry → Connect, so a later OAuth failure showed the Manage consent button. Fixed: `startOAuthFlow` now resets `latestProgress` next to `setError(null)`. A new GmailOnboarding test covers Cancel → consent error → Retry → Connect → OAuth failure with no button, and fails without the fix.
  - `[low]` `[reject]` ECH: `onConsentChange` is not passed, so the copy stays stale after a grant. This shares a root cause with the stale-copy row above and is rejected on the same grounds (rare scenario; needs new state plus new copy).
  - `[low]` `[patch]` ECH: `useDataSourceStatus.transformStatus` builds the widened `DataSourceScanProgress` but dropped `error_code`. Fixed: it now maps `errorCode` as `transformProgress` does, and the new `tests/unit/hooks/integrations/useDataSourceStatus.test.ts` asserts it. The hook has no importers today.
  - `[low]` `[patch]` VG (other): `useDataSourceStatus` drops `error_code`. Same root cause and fix as the ECH row above.
  - `[false]` `[reject]` IA: the named display surface has no users; the visible effect lands on onboarding. No bad outcome under any reading: the intent's goal sentence covers every consent-stopped Gmail scan, and the named `kg-api-domains` type's only live reader is onboarding. Non-consent onboarding text is unchanged, and tests pin that.
  - `[false]` `[reject]` IA: the named type sits on the other pipeline; the diff fixes both. Not a defect: mapping `error_code` in the type's producer (`transformScanProgressFromBackend`) is what makes the named type truthful.
  - `[false]` `[reject]` IA: the button shows the consent row inline instead of opening Settings' `IntegrationDetailDialog`. Refuted: the intent's parenthetical names "the Integrations consent row", and the diff shows exactly `IntegrationConsentRow`. Settings has no deep link into a section (`useSettingsLogic.ts:348` always starts on 'general').
  - `[medium]` `[defer]` IA: the Suggestions inbox scan surface is untouched. Same root cause as the inbox row above; deferred with it.
  - `[low]` `[patch]` IA: the sibling `useDataSourceStatus` transform drops the code. Same root cause and fix as the ECH row above.
  - `[low]` `[reject]` IA: the reused Settings strings say "sync" rather than "scan". The wording comes from the `consentRefusalMessage` keys the intent prescribes. The scenario is rare, and changing it needs new en/fr keys.

## Design Notes

The intent names `GmailScanSummary`, but no route mounts it, so changing only that file would not reach any user. Its first sentence covers any consent-stopped Gmail scan. It also names the `window.kg.gmailScan` type, whose only live reader is onboarding. So onboarding gets the same copy and CTA. A typed field with no live consumer would not deliver the fix.

The CTA reveals the consent row instead of opening the disclosure dialog directly. The row shows the current state (Revoked / Unavailable). It also offers Revoke as well as Allow for unreadable rows, and it is the one grant-only writer.

## Verification

**Commands:**

- `npx vitest run tests/unit/components/integrations/GmailScanSummary.test.tsx tests/unit/hooks/integrations/useDataSourceScan.test.ts tests/unit/preload/gmailScan.test.ts tests/unit/pages/GmailOnboarding.test.tsx tests/unit/renderer/pages/onboarding tests/unit/architecture/consent-single-writer.test.ts tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx` -- expected: all pass
- `npm run typecheck` -- expected: exit 0
- `npx eslint <changed files>` -- expected: no errors
- `npm run check:components` -- expected: within limits

## Auto Run Result

Status: done

**Summary:** When consent stops a Gmail scan, it now shows translated consent copy and a Manage consent button, not the raw backend English. The main process already set `scanProgress.error_code`; both renderer paths now carry it as `errorCode`: the datasource hook (`useDataSourceScan`, and the unused `useDataSourceStatus`) and the preload `window.kg.gmailScan` bridge. `GmailScanSummary`'s error branch (named by the intent, unmounted in the app) and the onboarding discovery step (the only mounted Gmail-scan-progress surface) map it through `consentRefusalMessage`. For `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` they show a new Manage consent button. It reveals the existing Gmail `IntegrationConsentRow`, whose Review & allow is the established grant-only path. Try Again / Retry are kept, and non-consent errors keep their existing text.

**Files changed:**

- `src/renderer/src/ipc/events/datasourceEvents.ts`: `error_code` on the datasource progress payload.
- `src/renderer/src/hooks/integrations/useDataSourceScan.ts`: `errorCode` on `DataSourceScanProgress`, mapped in `transformProgress`.
- `src/renderer/src/hooks/integrations/useDataSourceStatus.ts`: `transformStatus` maps `errorCode` too (review patch).
- `src/renderer/src/types/kg-api-domains.d.ts`: `errorCode` on the `window.kg.gmailScan` `GmailScanProgress` type.
- `src/main/preload/helpers/transforms.ts`: `transformScanProgressFromBackend` maps `errorCode`.
- `src/renderer/src/components/integrations/GmailScan/GmailScanConsentCta.tsx` (new): Manage consent disclosure that reveals the Gmail `IntegrationConsentRow`.
- `src/renderer/src/components/integrations/GmailScan/GmailScanSummary.tsx`: error branch extracted to `GmailScanError`; consent copy and button for consent codes.
- `src/renderer/src/pages/onboarding/GmailOnboarding.tsx`: consent copy for consent-coded scan errors; `scanStoppedByConsent` flag; `startOAuthFlow` resets `latestProgress` (review patch).
- `src/renderer/src/pages/onboarding/GmailOnboardingPanels.tsx`: optional `showConsentCta` on the error panel.
- Tests:
  - New: `tests/unit/preload/gmailScan.test.ts`, `tests/unit/hooks/integrations/useDataSourceScan.test.ts`, `tests/unit/hooks/integrations/useDataSourceStatus.test.ts`, `tests/unit/components/integrations/GmailScanSummary.test.tsx`.
  - Extended: `tests/unit/pages/GmailOnboarding.test.tsx`, with the consent-stopped scan, the grant flow, Retry, non-consent errors, the stale-button race, and no button on the DW-201 path.

**Review findings:** 21 total: high 0, medium 2, low 14, false 5.

- **Patched (2 entries, 4 findings, all low):**
  - Stale onboarding button after Cancel → Retry → Connect → OAuth failure (ECH).
  - `useDataSourceStatus` dropping `error_code` (ECH, VG, IA).
- **Deferred (3 entries, 4 findings):**
  - The Suggestions inbox scan trigger hides consent stops (medium; BH and IA).
  - Activity Center raw English (low).
  - Error panels are not live regions (low).
- **Rejected (13):**
  - Stale copy after a grant (BH and ECH): rare scenario, fix needs new state and copy.
  - Panel title and "sync" wording (BH and IA): the title was already used for every discovery error; the wording comes from the copy the intent prescribes; rare.
  - `CONSENT_UNAVAILABLE` copy on the DW-201 path without a button: shipped with DW-201, rare, needs new state.
  - Raw `startOAuth` error: a race, and the fix adds a branch.
  - Transform drift guard: rare, more than a direct correction.
  - Hard-coded English in tests: matches the file's convention; developer-only.
  - Narrow type comments: false; the backend only sets consent codes.
  - Effort on an unmounted component: false; the intent names it.
  - Three intent-alignment divergences: false; no bad outcome under any reading. The intent names the row, and Settings has no deep link.

  Each row in the Review Triage Log carries its reason.

**Follow-up review recommendation:** false. This first pass patched 0 high and 0 medium entries (2 low).

**Verification:** after the patches:

- The spec's vitest set plus `tests/unit/hooks/integrations/useDataSourceStatus.test.ts`: 8 files, 102 tests passed. This includes `consent-single-writer.test.ts` and `IntegrationConsentRow.test.tsx`.
- `npm run typecheck`: exit 0.
- `npx eslint` on the 9 changed source files: exit 0.
- `npm run check:components`: within limits (`GmailOnboarding.tsx` 475/500).

Every row of the I/O matrix has a covering test that ran and passed. The implementer reported that removing each fix made its tests fail. `useDataSourceStatus.ts` still has a Prettier formatting warning in lines this change did not touch.

**Residual risks:**

- The three deferred items above. The Suggestions inbox is the one consent-stop surface users can reach that still gives no feedback.
- `GmailScanSummary` stays unmounted (e2e-pinned product decision), so its consent button is verified only at the component level.
