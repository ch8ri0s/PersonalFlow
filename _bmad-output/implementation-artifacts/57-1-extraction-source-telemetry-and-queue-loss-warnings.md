# Story 57.1: Extraction-Source Telemetry + Queue-Loss Warnings

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user relying on LinkedIn capture,
I want the extension to record how each capture was extracted and warn me when the offline queue drops data,
so that silent quality decay and silent data loss become impossible — I can see when LinkedIn's DOM has drifted and when captures are being discarded.

**Epic context:** Epic 57 ("Capture Health & Diagnostics") makes LinkedIn capture health _visible_ before users see garbage. This story is the **instrumentation foundation** — it produces the two local signals the Story 57.2 diagnostics panel renders: (a) per-capture `extraction_source` + accumulated source-share / selector-failure counters, and (b) offline-queue overflow events with a dropped-item count. Story 57.3 (one DOM extractor) is independent and can land in either order.

**Audience:** Chrome extension (plain ESM JS under `extensions/linkedin/`) + a thin server-side landing point in the LinkedIn plugin. **No renderer changes in this story** — the diagnostics UI is Story 57.2.

**Privacy boundary (non-negotiable — NFR-AR1):** The accumulated counters (source share, selector-failure rate, overflow count) are **local-only aggregates**. They live in `chrome.storage.local` and/or the local desktop DB. They MUST NOT be sent to PostHog / the Epic 28 cloud telemetry path (`src/renderer/src/utils/analytics.ts` → `analytics:*` IPC → `TelemetryService`). The per-payload `extraction_source` tag travels ONLY over the existing localhost extension↔app channel (`http://localhost:<port>/api/linkedin/contact`), which is the extension's normal capture transport, never off-device.

## Acceptance Criteria

