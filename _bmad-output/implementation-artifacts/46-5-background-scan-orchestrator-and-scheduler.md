# Story 46.5: Background Scan Orchestrator + Scheduler

Status: draft

## Story

As a PersonalFLOW user,
I want the app to automatically scan my Outlook emails once a week while the app is open,
so that contact suggestions are kept fresh without me having to manually trigger a scan every time.

**Epic context:** This is the core orchestration story. `OutlookScanService` wires together `OutlookWebBrowserService` (46.1), the scroll engine + DOM extractor (46.3), `OutlookEmailClassifier` (46.4), and `OutlookSenderInteractionRepository` (46.2). It mirrors `GmailScanService` (`src/plugins/gmail/services/GmailScanService.ts`) in structure: scan loop, progress events, cancellation, error recovery, and resume. The ranking and suggestion creation step is Story 46.6 — this story ends at writing classified rows to `outlook_sender_interactions`.

**Scan flow (ordered):**
1. Check connected state (abort if not connected).
2. Load `OutlookWebScanStateRepository.getState()` — if `status = 'scanning'` and `updated_at` is recent (<5 min ago), another scan is in progress; abort.
3. `updateState({ status: 'scanning', started_at: now, folder: 'inbox', rows_extracted: 0, rows_classified: 0 })`.
4. Refresh `is_contact` flags in `OutlookSenderInteractionRepository.refreshIsContactFlags()` by querying KG entity emails.
5. Open a hidden `OutlookWebBrowserService` instance (or reuse existing) — navigate to inbox URL.
6. Run `OutlookScrollEngine.extractAll()` with `maxAgeMs = 7 days`. Emit progress events.
7. For each extracted row: `OutlookEmailClassifier.classify()`. If `should_create_suggestion = true`: `upsertInteraction(email, name, is_reply)`.
8. `updateState({ folder: 'sent' })` — navigate to sent URL.
9. Repeat steps 6–7 for sent items (all rows in sent treated as `is_reply = true`).
10. `updateState({ status: 'completed', folder: null })`.
11. `pruneOlderThan(6 months ago)`.
12. Emit `scan-complete` event with summary stats.
13. Detach the hidden browser view (do not destroy — reuse on next scan).

**Dependency:** Stories 46.1, 46.2, 46.3, 46.4 must be merged.

## Acceptance Criteria

1. **AC1 — `OutlookScanService` class.** Created at `src/plugins/outlook-web/services/OutlookScanService.ts` (plugin folder, mirroring `src/plugins/gmail/services/GmailScanService.ts` location). Constructor:
   ```typescript
   constructor(deps: {
     browserService: OutlookWebBrowserService;
     scanStateRepo: OutlookWebScanStateRepository;
     interactionRepo: OutlookSenderInteractionRepository;
     classifier: OutlookEmailClassifier;
     entityRepository: EntityRepository; // for refreshIsContactFlags
     settingsService: SettingsService;    // for connected check
   })
   ```
   All dependencies injected — no direct imports of singletons inside the class.

2. **AC2 — `startScan(options?: ScanOptions): Promise<ScanSummary>`.** Executes the full 13-step flow from the story description. `ScanOptions`:
   ```typescript
   interface ScanOptions {
     force?: boolean; // skip the "already scanning" guard (for manual trigger)
     max_rows?: number; // cap total rows extracted per folder (for tests/limits)
   }
   ```
   `ScanSummary`:
   ```typescript
   interface ScanSummary {
     rows_extracted: number;
     rows_classified: number;
     interactions_upserted: number;
     noise_filtered: number;
     duration_ms: number;
     folders_scanned: ('inbox' | 'sent')[];
   }
   ```

3. **AC3 — Progress events.** `OutlookScanService` extends `EventEmitter` and emits:
   - `'scan-progress'` — `{ folder: 'inbox' | 'sent'; rows_extracted: number; rows_classified: number }` — emitted after each scroll iteration (from `OutlookScrollEngine.onProgress` callback).
   - `'scan-complete'` — `ScanSummary` — emitted on successful completion.
   - `'scan-error'` — `{ error: string }` — emitted if the scan fails mid-way (catches and emits rather than throwing).

4. **AC4 — IPC wiring for `kg:outlook-web:scan-*`.** Add to `outlookWebHandlers.ts`:
   - `kg:outlook-web:scan-start` → calls `outlookScanService.startScan({ force: true })`. Returns `{ started: boolean }`. If a scan is already running, returns `{ started: false }`.
   - `kg:outlook-web:scan-cancel` → sets a cancellation flag checked between scroll iterations. Returns `{ cancelled: boolean }`.
   - `kg:outlook-web:scan-status` → returns current `ScanState` from `OutlookWebScanStateRepository.getState()`.
   - IPC events pushed to renderer: when `scan-progress` fires, push `outlook-web:scan-progress` event to all active renderer windows via `mainWindow.webContents.send(...)`.
   - IPC events pushed to renderer: when `scan-complete` fires, push `outlook-web:scan-complete`.

