# Story 5.12: Gmail Onboarding Lite Scan + Cancel/Continue UX

Status: review

## Story

As a new PersonalFLOW user connecting Gmail during onboarding,
I want the first contact-discovery scan to finish in seconds (capped to 100 unique senders or the last 6 months, whichever stops first) and to be able to Cancel mid-scan or click Continue once it's done,
so that I get to value within seconds instead of being held hostage by a 10-minute full-mailbox scan with no escape.

**Epic context:** Epic 5 (Gmail Integration) shipped to `done` with 11 stories covering OAuth, scan, suggestion review, refresh, and adapter generalisation. Story 5.12 adds first-run UX guardrails on top of the existing scan infrastructure: a sender cap, a time-window cap, and Cancel + Continue buttons on the discovery step. PR1 (`fix/gmail-scan-progress-counter` — already merged or in review) fixed the snake/camel mismatch on the progress payload — without that, the counters in this story would never tick. Story 5.13 (LLM sender filtering) and 5.14 (deep scan on first dedup) build on top of 5.12.

**Audience:** End user during onboarding. Implementation touches the renderer (discovery step UI, scan invocation params), the main process scan service (cap honoring, classifier inlining), and IPC schemas.

## Acceptance Criteria

1. **AC1 — Lite scan params**: When `GmailOnboarding.startDiscovery` calls `gmailScan.start`, it passes `{ since: <6 months ago, ISO>, max_unique_senders: 100 }`. The exact value of `since` is computed once when the call is made (no off-by-one).

2. **AC2 — Cap honored at sender count**: The scan stops when the count of unique senders in `GmailScanService.discoveredContacts` Map first reaches 100. The check fires at the boundary of `processMessageBatch` before fetching the next page. `progress.status` flips to `'completed'` and a final progress event is emitted.

3. **AC3 — Cap honored at time window**: When `since` is set, the Gmail API call uses `q=after:<epoch>` (existing wiring at `gmailApiClient.ts:43-47`). When the API returns `nextPageToken: null` AND `since` was the limiting factor, the scan exits via the natural end-of-paging path — no special handling. The earlier of "cap" and "exhausted page-stream-since" wins.

4. **AC4 — Inline classifier filter (deterministic only)**: Each newly-extracted sender passes through the existing `ContactClassifier.classify()` from `src/services/kg/integrations/ContactClassifier.ts` BEFORE being added to the `discoveredContacts` Map. If `should_create_suggestion === false`, the sender is dropped (not added). The post-scan classifier in `ContactSuggestionPipeline` continues to run as a safety net (no removal). Story 5.13 adds the LLM second stage.

5. **AC5 — Cancel button in discovery**: While `progress.status === 'scanning'`, a "Cancel" button is rendered in the discovery step. Clicking it calls `window.kg.gmailScan.cancel()`, then transitions to `'summary'` immediately with whatever has been discovered so far. Renderer route is independent of the main-process completion event arriving.

6. **AC6 — Continue button in discovery**: When `progress.status === 'completed'`, a "Continue" button replaces the spinner-only state. Clicking it transitions to `'summary'`. The existing auto-transition via `fetchFinalResults` still fires after a short delay (~3s) so a user who walks away still proceeds — Continue is the "I've seen the numbers, take me forward now" affordance.

7. **AC7 — Cancelled status routes correctly**: The progress listener at `GmailOnboarding.tsx:152-168` handles `progress.status === 'cancelled'` by transitioning to `'summary'` with whatever has been discovered. Today the listener only acts on `'completed'` and `'error'`; `'cancelled'` left the UI on the spinner.

8. **AC8 — i18n parity**: New translation keys `onboarding.gmail.discovery.cancel`, `onboarding.gmail.discovery.continue` are added under the existing `onboarding.gmail.discovery.*` namespace in `en.json` AND `fr.json`. Test setup at `tests/setup/i18n-setup.ts` is updated.

9. **AC9 — Accessibility**: Cancel and Continue buttons have accessible names; keyboard reachable via tab; visible focus indicator. The discovery counter (already `aria-live="polite"`) keeps that wiring.