1. **AC1 — Each capture is tagged with its extraction source.** When the extension content script builds a capture payload, it tags it `extraction_source: 'voyager' | 'dom' | 'manual-edit'`:
   - `'voyager'` when the payload's core identity/role fields came from the Voyager interceptor (`window.__pf_voyager_data`, the `voyagerFresh` branch in `extractor.js`).
   - `'dom'` when Voyager data was absent/stale and the DOM-heuristic fallback branch produced the fields.
   - `'manual-edit'` when the user edited any captured field in the popup before sending (the popup's edit path overrides the extracted value).
     The tag is set at extraction time (voyager vs dom) and upgraded to `'manual-edit'` in the popup if the user edits before send.

2. **AC2 — Selector-failure signal is recorded per DOM capture.** On the DOM-fallback path, when the extractor fails to resolve a core field (name, job_title, or company) from the DOM, that miss is counted as a selector failure. The DOM path already returns empty strings for un-resolved fields — this AC only requires counting them, not changing extraction behavior.

3. **AC3 — Local counters accumulate source share + selector-failure rate.** The extension maintains a rolling local counter store (in `chrome.storage.local`) that accumulates, over a bounded window (default: last 50 captures, configurable — matching Story 57.2 AC), the count of captures per `extraction_source` and the selector-failure count/rate on the DOM path. **Stored locally, never transmitted to cloud telemetry (NFR-AR1).**

4. **AC4 — Offline-queue overflow surfaces a visible warning with a dropped count.** Today `queueContacts()` in `api-client.js` does `[...queue, ...contacts].slice(-MAX_QUEUE_SIZE)` — silently discarding the oldest items when the queue exceeds its 100-item cap (`UU-12`, `api-client.js:354`). Change this so that when appending would exceed `MAX_QUEUE_SIZE`, the number of dropped items is computed and recorded, and the popup shows a visible warning (e.g. "N queued captures were dropped — PersonalFLOW has been offline too long") instead of silently discarding (FR-AR45). The dropped-count is also persisted so Story 57.2 can render overflow events.

5. **AC5 — Overflow is observable programmatically.** The dropped-count and a "last overflow at" marker are readable via the extension's existing service-worker message surface (the same channel that today answers `GET_QUEUE_COUNT`), so both the popup (this story) and any future diagnostics reader can query it without racing `chrome.storage`.

6. **AC6 — Server-side landing point accepts the tag without widening the privacy surface.** The LinkedIn plugin's contact-import schema (`contactDataSchema` in `src/plugins/linkedin/server/linkedinApiHandlers.ts`) already has `source: z.string().optional()`. Add an OPTIONAL `extraction_source: z.enum(['voyager','dom','manual-edit']).optional()` field so the tag validates when present and is ignored when absent (older extension builds). Do NOT make it required — the extension and app version independently.

7. **AC7 — The rebuilt bundle passes `extension-bundle-sync.test.ts`.** If — and only if — this story edits `src/shared/linkedin/profileExtractor.ts` (or anything under `src/shared/linkedin/profileExtractor/`), the committed bundle `extensions/linkedin/content/_shared-extractor.bundle.js` MUST be regenerated via `npm run build:extension-bundle` and committed, so `tests/unit/architecture/extension-bundle-sync.test.ts` (SHA-256 banner check) stays green. **Note:** `extractor.js` is NOT part of that bundle — editing `extractor.js` alone does not require a bundle rebuild. See Dev Notes "Bundle vs content-script — which edits need a rebuild".

8. **AC8 — No change to capture correctness or ordering.** Tagging and counting are side-observations. The fields captured, their values, dedupe handling, queue sync order (FIFO on drain), and the deep-link fallback all behave exactly as before. This is additive instrumentation.

9. **AC9 — Counters degrade gracefully.** A corrupt/missing counter store, a `chrome.storage` write failure, or a schema mismatch never blocks a capture or throws to the user. Counter reads default to an empty/zeroed store; writes are best-effort (mirroring the existing `try {} catch {}` tolerance in `api-client.js`).

## Tasks / Subtasks

- [ ] **Task 1 — Tag extraction source at the point of extraction** (AC: 1, 2, 8)
  - [ ] 1.1 In `extensions/linkedin/content/extractor.js`, the profile-extraction function already branches on `voyagerFresh` (line ~146 = voyager, `else` = DOM fallback). Set a local `extraction_source` = `'voyager'` in the voyager branch, `'dom'` in the else branch.
  - [ ] 1.2 On the DOM branch, after extraction, compute a boolean `selectorFailure` = true when any of `data.first_name`/`data.last_name` (name) OR `data.job_title` OR `data.company` is empty. Attach both `extraction_source` and `selectorFailure` to the result written to `window.__personalflow_extraction_result` (as a sibling `meta` object — do NOT pollute the `contact_data` field set the app validates).
  - [ ] 1.3 Do NOT change any selector, poll, or field-mapping logic. This task only observes which branch ran and whether core fields resolved.

- [ ] **Task 2 — Manual-edit upgrade + counter accumulation in the popup** (AC: 1, 3, 9)
  - [ ] 2.1 In `extensions/linkedin/popup/popup.js`, when the user edits any captured field before sending, set the outgoing payload's `extraction_source` to `'manual-edit'` (overriding the extractor's `'voyager'`/`'dom'`). Identify the edit sites — the popup renders editable fields and holds `currentContactData`; hook the change/blur handlers or a dirty-flag comparison at send time.
  - [ ] 2.2 On each completed capture (send OR queue), increment the local counter store: bump the count for the final `extraction_source`, and bump the selector-failure count when `meta.selectorFailure` was true. Keep only the last N (default 50) capture outcomes so the store is bounded (ring buffer or count-with-window).
  - [ ] 2.3 Wrap all counter reads/writes in best-effort try/catch (AC9).