5. **AC5 — Weekly scheduler.** `OutlookScanScheduler` class in `src/plugins/outlook-web/services/OutlookScanScheduler.ts`:
   - `start(): void` — registers a recurring check using `setInterval` with a 1-hour tick. On each tick: if connected, if `last_scan_at` (from `outlook_web_scan_state.updated_at` where `status = 'completed'`) is >7 days ago, and if no scan is currently running, trigger `outlookScanService.startScan()`.
   - `stop(): void` — clears the interval.
   - The scheduler starts when the Outlook plugin is activated (Story 46.1's connection detected) and stops when disconnected.
   - The 7-day threshold is a named constant `OUTLOOK_SCAN_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000`.

6. **AC6 — Cancellation.** `cancelScan(): void` sets an internal `_cancelled` flag. The scroll loop checks this flag between iterations and between folder transitions. On cancellation:
   - `updateState({ status: 'idle', last_error: 'Cancelled by user' })`.
   - Detach the browser view.
   - Emit `scan-error` with `{ error: 'cancelled' }`.

7. **AC7 — Graceful error recovery.** If `OutlookScrollEngine.extractAll()` throws or `executeJavaScript` rejects:
   - Catch the error, log it.
   - `updateState({ status: 'error', last_error: error.message })`.
   - Emit `scan-error`.
   - Do NOT throw — the orchestrator returns a partial `ScanSummary` with whatever was collected.

8. **AC8 — Hidden browser view.** The `OutlookWebBrowserService` instance used for background scanning is attached to the main window **off-screen** (bounds set to `{ x: -9999, y: -9999, width: 1280, height: 900 }`). The user never sees the scan happening. The view is detached (not destroyed) after each scan — reused on the next scan to avoid re-authentication.

9. **AC9 — `is_contact` refresh.** Before starting the scroll loop, `OutlookSenderInteractionRepository.refreshIsContactFlags()` is called with the set of all email addresses currently stored as entity observations in the KG (query: `SELECT DISTINCT value FROM observations WHERE type = 'email'`). This prevents already-known contacts from being ranked as suggestions in Story 46.6.

10. **AC10 — Unit + integration tests.**
    - Unit: mock all dependencies. Test `startScan` happy path sets correct state transitions. Test cancellation flag stops the loop. Test error recovery emits `scan-error` without throwing.
    - Unit: `OutlookScanScheduler` — mock `setInterval`, verify scan triggered after 7-day threshold.
    - Integration: run a full scan against a mock `OutlookWebBrowserService` that returns 3 known `ExtractedRow` fixtures. Assert `outlook_sender_interactions` table has 3 correct rows after scan.

## Tasks / Subtasks

- [ ] **Task 1 — Plugin folder structure** (AC: 1)
  - [ ] 1.1 Create `src/plugins/outlook-web/` directory structure: `index.ts`, `OutlookWebConnector.ts`, `services/OutlookScanService.ts`, `services/OutlookScanScheduler.ts`
  - [ ] 1.2 `OutlookWebConnector.ts` implements `IConnectorPlugin` (Epic 34 plugin interface) — stub for now; lifecycle hooks call `OutlookScanScheduler.start/stop`

- [ ] **Task 2 — OutlookScanService** (AC: 1, 2, 3, 6, 7, 8, 9)
  - [ ] 2.1 Implement `startScan` with full 13-step flow
  - [ ] 2.2 Implement `cancelScan` with flag + state reset
  - [ ] 2.3 Implement `_runFolderScan(folder, url)` private method to reduce duplication between inbox and sent
  - [ ] 2.4 Wire `OutlookScrollEngine.onProgress` → emit `scan-progress`
  - [ ] 2.5 Implement `refreshIsContactFlags` query against KG observations

- [ ] **Task 3 — OutlookScanScheduler** (AC: 5)
  - [ ] 3.1 Implement `OutlookScanScheduler` with `start` / `stop`
  - [ ] 3.2 Export `OUTLOOK_SCAN_INTERVAL_MS` constant

- [ ] **Task 4 — IPC wiring** (AC: 4)
  - [ ] 4.1 Add `kg:outlook-web:scan-start`, `kg:outlook-web:scan-cancel`, `kg:outlook-web:scan-status` to `outlookWebHandlers.ts`
  - [ ] 4.2 Add renderer push events for `scan-progress` and `scan-complete`
  - [ ] 4.3 Add renderer IPC event listeners in `src/renderer/src/ipc/events/outlookWebEvents.ts`

- [ ] **Task 5 — Tests** (AC: 10)
  - [ ] 5.1 `tests/unit/plugins/outlook-web/outlookScanService.test.ts`
  - [ ] 5.2 `tests/unit/plugins/outlook-web/outlookScanScheduler.test.ts`
  - [ ] 5.3 `tests/integration/plugins/outlook-web/outlookScan.integration.test.ts`

## Dev Notes

**Plugin folder vs services folder:** `GmailScanService` lives inside `src/plugins/gmail/`. The same convention is followed here. `OutlookEmailClassifier` is in `src/services/kg/integrations/` because it's a pure classifier with no plugin lifecycle concerns — same split as `ContactClassifier` vs `GmailScanService`.

**Hidden WebContentsView bounds:** The off-screen bounds approach (`x: -9999`) keeps the view in the Electron window hierarchy (required for `executeJavaScript` to work) but invisible to the user. Do not use `show: false` on the view — that prevents JS execution in some Electron versions.

**Concurrent scan guard:** The "already scanning + recent `updated_at`" check (step 2) uses a 5-minute window to distinguish an active scan from a crashed one. If the app crashed mid-scan, `status = 'scanning'` but `updated_at` will be stale. The next app launch will detect the stale state and reset it before starting a new scan.

**Prune timing:** `pruneOlderThan` runs at the END of each scan (step 11), not at the start. This ensures the ranking step (Story 46.6, which runs after `scan-complete`) has access to the full 6-month window during the current scan's processing.
