# Story 57.2: Diagnostics Panel

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want one place that shows my LinkedIn-capture health and per-connector sync health,
so that I notice LinkedIn DOM drift and stuck syncs before my data quality silently degrades.

**Epic context:** Story 57.1 produced the local signals (per-capture `extraction_source`, source-share / selector-failure counters, offline-queue overflow events). This story is the **read/render half of UX-DR5** — a new Diagnostics panel in Settings that surfaces those capture signals plus whatever per-connector sync health exists (from Story 53.6 / Epic 54), rendered _defensively_ so the panel is useful even when sync health is absent. Story 57.3 (one DOM extractor) is independent.

**Audience:** Renderer (React 19 + shadcn/ui + Tailwind 4 + i18next) plus a thin read-only data path from wherever 57.1's counters live to the renderer. **No new capture logic** — this story only reads and displays.

**Depends on:** Story 57.1 (the counters + overflow signals and the decision on where they live). Sync-health is a soft dependency — render it when present (53.6/54.x shipped), show a graceful "not available" state when not.

## Acceptance Criteria

1. **AC1 — A new "Diagnostics" tab exists in Settings.** Add a `diagnostics` tab to `src/renderer/src/pages/settings/SettingsTabs.tsx` (tabs array + a `<TabsContent value="diagnostics">` rendering a new `DiagnosticsPanel`), with an appropriate lucide icon and an i18n label `tSettings('tabs.diagnostics')`. It follows the exact structure of the existing tabs (e.g. `privacy` → `PrivacySettingsPanel`).

