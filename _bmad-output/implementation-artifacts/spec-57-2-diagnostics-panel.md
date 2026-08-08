---
title: 'Story 57.2: Diagnostics Panel'
type: 'feature'
created: '2026-07-23'
status: 'done'
baseline_revision: '37128c79a'
final_revision: '33909d0e2'
review_loop_iteration: 0
followup_review_recommended: true
context:
  - '{project-root}/_bmad-output/implementation-artifacts/57-2-diagnostics-panel.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-57-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-57-1-extraction-source-telemetry-and-queue-loss-warnings.md'
warnings: [oversized]
---

<intent-contract>

## Intent

**Problem:** Story 57.1 records LinkedIn capture health (extraction-source share, selector-failure rate, offline-queue overflow) but the signals are trapped in `chrome.storage.local` — only the extension popup can see them. The user has no single place to notice LinkedIn DOM drift or a stuck sync before data quality silently degrades.

**Approach:** The extension periodically pushes an aggregate diagnostics snapshot to the app over the existing localhost channel; the app persists the latest snapshot and serves it to a new read-only **Diagnostics** tab in Settings, which renders capture health, queue/overflow state, a DOM-drift warning, and per-connector sync health (defensively, since only Apple Contacts populates it today).

## Boundaries & Constraints

**Always:**