10. **AC10 — Additive backend change**: `ScanOptions` type and the `gmailScanStartSchema` Zod schema gain `since?: string` (ISO date) and `max_unique_senders?: number`. Both are optional. Existing callers (e.g. integrations panel refresh) pass neither and behave exactly as before. No KG schema changes, no IPC channel additions.

11. **AC11 — Logged exit reason**: When the cap stops the scan, `GmailScanService` logs why (`reason: 'unique_senders_cap'` or `reason: 'time_window_exhausted'`). This makes debugging in dev logs trivial and unblocks PR4's auto-trigger logic.

## Tasks / Subtasks

- [x] **Task 1 — Extend scan options** (AC: 1, 10)
  - [x] 1.1 Add `since?: string` and `max_unique_senders?: number` to `ScanOptions` in `src/plugins/gmail/services/GmailScanService.types.ts:57-63`.
  - [x] 1.2 Extend `gmailScanStartSchema` in `src/electron/validation/integrationSchemas.ts:105-108` to accept both new fields. `since` validates as `z.string().datetime()` (ISO). `max_unique_senders` as positive int.
  - [x] 1.3 Pass `since` through to `afterTimestamp` in `executeScan` (already wired further down).

- [x] **Task 2 — Honor unique-sender cap** (AC: 2, 11)
  - [x] 2.1 In `processMessageBatch` at `src/plugins/gmail/services/GmailScanService.ts:381+`, before the next-page fetch (and ideally also after the per-batch contact extraction), check `if (max_unique_senders && this.discoveredContacts.size >= max_unique_senders) { /* set status 'completed', log reason, break loop */ }`.
  - [x] 2.2 Set `this.scanProgress.status = 'completed'` and call `emitProgress()` with the final counts.
  - [x] 2.3 Log `info` with `reason: 'unique_senders_cap'` and the final size.

- [x] **Task 3 — Inline classifier in extractor** (AC: 4)
  - [x] 3.1 In `src/plugins/gmail/services/GmailContactExtractor.ts:72-101` (`upsertDiscoveredContact`), call `ContactClassifier.classify({ email_address, display_name })`. If result.`should_create_suggestion === false`, return early (do NOT add to Map, do NOT emit anything).
  - [x] 3.2 Cache classifier results within the scan instance to avoid re-classifying the same sender N times. Map of `email_address → ClassificationResult`.
  - [x] 3.3 Track count of filtered senders for diagnostics; surface as `progress.noise_filtered` (already in the type per `useDataSourceScan.ts:29`). Increment per drop.
  - [x] 3.4 Verify `ContactSuggestionPipeline` still runs the classifier as a safety net for the suggestions path. No code change there; just confirm no double-counting.

- [x] **Task 4 — Renderer scan invocation** (AC: 1, 8)
  - [x] 4.1 In `src/renderer/src/pages/onboarding/GmailOnboarding.tsx:172`, change `gmailScan.start()` to `gmailScan.start({ since: sixMonthsAgoIso, max_unique_senders: 100 })`. Compute `sixMonthsAgoIso` once at the top of `startDiscovery` (`new Date(Date.now() - 1000 * 60 * 60 * 24 * 30 * 6).toISOString()`).
  - [x] 4.2 Update preload types: `GmailScanOperations.start` params at `src/renderer/src/types/window.d.ts` should accept `since?: string` and `max_unique_senders?: number`. The preload pass-through at `src/main/preload.ts:690` should accept the new params (TypeScript-only — runtime forwards as-is).