2. **AC2 — Extraction-source share over a bounded window.** The panel shows the share of captures by `extraction_source` (`voyager` / `dom` / `manual-edit`) over the last N captures (default 50, **configurable** — surface a small control or setting to change N, matching Story 57.1's `COUNTER_WINDOW`). Display both the distribution (e.g. voyager 82% · dom 15% · manual 3%) and the window size the numbers are based on.

3. **AC3 — Selector-failure rate.** The panel shows the DOM-path selector-failure rate from 57.1's counters (failures ÷ DOM captures in the window), with a plain-language label.

4. **AC4 — Offline-queue health incl. overflow events.** The panel shows current queue depth and overflow history: total dropped count and last-overflow timestamp (from 57.1's `getOverflow()`). When there has been an overflow, it is called out (not buried).

5. **AC5 — DOM-fallback spike is visually flagged.** When the DOM-fallback share exceeds a threshold (e.g. sustained > 50% of the window, or a configurable/heuristic bound), the panel shows a prominent warning: "LinkedIn may have changed — captures may degrade." The threshold and copy are defined in this story; keep the heuristic simple and documented. Voyager-dominant is the healthy baseline; a DOM spike is the drift signal (UU-12 / O-8).

6. **AC6 — Per-connector sync health, rendered defensively.** Where sync health is available (Story 53.6's "minimal per-connector sync-health readout": last sync, token state, pending conflicts; Epic 54 Outlook adds per-folder), the panel shows it per connector. When a connector or the whole readout is absent (53.6/54 not yet shipped, or a connector never configured), render a graceful "sync health not available for this connector" state — **never** crash, throw, or show `undefined`. Treat the sync-health source as optional and shape-defensive.

7. **AC7 — i18n complete.** All user-facing strings use `useTranslation()` keys — no hardcoded text (CLAUDE.md i18n rule). New keys added to the settings namespace under a `diagnostics.*` group in every locale the project ships (mirror how existing panels add keys). (NFR-AR6.)

8. **AC8 — a11y checklist passes.** The panel and any tab/section follow the project accessibility checklist: semantic headings, `aria-current` on the active tab (inherited from the existing tab pattern), non-color-only status indication (the DOM-spike warning must not rely on color alone — include an icon + text), keyboard-focusable interactive controls with visible focus, and `aria-label` on any icon-only control. (NFR-AR6.)

9. **AC9 — Read-only + resilient.** The panel performs no mutations. Missing/empty counters render as an honest empty state ("No captures recorded yet"), a fetch failure renders an error state rather than a blank/broken panel, and a zero-capture window never divides-by-zero in the share/rate math.

10. **AC10 — Consistent with existing Settings visual language.** Reuse existing shadcn/ui primitives and the Settings panel layout conventions (section headers, cards, spacing) already used by `PrivacySettingsPanel` / `AISettingsPanel`. Do not introduce a new design system.

## Tasks / Subtasks

- [ ] **Task 1 — Data path from 57.1 counters to the renderer** (AC: 2, 3, 4, 9)
  - [ ] 1.1 Implement the read path chosen in Story 57.1's Open Question #1:
    - **If 57.1 chose extension-resident (A):** add a read-only `GET /api/linkedin/diagnostics` route to `src/plugins/linkedin/server/linkedinApiServer.ts` / `linkedinApiHandlers.ts` that returns `getCounters()` + `getOverflow()`; expose it to the renderer via the existing LinkedIn IPC surface (a `kg:linkedin:*` / diagnostics channel) rather than having the renderer hit localhost directly. Verify the actual current channel prefix in the LinkedIn handlers before adding one (MEMORY.md "new prefix = three synchronized updates").
    - **If 57.1 chose app-resident (B):** add a read handler that returns the app-side aggregated counters from the local DB.
  - [ ] 1.2 Add a renderer IPC client method + a hook (e.g. `useCaptureDiagnostics()`) that fetches counters/overflow, mirroring existing settings hooks. Transform snake_case → camelCase at the boundary (MEMORY.md "preload must transform snake→camel"; "client transform must match consumer shape").
  - [ ] 1.3 Guard the zero-capture case in the hook or a pure helper so the panel never divides by zero.

- [ ] **Task 2 — Sync-health data path (defensive)** (AC: 6, 9)
  - [ ] 2.1 Locate the per-connector sync-health readout seeded by Story 53.6 ("last sync, token state, pending conflicts"). If it exists (shipped), read it through its existing surface. If it does NOT yet exist in this codebase state, define a narrow optional TypeScript type `ConnectorSyncHealth { connector: string; lastSyncAt?: string; tokenState?: 'valid'|'expired'|'missing'; pendingConflicts?: number }` and have the panel consume an optional/possibly-empty array — so 53.6/54 can populate it later with zero panel changes.
  - [ ] 2.2 Render each connector's health with explicit "unknown/not available" fallbacks per field (three-state absence UI — see MEMORY.md "Three-state optional array for absence UI").

- [ ] **Task 3 — DiagnosticsPanel component** (AC: 2, 3, 4, 5, 9, 10)
  - [ ] 3.1 Create `src/renderer/src/components/settings/panels/DiagnosticsPanel.tsx` following the structure/props conventions of `PrivacySettingsPanel.tsx` / `AISettingsPanel.tsx` (FC, `useTranslation`, shadcn/ui sections/cards).
  - [ ] 3.2 Sections: (a) Capture health — extraction-source share (with window-size control, AC2) + selector-failure rate (AC3) + DOM-spike warning (AC5); (b) Offline queue — depth + overflow events (AC4); (c) Sync health — per-connector, defensive (AC6).
  - [ ] 3.3 Implement the DOM-spike threshold as a small pure helper (e.g. `isDomDriftSpike(counts, window)`), unit-testable, documented default threshold. Warning uses icon + text (not color-only).
  - [ ] 3.4 Empty/loading/error states (AC9): "No captures recorded yet", a spinner/skeleton while fetching, and an inline error message on failure.

- [ ] **Task 4 — Register the tab** (AC: 1, 8)
  - [ ] 4.1 In `SettingsTabs.tsx`: import `DiagnosticsPanel`, add `{ id: 'diagnostics', label: tSettings('tabs.diagnostics'), icon: <Activity or Stethoscope from lucide-react> }` to the `tabs` array, and add the matching `<TabsContent value="diagnostics" data-testid="page-settings-diagnostics-panel"><DiagnosticsPanel /></TabsContent>`.
  - [ ] 4.2 Confirm the tab participates in the existing settings search (`useSettingsSearch`) if that indexes tab labels; add the diagnostics keywords if the search is keyword-driven.

- [ ] **Task 5 — i18n keys** (AC: 7)
  - [ ] 5.1 Add `tabs.diagnostics` and a `diagnostics.*` group (section titles, source labels, selector-failure label, queue labels, overflow message, DOM-spike warning, empty/error states, sync-health field labels + "not available") to the settings translation namespace, in EVERY shipped locale (find the locale files the other panels use; do not leave English-only).
  - [ ] 5.2 No hardcoded strings anywhere in `DiagnosticsPanel.tsx` (grep the file for user-facing literals before finishing).

- [ ] **Task 6 — Tests** (AC: 1–10)
  - [ ] 6.1 `DiagnosticsPanel.test.tsx` (renderer unit, Vitest + Testing Library): renders source-share from mocked counters; computes/renders selector-failure rate; shows the DOM-spike warning above threshold and hides it below; shows overflow callout when `totalDropped > 0`; renders sync-health when present and the "not available" fallback when absent; empty state on zero captures; error state on fetch failure. Wrap in the project's provider/i18n test harness (personalflow-testing skill; MEMORY.md "react-i18next mock must export initReactI18next").
  - [ ] 6.2 Unit-test the pure helpers (`isDomDriftSpike`, share/rate math) directly for the zero-window and boundary cases.
  - [ ] 6.3 If a new IPC channel was added, extend the IPC contract test (`tests/unit/architecture/ipc-contract-integrity.test.ts`) and ensure preload/handler names pair (MEMORY.md "preload↔handler exact-name pairing drift").
  - [ ] 6.4 a11y: assert the DOM-spike warning conveys status without relying on color (icon/text present); assert interactive controls are focusable/have accessible names.

## Dev Notes

### Current-state analysis of files this story UPDATEs (read before editing)

- **`src/renderer/src/pages/settings/SettingsTabs.tsx`** — the tab registry. `tabs` array (line ~73) drives `TabsList`; a matching `<TabsContent value=…>` (lines ~106+) renders each panel. Existing tabs: general, profile, privacy, integrations, ai, aiProviders. Add `diagnostics` symmetrically. Icons come from `lucide-react`. Labels come from `tSettings('tabs.*')`.
- **`src/renderer/src/components/settings/panels/PrivacySettingsPanel.tsx`** — the closest structural precedent (a settings panel that composes sub-sections like `TelemetrySettings`, `DataStoragePanel`). Mirror its FC + `useTranslation` + sectioned layout. Note: `TelemetrySettings` here is the **Epic 28 cloud-telemetry consent UI** — the Diagnostics panel is a _different_ thing (local capture health); do not conflate them.
- **`src/plugins/linkedin/server/linkedinApiServer.ts` / `linkedinApiHandlers.ts`** — the local HTTP server + handlers. If reading counters from the extension (option A), add a read-only route here. `contactDataSchema` now carries `extraction_source` (added in 57.1).
- **57.1 artifacts** — `extensions/linkedin/utils/telemetry.js` (`getCounters()`, `getOverflow()`), `constants.js` (`COUNTER_WINDOW`, storage keys). The renderer never touches `chrome.storage` directly; it reads through the IPC/localhost path.

### Where the data comes from (settled by 57.1's Open Question #1)

- **Option A (extension-resident counters):** renderer → `kg:linkedin:*` (or the real LinkedIn channel prefix) → main → local HTTP `GET /api/linkedin/diagnostics` → extension `chrome.storage.local`. This is a poll (fetch on panel open + optional refresh button); there is no push.
- **Option B (app-resident counters):** renderer → IPC → main reads aggregated counters from the local DB. Simpler renderer path; requires 57.1 to have persisted counters app-side.
  Confirm which landed before wiring Task 1. Keep the hook's return shape identical across both so only the handler differs.

### Sync health is soft — build for absence

Story 53.6 AC (epics.md line ~701) promises only a "minimal per-connector sync-health readout" as its seed; Epic 54 (line ~752) adds Outlook per-folder sync health. Depending on execution order, that readout may not exist yet when 57.2 is implemented. **Design the sync-health section around an optional, possibly-empty array of `ConnectorSyncHealth`.** If the readout exists, adapt to its real shape (read it, don't reinvent). If not, the section renders "not available" and 53.6/54 fill it later. This is the "rendered defensively if absent" clause in the epic AC (line 937).

### DOM-drift heuristic (define it here, keep it simple)

Healthy baseline = voyager-dominant (Voyager is the clean structured path; DOM is the brittle English-only fallback — UU-12). A rising DOM share is the leading indicator that LinkedIn changed its API/DOM. Implement `isDomDriftSpike(counts, window)` with a documented default (suggested: DOM share > 50% of a window of at least ~10 captures, so a single early DOM capture doesn't false-alarm). Expose the threshold as a named constant so it is tunable. The warning must be information, not alarm — copy: "LinkedIn may have changed — captures may degrade."

### Architecture / conventions

- **Naming:** renderer/React is camelCase; backend/IPC payloads snake_case; transform at the IPC boundary (CLAUDE.md; MEMORY.md "preload must transform snake→camel"). Counter object on the wire: `{ window, counts: { voyager, dom, manual_edit }, selector_failures, selector_failure_rate }` → camelCase in the hook.
- **shadcn/ui + Tailwind 4** — reuse existing primitives; match `PrivacySettingsPanel` spacing/section patterns. No new component library.
- **React keys:** stable IDs, never array indices (CLAUDE.md).
- **No mutations:** this panel is read-only; it must not write settings, KG, or trigger a sync.

### Testing standards

- Renderer unit tests: Vitest + `@testing-library/react`, wrapped with the project's i18n/provider harness (use the `personalflow-testing` skill; MEMORY.md notes on the i18next mock, `happy-dom` `innerText`, `userEvent` under coverage).
- Mock the diagnostics hook / IPC client at the module boundary; feed representative counter fixtures (voyager-dominant, DOM-spike, zero-capture, overflow-present, sync-health-absent).
- If an IPC channel is added, keep the contract test green (`ipc-contract-integrity.test.ts`).

### What this story does NOT do

- ❌ No capture logic, no counter accumulation, no queue changes — all of that is Story 57.1.
- ❌ No merging/deleting DOM extractors — Story 57.3.
- ❌ No cloud telemetry (PostHog) rendering or consent UI — that is the existing `TelemetrySettings` (Epic 28), a separate concern.
- ❌ No new sync-health _collection_ — 57.2 only displays what 53.6/54 collect; it does not build the sync engine's health metrics.

### Project Structure Notes

Files to CREATE:

- `src/renderer/src/components/settings/panels/DiagnosticsPanel.tsx`
- (if option A) a read-only diagnostics route in `src/plugins/linkedin/server/linkedinApiHandlers.ts` + a renderer IPC client method + `useCaptureDiagnostics()` hook (place the hook beside existing settings hooks, e.g. `src/renderer/src/hooks/`).
- `src/renderer/src/components/settings/panels/DiagnosticsPanel.test.tsx`

Files to UPDATE:

- `src/renderer/src/pages/settings/SettingsTabs.tsx` — register the `diagnostics` tab + content.
- Settings i18n locale files — `tabs.diagnostics` + `diagnostics.*` group in every locale.
- (if a channel is added) preload + handler registry + IPC contract test.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-57-capture-health-diagnostics.md` § "Story 57.2: Diagnostics Panel" (lines 927–939); UX-DR5 (line 163); FR-AR43.
- Sync-health seed: `_bmad-output/planning-artifacts/epics/epic-53-shared-sync-core-apple-delta.md` § Story 53.6 (line 701) + Epic 54 sync health (line 752).
- Architecture review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` § UU-12 (lines 69–72), § O-8 (lines 102–103).
- Tab registry pattern: `src/renderer/src/pages/settings/SettingsTabs.tsx`.
- Panel structural precedent: `src/renderer/src/components/settings/panels/PrivacySettingsPanel.tsx`.
- Counter source (57.1): `extensions/linkedin/utils/telemetry.js`, `_bmad-output/implementation-artifacts/57-1-extraction-source-telemetry-and-queue-loss-warnings.md`.
- Do NOT reuse for these local counters: `src/renderer/src/utils/analytics.ts` (cloud PostHog path, Epic 28).
- CLAUDE.md → i18n rule, Accessibility checklist, Naming conventions.

## Previous Story Intelligence (Story 57.1)

- **The counters and overflow signals originate in the extension**, in `extensions/linkedin/utils/telemetry.js` (`getCounters()` / `getOverflow()`), keyed in `chrome.storage.local` under `pf_capture_counters` / `pf_queue_overflow`. The window default is `COUNTER_WINDOW = 50` in `constants.js`. This panel is the _consumer_; do not re-derive counters in the renderer.
- **The three extraction-source values are exactly `voyager | dom | manual-edit`.** `voyager` is the healthy structured path, `dom` is the brittle fallback, `manual-edit` means the user edited a captured field before send. A rising `dom` share is the drift signal this panel must surface (AC5).
- **57.1 left a resolved decision on where counters live (Open Question #1: extension-resident A vs app-resident B).** Read 57.1's Dev Agent Record / the chosen path before wiring Task 1 — it dictates whether Task 1 hits the local HTTP server or the app DB.
- **`extraction_source` is now an optional field on `contactDataSchema`** (`src/plugins/linkedin/server/linkedinApiHandlers.ts`) — accepted but (per 57.1 Open Question #4) may not be persisted. Do not assume server-side per-capture rows exist; rely on the aggregate counters.
- **Never route these counters through Epic 28 PostHog telemetry (NFR-AR1).** 57.1 deliberately kept them local; this panel keeps them on-device.
- **Extension changes in 57.1 did not require a bundle rebuild** (they targeted `extractor.js`, not `profileExtractor.ts`). Irrelevant to this renderer-only story, but relevant if you touch shared extractor code — you should not need to.

## Open Questions for Architect (resolve before/at implementation)

1. **Confirm the 57.1 counter-home decision (A vs B)** so Task 1 targets the right handler. (Recommended A per 57.1.)
2. **Does the Story 53.6 sync-health readout exist in the current codebase state?** If yes, point to its surface/type so the panel adapts rather than defining a placeholder `ConnectorSyncHealth`. If no, the placeholder + "not available" fallback ships and 53.6/54 wire it later.
3. **DOM-spike threshold + window minimum** — confirm the default (DOM > 50% over ≥10 captures) or set a preferred heuristic. Should the threshold be user-configurable or fixed?
4. **Is the window size (N) user-configurable in the UI (AC2), or is a fixed 50 with a read-only display acceptable for v1?** A control is nicer but adds a settings-persistence surface; confirm scope.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