- Read-only panel: no mutations to settings, KG, or sync state; no capture logic changes.
- Aggregates only. Per-capture `extraction_source` stays accepted-but-unstored (57.1's contract) — the pushed snapshot carries counts, never per-contact rows.
- Everything stays on-device. NEVER route these through the PostHog/Epic-28 path (`analytics.ts`, `analytics:*`, `TelemetryService`).
- Snapshot arrival must never break a capture: the push is best-effort and fire-and-forget on the extension side.
- Absence is a first-class state — a missing snapshot, a never-installed extension, or an unavailable connector renders an honest "not available", never `undefined`, a crash, or a blank panel.
- Conventions: renderer camelCase / wire snake_case with transformation at the boundary; all user-facing strings via `tSettings` i18n keys in BOTH shipped locales; accessibility checklist (semantic headings, icon+text status, focusable controls with accessible names).

**Block If:**

- Making the counter window `N` user-configurable would require an app→extension config channel — no such direction exists. (Resolved below under the story's own Open Question #4; do not build a config channel.)
- The IPC contract snapshot cannot be regenerated (new channel would land unguarded).

**Never:**

- No new capture logic, counter accumulation, or queue changes (Story 57.1). No extractor merge/delete (Story 57.3). No new sync-health _collection_ — only display what already exists. No PostHog consent UI (that is the existing `TelemetrySettings`, a separate concern). No new design system.

## I/O & Edge-Case Matrix

| Scenario                | Input / State                                         | Expected Output / Behavior                                                         | Error Handling                       |
| ----------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------ |
| Healthy captures        | snapshot: voyager 41, dom 7, manual 2 over window 50  | share rendered per source with the window size shown; no drift warning             | No error expected                    |
| DOM drift spike         | dom share > 50% over ≥ 10 captures in window          | prominent warning "LinkedIn may have changed — captures may degrade" (icon + text) | No error expected                    |
| Too few captures        | dom 3 of 4 captures (share 75%, window count 4)       | NO drift warning (below the 10-capture minimum); share still rendered              | No error expected                    |
| Zero captures           | snapshot present, all counts 0                        | "No captures recorded yet" empty state; no division by zero in share/rate math     | No error expected                    |
| Never pushed            | no snapshot persisted (extension never installed/ran) | honest "not available yet" state explaining captures haven't been reported         | No error expected                    |
| Overflow history        | `totalDropped: 12`, `lastOverflowAt` set              | overflow called out (not buried) with count and relative/absolute timestamp        | No error expected                    |
| Fetch failure           | IPC returns `success: false`                          | inline error state, panel still renders its frame                                  | Error surfaced, not swallowed        |
| Stale snapshot          | snapshot `receivedAt` older than the staleness bound  | data shown with a "last reported <time>" qualifier so it is not read as live       | No error expected                    |
| Apple sync health       | `macContacts:getSyncHealth` returns data              | Apple row shows last sync, token state, pending conflicts, quarantined count       | Failure → that row's "not available" |
| Connector unavailable   | connector not configured / handler missing / throws   | per-connector "sync health not available" row; other rows unaffected               | Isolated per row                     |
| Corrupt persisted blob  | stored snapshot fails schema validation               | treated as absent (not-available state); malformed data never reaches the panel    | Rejected at the read boundary        |
| Invalid pushed snapshot | extension POSTs a payload failing validation          | 400 to the extension; previously stored snapshot left intact                       | Rejected, prior state preserved      |

</intent-contract>

## Code Map

- `src/renderer/src/pages/settings/SettingsTabs.tsx` -- tab registry; `tabs` array 73-80 (`{id,label,icon}`), `TabsList` is **`grid-cols-6` at :90 → must become `grid-cols-7`**; trigger testid `page-settings-tab-${id}` (:98), content testid `page-settings-${id}-panel`; labels via `tSettings` from `'../../hooks'`.
- `src/renderer/src/components/settings/panels/PrivacySettingsPanel.tsx` -- structural precedent (FC + `'data-testid'?` prop, `tSettings`, section descriptor array → Collapsible sections, `space-y-2`).
- `src/renderer/src/components/settings/panels/SyncHealthSection.tsx` -- closest read-only health readout precedent (`<section aria-label>` + `<h3>` + `<dl>`, explicitly non-color-only); reuse its shape.
- `src/plugins/linkedin/server/linkedinApiServer.ts` -- sequential `if (method && pathname)` dispatch; `routeAuthenticatedApi` (GET precedents `/lookup` :381, `/check` :447); single auth gate `validateAuthToken` :232; rate limit :345; CORS already allows `X-PF-Token`.
- `src/plugins/linkedin/server/linkedinApiHandlers.ts` -- Zod schemas + handlers; `handleAsyncRoute` wrapper pattern.
- `src/plugins/linkedin/handlers/linkedinHandlers.ts` -- IPC handlers, real prefix is flat **`linkedin:`** (NOT `kg:linkedin:`); `linkedin:healthCheck` :354 returns `{status, extensionConnected, lastExtensionContactAt}`.
- `src/main/preload/helpers/channels.ts:25` + `src/electron/handlers/channelRegistry.ts:30` -- `linkedin:` is already an allowed **prefix**, so a new `linkedin:*` channel needs no preload edit.
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` -- linkedin block ~274-292; **must be regenerated** when the channel is added.
- `src/renderer/src/ipc/clients.ts:827-830` -- `linkedinClient` created with **transforms disabled** (`linkedinOperations.ts:36-38`) → the new channel must return camelCase directly or the hook transforms manually.
- `src/renderer/src/hooks/app/useLinkedInExtensionConnected.ts` -- polling-hook template (useState + mounted ref + interval + cleanup, errors logged not thrown).
- `src/plugins/apple-contacts/handlers/macContactHandlers.ts:328` -- `macContacts:getSyncHealth`; renderer type `SyncHealth {lastSync, tokenState:'present'|'resync-pending', pendingConflicts, quarantinedCount}` in `panels/hooks/useAppleSync.ts:58-64`. **No generic per-connector sync-health type exists** — Apple is the only populated source.
- `src/renderer/src/pages/settings/useSettingsLogic.ts:41+` -- `buildSettingsItems(tSettings)`; settings search indexes THESE items (not tab labels) — new entries needed or the tab is unsearchable.
- `src/renderer/src/i18n/locales/en.json` (`settings.tabs` @2175) + `fr.json` (@2170) -- **exactly two locales**; parity enforced by `tests/unit/architecture/locale-parity.test.ts`.
- `tests/setup/i18n-setup.ts:695-704` -- hard-coded `tabs:{…}` block for happy-dom tests; **must also gain the new keys** or tests render raw keys.
- `extensions/linkedin/utils/telemetry.js` / `background/service-worker.js` / `utils/api-client.js` -- 57.1 counter store, alarm-driven health check (currently gated on `queue.length > 0`), and the HTTP client.
- Renderer tests live in `tests/unit/components/settings/panels/`, vitest `happy-dom` project (`vitest.config.ts:249-279`); real i18next (no mock), IPC mocked at the module boundary.

## Tasks & Acceptance

**Execution:**

- [x] `extensions/linkedin/utils/telemetry.js` -- add `getDiagnosticsSnapshot()` composing `getCounters()` + `getOverflow()` + current queue depth into one wire-shaped (snake_case) object with a `schema_version` -- one payload for the push.
- [x] `extensions/linkedin/utils/api-client.js` -- add `reportDiagnostics()` POSTing the snapshot to `/api/linkedin/diagnostics` via the existing authenticated fetch; fully best-effort (swallow every failure, never throw, never block a capture) -- the extension→app push, the only direction that exists.
- [x] `extensions/linkedin/background/service-worker.js` -- call `reportDiagnostics()` on the existing periodic alarm **unconditionally** (today the alarm only acts when the queue is non-empty, so an idle extension never reports) and after a successful queue drain -- keeps the app's snapshot fresh.
- [x] `src/plugins/linkedin/server/linkedinApiHandlers.ts` -- add `diagnosticsSnapshotSchema` (Zod, strict about shape, bounded numbers) and `handleDiagnosticsReport` persisting the validated snapshot plus a server-stamped `received_at` through the settings service; invalid payload → 400 leaving any prior snapshot intact -- validated landing point.
- [x] `src/plugins/linkedin/server/linkedinApiServer.ts` -- register `POST /api/linkedin/diagnostics` inside `routeAuthenticatedApi` following the `handleAsyncRoute` precedent -- authenticated, rate-limited like its siblings.
- [x] `src/plugins/linkedin/handlers/linkedinHandlers.ts` -- add `linkedin:getCaptureDiagnostics` returning the persisted snapshot in **camelCase** (the client has transforms disabled) or `null` when absent/corrupt -- the renderer read path.
- [x] `src/renderer/src/ipc/operations/linkedinOperations.ts` -- declare the new operation on `LinkedInOperations` so the typed client exposes it -- avoids a raw `invoke` escape hatch.
- [x] `src/renderer/src/hooks/app/useCaptureDiagnostics.ts` -- create: fetch on mount + a manual `refresh()`, returning `{data, loading, error, refresh}`; models absence (`data: null`) distinctly from failure (`error`) -- three-state absence UI needs both.
- [x] `src/renderer/src/components/settings/panels/diagnostics/captureHealth.ts` -- create pure helpers: `computeSourceShare(counts)` (zero-safe), `computeSelectorFailureRate(...)` (zero-safe), and `isDomDriftSpike(counts, {minCaptures: 10, domShareThreshold: 0.5})` with both bounds as named exported constants -- unit-testable heuristic, tunable in one place.
- [x] `src/renderer/src/components/settings/panels/DiagnosticsPanel.tsx` -- create: three sections — capture health (source share + window size + selector-failure rate + drift warning), offline queue (depth + overflow callout when `totalDropped > 0`), sync health (per connector, defensive) — plus loading / empty / not-yet-reported / error states, using existing shadcn primitives and `SyncHealthSection`'s readout shape -- the panel itself.
- [x] `src/renderer/src/components/settings/panels/diagnostics/ConnectorSyncHealthList.tsx` -- create: renders a row per known connector; Apple Contacts from `macContacts:getSyncHealth`, every other connector an explicit "sync health not available"; one connector's failure never affects another's row -- AC6 defensive rendering.
- [x] `src/renderer/src/pages/settings/SettingsTabs.tsx` -- register the `diagnostics` tab (lucide `Activity`), add its `TabsContent` with `data-testid="page-settings-diagnostics-panel"`, and widen `TabsList` to `grid-cols-7` -- AC1; the grid width is easy to miss and visibly breaks the tab bar.
- [x] `src/renderer/src/pages/settings/useSettingsLogic.ts` -- add `buildSettingsItems` entries with `tabId: 'diagnostics'` (capture health, sync health) so the tab is reachable from settings search -- search indexes items, not tab labels.
- [x] `src/renderer/src/i18n/locales/en.json` + `fr.json` -- add `settings.tabs.diagnostics`, the `settings.diagnostics.*` group (section titles, source labels, rate label, queue/overflow, drift warning, empty/not-reported/error states, sync-health field labels and "not available"), and the new `settings.items.*` search strings -- **both locales**, parity is test-enforced.
- [x] `tests/setup/i18n-setup.ts` -- mirror the new keys into the inline test resources -- otherwise happy-dom tests assert against raw key strings.
- [x] `tests/unit/components/settings/panels/diagnostics/captureHealth.test.ts` -- create: share/rate math incl. zero-capture and single-source windows; drift spike true above threshold, false below, false under the capture minimum, false at exactly the boundary -- covers matrix rows 1-4.
- [x] `tests/unit/components/settings/panels/DiagnosticsPanel.test.tsx` -- create: renders share/rate from a mocked hook; drift warning shown/hidden per fixture and conveyed by icon+text not color alone; overflow callout when `totalDropped > 0`; empty, not-yet-reported, and error states; Apple sync-health row present and other connectors' "not available"; interactive controls have accessible names -- covers matrix rows 1-10 at the UI level.
- [x] `tests/unit/electron/linkedinApiServer.test.ts` (or the sibling handler test) -- extend: valid snapshot POST persists and is readable; invalid snapshot → 400 with the prior snapshot untouched; unauthenticated POST → 401 -- covers matrix rows 11-12.
- [x] `tests/unit/extension/telemetry.test.ts` -- extend: `getDiagnosticsSnapshot()` shape and zeroed-store behavior; and add a case that `reportDiagnostics()` swallows a network failure -- push must never throw.
- [x] `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` -- regenerate for the new `linkedin:getCaptureDiagnostics` channel -- keeps the contract guard honest.

**Acceptance Criteria:**

- Given a Settings page, when the user opens it, then a Diagnostics tab appears alongside the existing six, the tab bar still lays out correctly, and the tab is reachable by searching for its indexed keywords.
- Given a persisted snapshot, when the panel renders, then extraction-source share, the window size the numbers are based on, the selector-failure rate, queue depth, and any overflow history are all displayed, and the panel performs no writes.
- Given a snapshot whose DOM share exceeds the documented threshold over at least the minimum capture count, when the panel renders, then the drift warning appears with both an icon and text; below either bound it is absent.
- Given the full suite, when `npm run typecheck`, `npm run lint`, the affected vitest projects, and `locale-parity` / `ipc-contract-integrity` run, then all pass with zero warnings.

## Spec Change Log

## Review Triage Log

### 2026-07-24 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 22: (high 1, medium 9, low 12)
- defer: 2: (low 2)
- reject: 3
- addressed_findings:
  - `[high]` `[patch]` The unconditional 60s push was a write amplifier — each tick drove `setSetting` → `queryEntities` + `updateEntity` (+ its pre-update read) + an `'updated'` plugin fan-out (incl. `AppleWriteBackTap`), for a usually-identical payload. Added an extension-side snapshot fingerprint that skips the whole push when unchanged, plus a server-side equivalence check in `saveDiagnostics` that skips the KG write.
  - `[medium]` `[patch]` Idle browsers polled a non-running app every minute (three fallback-port walks × 3s). Added exponential connectivity backoff (reset on success), stored in `chrome.storage.local`.
  - `[medium]` `[patch]` `SYNC_QUEUE` awaited the diagnostics round-trip before responding — made the post-drain report fire-and-forget so a drain response is never delayed or mislabelled.
  - `[medium]` `[patch]` A non-integer/negative counter permanently 400'd every future push silently — normalizers now coerce to non-negative integers (self-healing store) and rejected pushes log on both sides.
  - `[medium]` `[patch]` Independent per-field bounds allowed nonsense (`window:50, voyager:999999`; `selector_failures > dom`) — added `.refine()`s: total captures ≤ window, selector_failures ≤ counts.dom.
  - `[medium]` `[patch]` The Refresh control re-read only the stored snapshot and ignored the connector rows — relabelled to honestly mean "re-read last reported" and wired it to refetch sync-health rows.
  - `[medium]` `[patch]` Stale snapshots rendered as live — added a staleness threshold and an explicit "reported N ago / may be out of date" qualifier (icon + text).
  - `[medium]` `[patch]` The drift copy implied recency it didn't measure and the spike denominator included `manual-edit` — copy now describes the window share, and the spike denominator is `voyager + dom` only (documented, test updated).
  - `[medium]` `[patch]` No round-trip test for the real persistence path — added a write-through-`setSetting` → read-through-handler → validates-and-projects test, plus a corrupt-blob → `data: null` case.
  - `[medium]` `[patch]` Two vocabularies for one Apple sync state — aligned the Diagnostics copy with the existing Integrations wording in both locales.
  - `[low]` `[patch]` 12 low-severity fixes: misleading `routeQueryApi` doc/name; dead `selector_failure_rate` on the wire dropped (single source of truth); missing `_one`/`_other` plurals in both locales; self-contradicting error state; selector-failure-rate label caveat; contract extracted to `diagnostics/captureDiagnosticsContract.ts` so the read path no longer imports the HTTP handler; `grid-cols` derived from `tabs.length`; heading-level skip, static `role="alert"`, OS-locale `toLocaleString`, and hook not exported from the barrel; and a deterministic rate-limiter workaround in the server test.

## Design Notes

**Architectural correction (the story's Task 1.1 is not implementable as written).** The story proposes `GET /api/linkedin/diagnostics` on the app's server returning the extension's counters. The app _is_ the HTTP server and the extension is its client; the route handler runs in the Electron main process and cannot read `chrome.storage.local`. Option B (app-side aggregation) is equally unavailable because 57.1 deliberately persists nothing per capture. The only mechanism that satisfies AC2–AC5 while preserving 57.1's accepted-but-unstored contract is a **push of aggregates**: extension POSTs a snapshot → app validates and persists the latest → renderer reads it over `linkedin:` IPC. The app's only pre-existing extension-derived signal is a liveness timestamp, which is why the panel must also treat "never reported" as a normal state.

**Window size N is displayed, not configurable (story Open Question #4, first option).** Shares are computed extension-side over `COUNTER_WINDOW`; the panel receives aggregates, so recomputing over a different N is impossible without shipping N _to_ the extension — a direction that does not exist. v1 displays the window the numbers are based on; the constant remains the single tunable point.

**Drift heuristic:** `domShare > 0.5` over at least `10` captures in the window, both exported constants. The minimum-capture bound prevents a single early DOM capture from raising a false alarm. Copy is informational, not alarming.

**Sync health is Apple-only today.** No generic per-connector readout exists; `ConnectorAnalyticsService`'s `ConnectorHealth` is analytics-derived (it reports 100% uptime for connectors with zero syncs) and is deliberately not used here. The list renders Apple from its real shape and an explicit "not available" for the rest, so 53.6/54 can populate more rows later without touching the panel.

## Verification

**Commands:**

- `npm run typecheck` -- expected: pass.
- `npm run lint` -- expected: pass, zero warnings.
- `npx vitest run tests/unit/components/settings tests/unit/architecture/locale-parity.test.ts tests/unit/architecture/ipc-contract-integrity.test.ts tests/unit/extension tests/unit/electron/linkedinApiServer.test.ts` -- expected: all green.
- `npm run test:e2e:extension` -- expected: still green (the push must not disturb capture flows).

**Manual checks (if no CLI):**

- Open Settings → Diagnostics with no snapshot persisted: the not-yet-reported state renders, nothing throws. With a seeded snapshot: shares, rate, queue, and (above threshold) the drift warning render, and the Apple row shows sync health while other connectors show "not available".

## Auto Run Result

Status: done

**Summary.** Adds a read-only **Diagnostics** tab to Settings surfacing LinkedIn capture health. Because the app is the local HTTP server and cannot read the extension's `chrome.storage.local`, the extension **pushes** an aggregate snapshot (`POST /api/linkedin/diagnostics`, authenticated + rate-limited) on its periodic alarm and after a queue drain; the app validates it against one shared contract, persists the latest (server-stamped `received_at`), and serves it over `linkedin:getCaptureDiagnostics`. The panel renders extraction-source share (over the displayed window), selector-failure rate, a DOM-drift warning, offline-queue depth + overflow history, and per-connector sync health (Apple from its real readout, others "not available"), with loading / empty / not-yet-reported / stale / error states. Aggregates only — 57.1's accepted-but-unstored per-capture contract is preserved. This run also carried two SonarCloud remediations to 57.1 code (extractor cognitive-complexity decomposition; `VALID_SOURCES` → `Set`).

**Files changed.** Extension: `telemetry.js` (`getDiagnosticsSnapshot`, fingerprint, `Set`), `api-client.js` (`reportDiagnostics` + change-detection), `service-worker.js` (unconditional-but-backed-off report, fire-and-forget drain report), `content/extractor.js` (helper decomposition). App: `diagnostics/captureDiagnosticsContract.ts` (new shared schema/key/projection), `server/linkedinApiHandlers.ts` + `server/linkedinApiServer.ts` (validated POST route, equivalence-skip), `handlers/linkedinHandlers.ts` + `index.ts` + `electron/validation/*` (`linkedin:getCaptureDiagnostics`). Renderer: `hooks/app/useCaptureDiagnostics.ts`, `components/settings/panels/DiagnosticsPanel.tsx`, `.../diagnostics/{captureHealth.ts,ConnectorSyncHealthList.tsx}`, `pages/settings/{SettingsTabs.tsx,useSettingsLogic.ts}`, `ipc/operations/linkedinOperations.ts`. i18n: `en.json` + `fr.json` + `tests/setup/i18n-setup.ts`. Docs: `docs/05-implementation/adr/0031-linkedin-capture-diagnostics-via-extension-push.md`. Tests: new `captureHealth.test.ts`, `DiagnosticsPanel.test.tsx`; extended `linkedinApiServer.test.ts`, `telemetry.test.ts`; regenerated the IPC contract snapshot.

**Review findings.** 22 patches applied (1 high, 9 medium, 12 low — see Review Triage Log), 2 deferred, 3 rejected (AC2-window and the data-path "inversion" were both pre-resolved in this spec's Design Notes, not gaps; the "twelve unrelated files" finding was already reverted). No intent gaps, no spec repairs.

**Verification.** `npm run typecheck` pass; `npm run lint` pass (zero warnings); `npx vitest run tests/unit/components/settings tests/unit/architecture tests/unit/extension tests/unit/electron/linkedinApiServer.test.ts tests/unit/plugins/linkedin tests/unit/hooks/useSettingsLogic.test.ts` → 728 passed across 67 files; `npm run test:e2e:extension` → 6/6. Two implementation-agent API-connection deaths mid-run were recovered by resume and manual completion (the ADR and the final test-fixture reconciliation to the dropped `selector_failure_rate` field were finished by hand).

**Residual risks.** The panel shows an app-persisted aggregate, not a live read — mitigated by the staleness qualifier. The extension-liveness signal now trends toward "installed and reachable" rather than "actively capturing". Two deferred items: no characterization test around the decomposed `extractProfileData`, and a preserved double top-card DOM traversal on the fallback path.
