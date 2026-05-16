# Story 46.3: DOM Scraper — Message List Extractor + Virtualized Scroll Engine

Status: draft

## Story

As a PersonalFLOW developer,
I want a DOM extractor that can navigate Outlook Web's inbox and sent items, handle its virtualized list, and extract sender/recipient rows from the message list without opening individual emails,
so that the scan orchestrator (Story 46.5) can collect sender data without triggering individual email loads or making API calls.

**Epic context:** This is the most technically fragile story in the epic. Outlook Web uses a Fluent UI virtualized list (React-based) that renders only ~20 rows at a time. Extracting all rows for the last 7 days requires: navigate to the filtered URL → wait for list to stabilize → read visible rows → scroll down → wait for re-render → repeat until no new rows appear or all rows are within the date filter. This story delivers `outlookWebDomSelectors.ts` (the extractor script builder) and `OutlookScrollEngine` (the scroll-wait-extract loop), analogous to `linkedinDomSelectors.ts` + the tab navigation logic in `linkedinTabBrowserService.ts`.

**Dependency:** Story 46.1 (OutlookWebBrowserService) must be merged. Story 46.2 (repositories) is not required by this story — the extractor returns raw `ExtractedRow[]` that the orchestrator (Story 46.5) persists.

**Privacy boundary:** `executeJavaScript` runs in the **isolated world** of the Outlook WebContentsView (same isolated-world restriction as Story 44.3). The script reads only the visible message list DOM — sender email, sender display name, date, and whether it's a reply thread. It reads nothing from the email body. The script string is assembled in the main process with no closures that reference main-process objects (same closure-leak guard as Stories 44.3/44.4).

## Acceptance Criteria

1. **AC1 — URL filter constants in `outlookWebUrls.ts`.** Add:
   - `buildInboxFilterUrl(daysBack: number): string` — returns the Outlook Web inbox URL filtered to the last N days. Personal: `https://outlook.live.com/mail/inbox`. Work: `https://outlook.office.com/mail/inbox`. Date filtering is applied by navigating to the inbox and then relying on the extractor to ignore rows outside the date range (Outlook Web does not support stable URL-level date filter parameters — see Dev Notes).
   - `buildSentFilterUrl(): string` — sent items URL for personal and work.

2. **AC2 — `outlookWebDomSelectors.ts` exists.** A new module at `src/electron/services/outlookWebDomSelectors.ts` exports:
   - `OUTLOOK_WEB_SELECTORS: Readonly<Record<string, readonly string[]>>` — selector arrays for each field, ordered by priority (most specific first, with fallbacks). Fields: `messageList`, `messageRow`, `senderEmail`, `senderName`, `receivedDate`, `isReply`.
   - `buildMessageListExtractionScript(options: { maxAgeMs: number }): string` — returns a self-contained JS string (no main-process closures) that when run via `executeJavaScript`:
     - Queries all visible message rows using `OUTLOOK_WEB_SELECTORS.messageRow`.
     - For each row: extracts `senderEmail`, `senderName`, `receivedDate` (as ISO string), `isReply` (boolean — checks for reply icon or "RE:" prefix).
     - Filters out rows where `receivedDate` is older than `maxAgeMs` milliseconds ago.
     - Returns `Array<{ email: string; name: string | null; date: string; is_reply: boolean }>`.
     - Returns `[]` if the list container is not found (handles loading state).
   - Selector fallback logic: tries each selector in the array, uses the first that returns a non-empty `NodeList`.

3. **AC3 — Closure-leak guard test.** `tests/unit/electron/outlookWebDomSelectors.test.ts` asserts that the string returned by `buildMessageListExtractionScript()` contains none of: `process`, `require`, `__dirname`, `__filename`, `Electron`, `ipcRenderer`, `window.__pf_bridge`. Same pattern as `tests/unit/electron/linkedinDomSelectors.test.ts`.

4. **AC4 — OutlookScrollEngine.** A class `OutlookScrollEngine` in `src/electron/services/outlookWebBrowserService.ts` (or a separate `outlookScrollEngine.ts` if the implementer judges file size warrants it):
   - Constructor: `new OutlookScrollEngine(webContents: Electron.WebContents, options: ScrollEngineOptions)`
   - `ScrollEngineOptions`: `{ maxAgeMs: number; scrollDelayMs: number; maxScrollIterations: number; stabilizeWaitMs: number }`
   - `async extractAll(): Promise<ExtractedRow[]>` — runs the scroll loop:
     1. Inject `buildMessageListExtractionScript` → collect rows → add to accumulator (deduplicate by `email + date` composite key).
     2. Scroll the message list container down by one viewport height using an injected scroll script.
     3. Wait `stabilizeWaitMs` (default 600 ms) for the virtual list to re-render.
     4. Re-inject the extraction script — if zero new rows added to accumulator, stop.
     5. Repeat up to `maxScrollIterations` (default 100) times.
     6. Return deduplicated accumulator.
   - `async scrollDown(): Promise<void>` — executes a self-contained JS snippet that calls `listContainer.scrollBy(0, listContainer.clientHeight)`. Also a closure-leak-free string (tested by the same guard test in AC3).
   - Emits progress callbacks (via constructor option `onProgress?: (rowsExtracted: number) => void`) after each scroll iteration — used by Story 46.5 to update scan state.