- [x] **Task 5 — Cancel + Continue buttons** (AC: 5, 6, 7, 9)
  - [x] 5.1 In the discovery step JSX (`GmailOnboarding.tsx:389-424`), add the two buttons inside the existing centered card.
  - [x] 5.2 Cancel: visible when `progress.status === 'scanning'`. Tap → `await window.kg.gmailScan.cancel()`, then `setStep('summary')` and call `fetchFinalResults()` (so the suggestions get persisted from what's been discovered).
  - [x] 5.3 Continue: visible when `progress.status === 'completed'`. Tap → `setStep('summary')` and call `fetchFinalResults()`.
  - [x] 5.4 Add `progress.status === 'cancelled'` branch to the `onProgress` listener at `GmailOnboarding.tsx:152-168`. Treat the same as Cancel: route to summary.
  - [x] 5.5 The component needs to read `progress.status` from somewhere accessible to the JSX. Today `progress` is consumed inside the listener closure; lift the latest progress to a `useState` so render can branch on it. Wire `setLatestProgress(progress)` in the listener.

- [x] **Task 6 — i18n** (AC: 8)
  - [x] 6.1 Add `cancel` and `continue` keys to `onboarding.gmail.discovery.*` namespace in `src/renderer/src/i18n/locales/en.json` AND `fr.json` (parity).
  - [x] 6.2 Add the same keys to `tests/setup/i18n-setup.ts` so component tests resolve real translations.

- [x] **Task 7 — Tests** (AC: all)
  - [x] 7.1 Unit (`tests/unit/plugins/gmail/GmailScanService.cap.test.ts` or extend existing): cap stops scan when sender count hit; status flips to 'completed'; final progress emitted; reason logged.
  - [x] 7.2 Unit (`tests/unit/services/integrations/GmailContactExtractor.test.ts` or extend): classifier filter drops `noreply@` and `newsletter@` senders before they enter the Map; cache reuses results; `noise_filtered` count increments.
  - [x] 7.3 Component (`tests/unit/renderer/pages/onboarding/GmailOnboarding.test.tsx` — new): Cancel button calls `gmailScan.cancel` + routes to summary; Continue button visible after `'completed'` + routes to summary; `'cancelled'` status routes to summary; counters update from progress events.
  - [x] 7.4 Integration (`tests/integration/gmail/onboarding-quick-scan.test.ts` — new): full scan-with-cap end-to-end against a mocked Gmail API returning 250 unique senders; assert exactly 100 entered the Map and the scan stopped before exhausting the API.

## Dev Notes

### Why the cap is "unique senders" not "messages"

The user's call: 100 unique senders, not 100 messages. Mailboxes have huge skew — one heavy correspondent can occupy 500 of the most recent 1000 messages. Capping by message count would yield ~5 unique people. Capping by unique senders is what makes the cap meaningful for first-run value.

### Continue auto-vs-manual

Today, `fetchFinalResults` runs auto on `'completed'` — the user gets transitioned without clicking. Adding a Continue button is additive: keep the auto-transition, but also expose the manual button. Users on slow networks who see "200 contacts found!" sometimes want a beat to register before being whisked forward. The auto-transition still saves users who walk away.

### Cancel semantics — user confirmed

Per the planning step, Cancel + Continue both route to summary. Cancel additionally calls the existing `gmail:scan:cancel` IPC (which sets `this.cancelled = true` in the service; loop checks this at boundaries and breaks). The discovered-contacts Map persists across cancellation — `fetchFinalResults` still creates suggestions for whatever's in there.

### Inline classifier scope (this story)

This story adds the existing `ContactClassifier` (deterministic prefix rules; 19 automated, 57 mailing-list patterns) inline in the scan loop. Story 5.13 will:

- Extend the Gmail metadata-headers fetch to include `List-Unsubscribe`, `Precedence`, etc.
- Add header-based deterministic rules to `ContactClassifier`.
- Add a Gemma 3 1B fallback for ambiguous cases.
- Build a labelled fixture corpus + heavy testing.

Resist the urge to do any of that here. PR2 ships the cap + UX with current classifier; PR3 ships the upgrade.

### `discovered_companies` and the inline classifier

The `discoveredContacts` Map only stores Contact entries. Companies are derived from contact email domains in `getCompanySummary` (`buildCompanySummary`). The inline classifier does NOT need to filter at the company level — dropping `noreply@stripe.com` from contacts also drops `stripe.com` from the company summary because there's no other contact for that domain.

### Files NOT to touch

- `src/services/kg/integrations/ContactClassifier.ts` — story 5.13 changes it. Keep its API stable here.
- `src/services/kg/duplication/**` — story 5.14 wires the deep scan. Out of scope.
- The integrations panel scan UI (`src/renderer/src/components/integrations/GmailScan/*`) — only the onboarding flow gets Cancel/Continue. The integrations panel already has its own cancel button per Story 5.6.
- Anything in `src/plugins/linkedin/**`, `src/plugins/apple-contacts/**` — separate integrations.

### Existing patterns to mirror

- **ScanOptions extension pattern**: see how `incremental` and `max_emails` flow today (`GmailScanService.ts:78` → `executeScan` → `processAllMessages`). Same path for `since` and `max_unique_senders`.
- **Zod schema extension**: `src/electron/validation/integrationSchemas.ts:105-108`.
- **In-progress button styling**: existing buttons in `GmailOnboarding.tsx` use inline Tailwind (no shadcn). Match that pattern for Cancel/Continue.
- **Cancel IPC**: `window.kg.gmailScan.cancel()` already exists (`preload.ts:693`).
- **noise_filtered field**: already on `DataSourceScanProgress` type (`useDataSourceScan.ts:29`); the renderer-side `GmailScanProgress` type may need it added.

### Project Structure Notes

- Modified files:
  - `src/plugins/gmail/services/GmailScanService.types.ts` — extend ScanOptions
  - `src/plugins/gmail/services/GmailScanService.ts` — honor cap in processMessageBatch
  - `src/plugins/gmail/services/GmailContactExtractor.ts` — inline classifier filter
  - `src/electron/validation/integrationSchemas.ts` — extend Zod schema
  - `src/main/preload.ts` — typed pass-through (params accept new fields)
  - `src/renderer/src/types/window.d.ts` — extend `start` params, add `noiseFiltered?`
  - `src/renderer/src/pages/onboarding/GmailOnboarding.tsx` — buttons, progress state, cancelled handling, scan params
  - `src/renderer/src/i18n/locales/en.json` + `fr.json` — `onboarding.gmail.discovery.cancel`, `.continue`
  - `tests/setup/i18n-setup.ts` — register new keys
- New test files:
  - `tests/unit/plugins/gmail/GmailScanService.cap.test.ts` (or extend existing service test)
  - `tests/unit/renderer/pages/onboarding/GmailOnboarding.test.tsx`
  - `tests/integration/gmail/onboarding-quick-scan.test.ts`

### Testing Standards Summary

- Unit tests with Vitest. Mock the Gmail API client, `ContactClassifier`, and `mainWindow.webContents.send`.
- Component tests with happy-dom. Mock `window.kg.gmailScan` IPC surface and the i18n setup at `tests/setup/i18n-setup.ts`.
- Integration test runs `executeScan` end-to-end against a mocked Gmail API returning predictable senders. Assert cap behaviour and Map contents.
- Watch out for the project memory items: `globalThis.crypto.randomUUID()`, explicit i18n keys in test setup when adding new strings.

### References

- Plan: `/Users/olivier/.claude/plans/b-5-two-stage-6-pure-lake.md`
- Epic 5 file: `_bmad-output/planning-artifacts/epics/epic-05-gmail-integration.md`
- Story 5.6 (refresh — pre-existing cancel pattern): `_bmad-output/implementation-artifacts/5-6-refresh-gmail-import.md`
- ContactClassifier: `src/services/kg/integrations/ContactClassifier.ts` (do not modify in this story)
- DataSourceScanProgress + transformer: `src/renderer/src/hooks/integrations/useDataSourceScan.ts`

## Dev Agent Record

### Agent Model Used

Claude Opus 4.7 (1M context) orchestrating `personalflow-backend`, `personalflow-frontend`, and `general-purpose` (testing) sub-agents in parallel.

### Debug Log References

- One refactor needed during implementation: backend agent had to extract `processAllMessages` into a `runBatchIteration` helper to satisfy SonarJS cognitive-complexity (the cap-check pushed the function over threshold). Pure mechanical split, no behaviour change.
- TypeScript narrowing on `this.scanProgress.status` (a class-field property) didn't widen across `await` boundaries the way the cancel-pattern does on a closure-local. Added a tiny `isScanComplete()` method that returns `this.scanProgress?.status === 'completed'` and uses it in the loop condition. Same observable semantics.
- Cap exit + finalize teardown both emit final progress; both are idempotent (status `'completed'`, counts unchanged). Tests assert ≥ rather than exact emit counts.
- The classifier filter intentionally short-circuits `noreply@*` BEFORE reaching `ContactClassifier` — `isHumanEmail`'s `MACHINE_SENDER_PREFIXES` already drops these (existing behaviour from `emailParser.ts:108-113`). Tests use `notifications@*` / `newsletter@*` to exercise the new classifier path.

### Completion Notes List

- Backend: `ScanOptions` extended with `since?: string` and `max_unique_senders?: number`; `gmailScanStartSchema` Zod validates both. `since` flows to existing `q=after:` Gmail API path. Cap fires inside `processMessageBatch` after per-batch extraction completes. `ContactClassifier` instantiated once per `GmailScanService`; per-scan cache (`Map<email, ClassificationResult>`) prevents repeat classification. `noise_filtered` counter on progress increments per UNIQUE filtered sender.
- Frontend: `GmailOnboarding.tsx` lifts latest progress to `useState`. Cancel button (`data-testid="gmail-discovery-cancel-button"`) renders during `'scanning'`; calls `gmailScan.cancel()` then routes to summary. Continue button (`data-testid="gmail-discovery-continue-button"`) renders during `'completed'`; routes to summary. `'cancelled'` listener branch routes to summary. Onboarding scan invocation now passes `{ since: <6mo ago ISO>, max_unique_senders: 100 }`. i18n keys `onboarding.gmail.discovery.cancel`/`.continue` added to en.json + fr.json + `tests/setup/i18n-setup.ts`.
- Tests: 24 new tests (5 cap, 7 classifier-filter, 8 component, 4 integration); full unit suite green (11,839 tests, 0 failures). `npm run typecheck` + `npm run lint --max-warnings=0` clean.

### File List

**Created (4 test files + 3 follow-up story specs):**

- `tests/unit/plugins/gmail/GmailScanService.cap.test.ts`
- `tests/unit/services/integrations/gmail/GmailContactExtractor.classifier.test.ts`
- `tests/unit/renderer/pages/onboarding/GmailOnboarding.test.tsx`
- `tests/integration/gmail/onboarding-quick-scan.test.ts`
- `_bmad-output/implementation-artifacts/5-12-gmail-onboarding-quick-scan-and-cancel-continue.md` (this file)
- `_bmad-output/implementation-artifacts/5-13-gmail-sender-filtering-llm.md` (queued backlog)
- `_bmad-output/implementation-artifacts/5-14-gmail-deep-scan-on-dedup.md` (queued backlog)

**Modified:**

- `src/plugins/gmail/services/GmailScanService.ts` — cap, classifier instantiation, scan-lifetime cache, `runBatchIteration`/`isScanComplete` refactor
- `src/plugins/gmail/services/GmailScanService.types.ts` — `since`, `max_unique_senders`, `noise_filtered` (init)
- `src/plugins/gmail/services/GmailContactExtractor.ts` — `ctx.classifier` + `ctx.senderClassificationCache` consumption, drop-on-noise + counter
- `src/electron/validation/integrationSchemas.ts` — Zod schema extension
- `src/main/preload.ts` — typed pass-through for new params
- `src/renderer/src/types/window.d.ts` — `start` params + `noiseFiltered?` field
- `src/renderer/src/pages/onboarding/GmailOnboarding.tsx` — latestProgress state, Cancel/Continue buttons, cancelled handler, lite-scan params
- `src/renderer/src/i18n/locales/en.json`, `fr.json` — new keys
- `tests/setup/i18n-setup.ts` — register new keys
- `_bmad-output/implementation-artifacts/sprint-status.yaml` — Epic 5 reopened, 5-12/13/14 entries

### Change Log

- 2026-05-03 — Story 5.12 implemented. 24 new tests, full unit suite green. Status moved to `review`.