- [ ] **Task 3 — Counter store module + storage keys** (AC: 3, 5, 9)
  - [ ] 3.1 In `extensions/linkedin/utils/constants.js`, add storage keys: `STORAGE_KEYS.CAPTURE_COUNTERS: 'pf_capture_counters'` and `STORAGE_KEYS.QUEUE_OVERFLOW: 'pf_queue_overflow'`. Add `COUNTER_WINDOW = 50` (default rolling window; Story 57.2 makes it configurable).
  - [ ] 3.2 Create `extensions/linkedin/utils/telemetry.js` (plain ESM, EUPL-1.2 header matching `constants.js`) exposing pure, testable functions: `recordCapture({ extraction_source, selectorFailure })`, `getCounters()` → `{ window, counts: { voyager, dom, manualEdit }, selectorFailures, selectorFailureRate }`, `recordOverflow(droppedCount)`, `getOverflow()` → `{ totalDropped, lastDroppedCount, lastOverflowAt }`. These read/write `chrome.storage.local` under the new keys. Keep them import-clean (no DOM, no main-process refs) so they unit-test in Node with a mocked `chrome.storage`.

- [ ] **Task 4 — Fix the silent queue-loss (the core UU-12 bug)** (AC: 4, 5, 8)
  - [ ] 4.1 In `extensions/linkedin/utils/api-client.js`, `queueContacts()` (currently lines ~351–356): before applying `.slice(-MAX_QUEUE_SIZE)`, compute `dropped = Math.max(0, (queue.length + contacts.length) - MAX_QUEUE_SIZE)`. When `dropped > 0`, call `recordOverflow(dropped)` (Task 3) and set a transient flag the popup can read. Preserve FIFO semantics: the newest captures are kept (existing `.slice(-MAX_QUEUE_SIZE)` behavior is correct for "keep newest"); the story only makes the loss _visible_, it does not change which items survive unless the architect decides otherwise (see Open Questions).
  - [ ] 4.2 Extend the service-worker message surface in `extensions/linkedin/background/service-worker.js` (which already handles `GET_QUEUE_COUNT` at line ~34) with a `GET_QUEUE_OVERFLOW` message returning `getOverflow()`, so the popup reads overflow state through the same non-racy channel as the queue count.

- [ ] **Task 5 — Popup overflow warning UI** (AC: 4)
  - [ ] 5.1 In `extensions/linkedin/popup/popup.html` + `popup.css`, add a warning banner element (hidden by default) near the existing `queue-badge` (popup.js line ~32/71). Keep styling consistent with the existing popup design.
  - [ ] 5.2 In `popup.js`, on popup open and after each queue-producing action, query overflow state (via `GET_QUEUE_OVERFLOW`) and show the banner with the dropped count when `lastDroppedCount > 0`; provide a dismiss that clears the transient marker.
  - [ ] 5.3 User-facing warning text must be clear and non-alarming: convey that PersonalFLOW has been offline too long and N captures were dropped, with the remedy (open PersonalFLOW to sync). Extension strings are not in the app's i18next catalog — follow the extension's existing string conventions in `popup.js`.

- [ ] **Task 6 — Server-side schema tolerance** (AC: 6)
  - [ ] 6.1 In `src/plugins/linkedin/server/linkedinApiHandlers.ts`, add `extraction_source: z.enum(['voyager','dom','manual-edit']).optional()` to `contactDataSchema` (next to the existing `source` field, line ~50). No handler-logic change required in this story — the field is accepted and may be persisted as provenance later; it must not break `handleContactImport`/`handleBatchImport` when absent.
  - [ ] 6.2 Confirm `tests/integration/linkedinApi.integration.test.ts` and `tests/unit/electron/linkedinApiServer.test.ts` still pass; add a case asserting the schema accepts a payload with and without `extraction_source`.

