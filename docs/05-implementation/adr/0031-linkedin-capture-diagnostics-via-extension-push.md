# ADR-0031: LinkedIn capture diagnostics reach the app by extension push, not app poll

**Status:** Accepted
**Date:** 2026-07-24
**Story:** 57.2 (Diagnostics Panel)

## Context

Story 57.1 records LinkedIn capture-health signals — extraction-source share (`voyager` / `dom` / `manual-edit`), selector-failure rate, and offline-queue overflow — as aggregate counters in the Chrome extension's `chrome.storage.local` (`extensions/linkedin/utils/telemetry.js`). Story 57.2 must surface those signals in a read-only Diagnostics tab in the app's Settings so the user notices LinkedIn DOM drift and stuck syncs before data quality silently degrades.

Story 57.2 as written prescribed a read path: the renderer calls a `linkedin:*` IPC channel, the main process issues `GET /api/linkedin/diagnostics` against the local server, and the route returns `getCounters()` / `getOverflow()`. That path cannot exist. In this integration **the app is the HTTP server and the extension is its client** (`src/plugins/linkedin/server/linkedinApiServer.ts`; the extension's `api-client.js` only ever POSTs captures to `/api/linkedin/*`). A route handler runs in the Electron main process, which has no access to `chrome.storage.local` — only the extension's own service worker can read those counters. The only extension-derived state the app holds today is a liveness timestamp stamped when a request carries a `chrome-extension://` origin. There is no existing mechanism for the app to pull extension-held data.

## Decision

The **extension pushes** an aggregate diagnostics snapshot to the app; the app validates and persists the latest snapshot; the renderer reads that persisted snapshot over IPC.

- **Push transport:** a new authenticated, rate-limited `POST /api/linkedin/diagnostics` on the existing local server, alongside the capture routes and behind the same `X-PF-Token` gate. The extension posts on its periodic `chrome.alarms` tick and after a successful queue drain.
- **One contract, two consumers:** the snapshot's Zod schema, settings key, and camelCase projection live in a dedicated `src/plugins/linkedin/diagnostics/captureDiagnosticsContract.ts`, imported by both the HTTP write path and the `linkedin:getCaptureDiagnostics` read path — the read path never imports the HTTP body-parsing module.
- **Aggregates only:** the snapshot carries counts, never per-contact rows. This preserves 57.1's deliberate accepted-but-unstored contract for the per-capture `extraction_source` tag (ADR context: 57.1 strips it in `handleContactUpdate`).
- **Server-stamped freshness:** the app records its own `received_at`; the extension's clock is never trusted for staleness.
- **Change detection on both sides:** the extension fingerprints the last-pushed snapshot and skips the entire push (including the health/auth round-trips) when it is unchanged; the plugin's `saveDiagnostics` re-reads the current setting and skips the write when the incoming snapshot is equivalent. Either guard alone would leave a churn path; both together bound KG writes to genuine change.
- **Connectivity backoff:** after a failed health check the extension skips alarm ticks with exponential backoff (reset on success), so an idle browser with the app closed does not walk all fallback ports every minute.

## Consequences

- The panel displays an **app-persisted aggregate**, not a live read. It is therefore inherently as fresh as the last push; the panel renders a "last reported" qualifier and, past a staleness threshold, an explicit out-of-date warning so stale numbers are never read as current.
- The window size `N` (57.1's `COUNTER_WINDOW`) is **displayed, not user-configurable** in v1. Shares are computed extension-side over that window; recomputing over a different `N` would require shipping `N` *to* the extension — a direction that does not exist. Story 57.2's Open Question #4 is resolved to the fixed-window option on that basis.
- Making capture diagnostics available now normalizes an **app-side persisted snapshot** of extension-held state. Any future extension→app telemetry follows this shape (push + validate + latest-wins settings row + change-detection), rather than inventing an app→extension pull that the transport topology forbids.
- The extension-liveness signal (`recordExtensionContact`) now also fires on the diagnostics push, so "extension connected" trends toward "Chrome is open with the extension installed" rather than "the user just captured". Consumers of that signal should read it as installed-and-reachable, not actively-capturing.

## Alternatives considered

- **`GET /api/linkedin/diagnostics` on the app server returning the extension's counters** (the story's original Task 1.1): impossible — the route runs in the main process and cannot read `chrome.storage.local`. The topology is fixed: app = server, extension = client.
- **App-side aggregation from received captures** (the app derives counters from imported contacts): unavailable — 57.1 explicitly persists nothing per capture, and reversing that would undo a deliberate privacy/provenance decision and still miss overflow events, which only the extension observes.
- **Renderer hits `http://localhost:<port>` directly:** rejected — it bypasses the IPC boundary and the preload transform contract, and duplicates auth-token handling in the renderer.