5. **AC5 — ExtractedRow type.** Define in `src/electron/services/outlookWebDomSelectors.ts`:
   ```typescript
   export interface ExtractedRow {
     email: string;
     name: string | null;
     date: string; // ISO string
     is_reply: boolean; // true = from sent items OR is a reply thread
     folder: 'inbox' | 'sent';
   }
   ```
   `folder` is set by the caller (`OutlookScanService`, Story 46.5) not by the extractor script (the script doesn't know which folder it's in — the orchestrator knows what URL it navigated to).

6. **AC6 — Throttled scroll rate.** `scrollDelayMs` defaults to `800` ms between scroll actions. This is a human-plausible scroll rate. The value is configurable via `ScrollEngineOptions` so tests can use 0 ms. The default is NOT overridden in production code paths.

7. **AC7 — Graceful DOM failure.** If `buildMessageListExtractionScript` returns `[]` for 3 consecutive scroll iterations (no new rows after 3 attempts), `extractAll()` returns the accumulator without throwing. This handles the case where Outlook Web renders the list differently than expected (e.g., a UI update changed selectors). The scan continues with whatever was already collected.

8. **AC8 — Unit tests for `buildMessageListExtractionScript`.** Tests use JSDOM to simulate a minimal Outlook Web message list DOM (static HTML fixture). The test:
   - Creates a fixture HTML string with 3 message rows including known sender emails, dates, and one reply indicator.
   - Runs the emitted script string via `Function('return (' + script + ')')()` (or equivalent JSDOM `window.eval`).
   - Asserts the returned array contains exactly the 3 rows with correct fields.
   - Tests that a row with `receivedDate` older than `maxAgeMs` is filtered out.

9. **AC9 — No personal/work DOM divergence risk mitigation.** The selector arrays in `OUTLOOK_WEB_SELECTORS.messageRow` include selectors tested against both `outlook.live.com` and `outlook.office.com` where known to differ. A comment in `outlookWebDomSelectors.ts` documents: "selectors last verified against Outlook Web build [date]. File a bug if the extraction returns 0 rows." This is the accepted maintenance posture for DOM scraping.

## Tasks / Subtasks

- [ ] **Task 1 — URL helpers** (AC: 1)
  - [ ] 1.1 Add `buildInboxFilterUrl` and `buildSentFilterUrl` to `src/electron/services/outlookWebUrls.ts`
  - [ ] 1.2 Unit tests for both functions

- [ ] **Task 2 — DOM selectors + extraction script** (AC: 2, 5, 9)
  - [ ] 2.1 Create `src/electron/services/outlookWebDomSelectors.ts`
  - [ ] 2.2 Research and implement `OUTLOOK_WEB_SELECTORS` for personal and work Outlook Web
  - [ ] 2.3 Implement `buildMessageListExtractionScript(options)` with deduplication, date filtering, fallback logic
  - [ ] 2.4 Export `ExtractedRow` type

- [ ] **Task 3 — Scroll engine** (AC: 4, 6, 7)
  - [ ] 3.1 Implement `OutlookScrollEngine` class
  - [ ] 3.2 Scroll script (closure-leak-free)
  - [ ] 3.3 `extractAll()` loop with dedup, stabilize wait, max-iterations guard, zero-new-rows stop
  - [ ] 3.4 `onProgress` callback wiring

- [ ] **Task 4 — Tests** (AC: 3, 8)
  - [ ] 4.1 `tests/unit/electron/outlookWebDomSelectors.test.ts` — closure-leak guard + JSDOM extraction fixture
  - [ ] 4.2 `tests/unit/electron/outlookScrollEngine.test.ts` — mock `webContents.executeJavaScript`, verify dedup logic and stop conditions

## Dev Notes

**Virtualized list challenge:** Outlook Web's message list uses a virtualized scroll container (only visible rows are in the DOM at any time). This means a single `querySelectorAll` call only returns ~20 rows. The scroll loop must be used for any inbox with more than ~20 emails in the last 7 days. The `extractAll` dedup by `email + date` is essential — rows re-appear in the DOM as the user scrolls back up.

**Date filter strategy:** Outlook Web supports `?filter=` query params in some URL forms, but these are undocumented and change between versions. The safer approach: navigate to the inbox sorted by date descending (default), extract rows, and stop the scroll loop when `receivedDate < Date.now() - maxAgeMs`. This is simpler and more reliable.

**`executeJavaScript` isolated world:** Electron's `executeJavaScript` on a sandboxed `WebContentsView` runs in the page's main world by default. For isolation, use `executeJavaScriptInIsolatedWorld(worldId, scripts)` if available in Electron 41. If not, the sandboxing + no-preload guarantees are sufficient — the extracted data is strings/primitives only, with no callbacks or references to main-process objects.

**Selector maintenance:** When Microsoft updates Outlook Web, selectors may break. The graceful failure in AC7 ensures the app doesn't crash — it just returns 0 rows for that scan. Story 46.7's scan result UI will show "0 contacts found" which signals to the user (and developer) that selectors need updating.