- [ ] **Task 7 — Tests** (AC: 1–9)
  - [ ] 7.1 `tests/unit/extension/telemetry.test.ts` — unit-test `telemetry.js` with a mocked `chrome.storage.local`: records per-source counts, computes `selectorFailureRate`, honors the rolling window (51st capture evicts the 1st), `recordOverflow` accumulates `totalDropped` and stamps `lastOverflowAt`, corrupt store → zeroed defaults (AC9). (Verify whether an `extensions/**` unit-test project include exists in the Vitest config; if not, add the extension ESM path to the unit project's `include` — see Dev Notes "Testing standards".)
  - [ ] 7.2 `tests/unit/extension/api-client.queueOverflow.test.ts` — unit-test `queueContacts()` overflow accounting with a mocked `chrome.storage`: appending past `MAX_QUEUE_SIZE` records the correct dropped count, keeps the newest 100, and does not throw; below-cap appends record zero overflow.
  - [ ] 7.3 Extend `tests/e2e-extension/linkedin-capture.spec.ts` (or a sibling) to assert the outgoing payload carries `extraction_source` and that a forced overflow surfaces the popup banner. If the e2e-extension harness cannot easily drive an offline overflow, cover the banner render deterministically in a lighter DOM test and note the gap.
  - [ ] 7.4 If `profileExtractor.ts` was touched (it should NOT need to be), re-run `npm run build:extension-bundle` and confirm `extension-bundle-sync.test.ts` passes.

## Dev Notes

### Current-state analysis of files this story UPDATEs (read before editing)

- **`extensions/linkedin/content/extractor.js` (ISOLATED world, ~517 lines).** This is the extension's _real_ capture DOM parser — injected by the service worker via `chrome.scripting.executeScript({ files: ['content/extractor.js'] })` (see `service-worker.js` `handleExtraction`). It writes the result to `window.__personalflow_extraction_result`, which the service worker polls. The profile path branches: `voyagerFresh` → uses `window.__pf_voyager_data`; `else` → its own DOM heuristics (`extractTopCardData`, `extractCurrentexperience`, `extractContactInfo`, `splitName`, `parseHeadline`). **This is where `extraction_source` and `selectorFailure` are decided.** Preserve: field mapping, the `delete window.__pf_voyager_data` stale-clear, the empty-string defaults.
- **`extensions/linkedin/content/voyager-interceptor.js` (MAIN world).** Monkeypatches `XMLHttpRequest`/`fetch` to populate `window.__pf_voyager_data`. **Do not touch** — the source distinction reads from the _presence_ of its output, not from changing it.
- **`extensions/linkedin/utils/api-client.js` (~385 lines).** `queueContacts()` (lines ~351–356) is the silent-loss site (`UU-12`). `getQueue()`, `syncQueue()`, `sendContact()`, `sendBatchContacts()` are the transport. Preserve the `'skip'`/`'check'`/`'create_anyway'` duplicate-handling semantics and the deep-link fallback. Note `sendBatchContacts` already calls `queueContacts` on the offline branch — overflow accounting there is exercised by real usage.
- **`extensions/linkedin/background/service-worker.js` (~129 lines).** Handles `SYNC_QUEUE` and `GET_QUEUE_COUNT`; runs a periodic health check that drains the queue when the app comes online (lines ~111–117). Add `GET_QUEUE_OVERFLOW` alongside `GET_QUEUE_COUNT`. It injects `_shared-extractor.bundle.js` (MAIN) then `extractor.js` (ISOLATED) — this is why the bundle exists but `extractor.js` does the real work (see 57.3).
- **`extensions/linkedin/popup/popup.js` (~478 lines) / `popup.html` / `popup.css`.** Renders captured fields (editable), shows `queue-badge` (line ~32/71), calls `sendContact`/`sendBatchContacts`. The manual-edit detection and the overflow banner live here.
- **`extensions/linkedin/utils/constants.js`.** `MAX_QUEUE_SIZE = 100`, `STORAGE_KEYS`. Add the two new keys + `COUNTER_WINDOW`.
- **`src/plugins/linkedin/server/linkedinApiHandlers.ts` (~411 lines).** `contactDataSchema` (Zod) at lines ~29–51 already has `source: z.string().optional()`. `handleContactImport` (line ~94) and `handleBatchImport` (line ~190) parse against it. Additive-only change here.

### Bundle vs content-script — which edits need a rebuild (critical, prevents a wasted cycle)

There are two DOM code surfaces in the extension and they have **different sync obligations**:

- `src/shared/linkedin/profileExtractor.ts` → compiled to `extensions/linkedin/content/_shared-extractor.bundle.js` by `scripts/build-extension-bundle.mjs`. The bundle carries a `// Source SHA-256: …` banner; `extension-bundle-sync.test.ts` recomputes the source SHA and fails if the committed bundle is stale. **Any edit to `profileExtractor.ts` REQUIRES `npm run build:extension-bundle` + committing the bundle.** (This is the MEMORY.md gotcha "Regenerate extension bundle after editing shared extractor".)
- `extensions/linkedin/content/extractor.js` → shipped as-is, NOT bundled, NOT SHA-checked. Editing it needs no rebuild.

**This story's tagging work targets `extractor.js`, so no bundle rebuild should be needed.** Only rebuild if you find you must change shared selector logic in `profileExtractor.ts` (you should not for telemetry).

### Why counters are local-only and separate from Epic 28 telemetry

`src/renderer/src/utils/analytics.ts` is a thin wrapper over `analytics:*` IPC to the PostHog-backed `TelemetryService` (Epic 28) — that path CAN leave the device and is consent-gated server-side. **The capture counters must NOT ride it** (NFR-AR1). They are diagnostics about _the user's own capture health_, kept on-device. Two viable homes (decide in Open Questions):

- **(A) Extension-resident:** counters live in `chrome.storage.local`; Story 57.2's desktop panel reads them via a new read-only `GET /api/linkedin/diagnostics` endpoint on the local server (`linkedinApiServer.ts`) that returns `getCounters()`/`getOverflow()`. Keeps the extension the source of truth; app polls localhost.
- **(B) App-resident:** the extension only tags each payload with `extraction_source` (AC6) and the _app_ accumulates counters server-side from received imports (`handleContactImport`/`handleBatchImport`) into the local DB. Overflow events still originate in the extension and would need a small ping. Survives extension reinstalls; puts the aggregate in the same store as sync health (57.2).

This story implements the extension-side signals either way (tagging + overflow detection + `telemetry.js`). The _transport to the panel_ is finalized with 57.2; keep `telemetry.js` transport-agnostic so the 57.2 wiring is a thin add.

### Architecture / conventions

- **Extension code is plain ESM JS** (`import`/`export`, `.js`), NOT TypeScript, NOT part of the app's Vite build. It uses `chrome.storage.local`, `chrome.scripting`, `chrome.runtime.sendMessage`. Keep new files in that idiom (see `constants.js`, `api-client.js`).
- **snake_case on the wire, camelCase in JS.** Capture payloads use snake_case field names (`first_name`, `job_title`, `extraction_source`) because they cross to the app's snake_case backend. In-memory JS locals/counter object keys are camelCase (`selectorFailure`, `manualEdit`). This matches the existing split in `api-client.js` (`contact_data` on the wire, camelCase locals).
- **Best-effort instrumentation.** Every counter/overflow read/write is wrapped so it can never fail a capture (mirror the existing swallowing `catch` blocks in `api-client.js`).

### Testing standards

- The app's unit suite is Vitest. Extension utils are importable ESM, but confirm the unit project's `include` globs cover `extensions/**` or `tests/unit/extension/**`; if not, add the path (see MEMORY.md "Vitest named-project includes"). Mock `globalThis.chrome = { storage: { local: { get, set, remove } }, runtime: { sendMessage } }` in the test setup.
- Extension end-to-end lives under `tests/e2e-extension/` (Playwright, `linkedin-capture.spec.ts`). Reuse its fixtures/helpers; it already loads the unpacked extension.
- Do NOT route extension tests through the Electron harness — they are browser/Node-level.

### What this story does NOT do (scope fence for PR review)

- ❌ No diagnostics UI, no Settings panel, no IPC to the renderer — that is Story 57.2.
- ❌ No merging/deleting of DOM extractors — that is Story 57.3.
- ❌ No change to which queued items survive overflow (newest-wins is preserved) unless the architect elects to change the eviction policy (Open Questions).
- ❌ No PostHog / cloud telemetry emission.
- ❌ No new OAuth scope, no new Voyager coupling, no selector changes.

### Project Structure Notes

Files to CREATE:

- `extensions/linkedin/utils/telemetry.js` (EUPL-1.2 header)
- `tests/unit/extension/telemetry.test.ts`
- `tests/unit/extension/api-client.queueOverflow.test.ts`

Files to UPDATE:

- `extensions/linkedin/content/extractor.js` — tag `extraction_source`, compute `selectorFailure`, attach as `meta`.
- `extensions/linkedin/popup/popup.js` — manual-edit upgrade, counter recording, overflow banner wiring.
- `extensions/linkedin/popup/popup.html` + `popup.css` — overflow warning banner.
- `extensions/linkedin/utils/api-client.js` — `queueContacts()` overflow accounting.
- `extensions/linkedin/utils/constants.js` — new storage keys + `COUNTER_WINDOW`.
- `extensions/linkedin/background/service-worker.js` — `GET_QUEUE_OVERFLOW` message.
- `src/plugins/linkedin/server/linkedinApiHandlers.ts` — optional `extraction_source` on `contactDataSchema`.

No file should be moved, renamed, or split in this story.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-57-capture-health-diagnostics.md` § "Story 57.1: Extraction-Source Telemetry + Queue-Loss Warnings" (lines 913–925) and Epic 57 header (line 909); FR-AR43/FR-AR45; NFR-AR1.
- UX: `_bmad-output/planning-artifacts/epics/program-architecture-remediation.md` UX-DR5 (line 163).
- Architecture review (the source of this epic's findings): `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` § UU-12 (lines 69–72), § O-8 "extraction-telemetry counter" (lines 102–103). Silent-loss site cited as `api-client.js:354`; source-blindness as `extractor.js:66-112`.
- Silent-loss code: `extensions/linkedin/utils/api-client.js` → `queueContacts()`.
- Source-branch code: `extensions/linkedin/content/extractor.js` → `voyagerFresh` branch.
- Server landing point: `src/plugins/linkedin/server/linkedinApiHandlers.ts` → `contactDataSchema`, `handleContactImport`.
- Bundle-sync guard (do not break): `tests/unit/architecture/extension-bundle-sync.test.ts`; builder `scripts/build-extension-bundle.mjs`; MEMORY.md "Regenerate extension bundle after editing shared extractor".
- Cloud telemetry to AVOID for these counters: `src/renderer/src/utils/analytics.ts` (Epic 28 PostHog path).
- CLAUDE.md → "LinkedIn Chrome Extension" (note: it lists the server as `src/electron/linkedinApiServer.ts`; the real path is `src/plugins/linkedin/server/linkedinApiServer.ts` — the server moved into the plugin).

## Open Questions for Architect (resolve before/at implementation)

1. **Counter home — extension-resident (A) vs app-resident (B)?** (See Dev Notes.) The choice sets how Story 57.2 reads the data. (A) keeps the extension authoritative and adds one localhost GET endpoint; (B) puts capture-source counters next to sync health in the app DB but needs the extension to ping overflow events. Recommend (A) for a clean 57.1/57.2 seam and because the extension is the only process that knows the source; confirm.
2. **Overflow eviction policy.** UU-12 also notes queue sync always uses `'skip'`. This story keeps newest-wins and only makes loss visible. Should overflow instead trigger an eager sync attempt / raise the cap / switch to oldest-wins? Out of scope unless directed — flag for a later story.
3. **`manual-edit` granularity.** Is a single edited field enough to tag the whole capture `'manual-edit'`, or should the tag be per-field? Whole-capture is simplest and matches the O-8 three-value model (`voyager | dom | manual-edit`); confirm whole-capture is acceptable.
4. **Where (if anywhere) is `extraction_source` persisted server-side?** AC6 only makes the schema tolerant. If provenance persistence is wanted now (feeding UU-11 "extension captures gain provenance"), say so; otherwise it lands in Epic 50/52 provenance work and this story leaves it accepted-but-unstored.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
