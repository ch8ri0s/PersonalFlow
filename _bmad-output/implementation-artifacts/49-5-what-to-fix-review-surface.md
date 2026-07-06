# Story 49.5: "What to Fix" Review Surface

Status: ready-for-dev

## Story

As a user,
I want a prioritized, base-wide list of open gaps,
so that I can spend a few minutes improving my most impactful records instead of hunting through contacts one at a time.

**Epic context:** This is the capstone of Epic 49 (FR-GA7). Story 49.2 built the graph-wide `gapRollup()`; 49.1 built per-contact `gapAnalysis`; 49.4 added dismiss/snooze filtering. Story 49.5 assembles them into a single review page: gaps across the whole base, grouped and prioritized by severity and contact importance, dismissed/snoozed items excluded, with inline actions that update the list live. It also guarantees data-source parity with the MCP `weekly-review` prompt (Story 32.5) so the Electron review and the MCP review never tell different stories.

**Audience:** Full stack — a new review page/route consuming existing services (49.1/49.2/49.4), plus a small backend addition to serve a prioritized base-wide gap list, plus the parity check against MCP.

**This story completes the epic's DoD:** Task 5.5 requires `npm run typecheck`, `npm run lint`, and `npm run test:unit` all green for the whole Epic 49 surface.

## Acceptance Criteria

1. **AC1 — Base-wide open-gap list, prioritized.** The "What to Fix" surface shows open gaps across the contact base, ordered by (a) gap `severity` (high→low, per 49.1's severity table) then (b) contact importance (VIP / high relationship-strength first where that signal is available). A contact with a `high` gap outranks one with only `low` gaps; among equal severity, more-important contacts rank first.

2. **AC2 — Dismissed/snoozed gaps excluded.** The list draws from the SAME filtered `gapAnalysis` output as 49.4 — dismissed gaps and unexpired snoozes never appear. There is exactly one filtering implementation (in `GapAnalysisService`); the review surface does not re-filter.

3. **AC3 — Summary header from the rollup.** The surface shows the `gapRollup()` counts (per `gap_type`) as a summary/overview at the top (e.g. "42 missing email · 18 stale · 7 orphan"), reconciled with `crm-summary` per Story 49.2. Clicking a count MAY filter the list to that gap type (nice-to-have; see Open Questions).

4. **AC4 — Inline action updates the list live (aria-live).** Acting on a gap inline (fill it, or dismiss/snooze it via the 49.4 controls) removes the resolved/dismissed gap from the list without a full reload, and the change is announced via `aria-live="polite"`. Reuse the 49.3/49.4 action + disposition plumbing — do NOT duplicate action handlers.

5. **AC5 — MCP `weekly-review` parity (Design Principle 3).** The MCP `weekly-review` prompt (Story 32.5, `src/mcp/plugins/maintenance/prompts/weeklyReview.ts`) currently free-text-instructs the model to "surface contacts missing key info (no email, no company, no tags)." It MUST be updated to draw from the SAME gap data source — i.e. reference/read the shared gap primitives (from `gapQueries.ts` / `gapRollup`) rather than an independent ad-hoc definition. Parity means: the set of "missing info" contacts the Electron surface shows equals what a `weekly-review`-driven MCP session would surface, because both sit on the shared gap definitions established in 49.2.

6. **AC6 — Importance signal is feature-detected.** Contact importance uses Epic 11 relationship-strength where available; when it is not (Epic 11 not yet implemented — confirmed absent today), fall back to a deterministic proxy already in the codebase (e.g. the `SuggestionScoringService` frequency/recency composite, or interaction count / VIP tag) rather than blocking. The fallback MUST be documented and must not throw when Epic 11 is absent.

7. **AC7 — Performance.** Building the review list stays within the rollup envelope: use `gapRollup()` for the summary (<500ms over 1,000 contacts, per 49.2) and a bounded/paginated per-contact gap fetch for the list body (do NOT call `gapAnalysis` for every contact eagerly on load — page or lazily materialize; see Dev Notes).

8. **AC8 — Empty / all-clear state.** When there are no open gaps base-wide, the surface shows a positive all-clear state ("Nothing to fix — your contacts are in great shape"), consistent with 49.3's positive empty state (Design Principle 5).

9. **AC9 — i18n + a11y (NFR-GA2).** All strings are translation keys (en.json + fr.json). Severity conveyed by icon/text not color alone. Keyboard-navigable list, `aria-live` on updates, accessible names on action controls. Stable React keys (`entityId + gapType`), never indices.

10. **AC10 — Additive, no breaking changes, DoD green.** New page + route + nav entry; a backend method to serve the prioritized list if the rollup + per-contact calls are insufficient; MCP prompt update. No migration, no new dependency, no change to 49.1–49.4 public contracts. `npm run typecheck && npm run lint && npm run test:unit` all pass (epic Task 5.5).

## Tasks / Subtasks

- [ ] **Task 1 — Backend: prioritized base-wide gap list** (AC: 1, 2, 6, 7)
  - [ ] 1.1 Add a `gapReview(options?: { limit?; offset?; gap_type?; })` method (on `GapAnalysisService`/`InsightsService`, delegated on the facade) that returns `{ rollup: GapRollup; items: Array<{ entity_id; contact_name; gaps: GapSignal[]; importance: number }> }`, ordered by max-gap-severity then importance. It reuses the SAME filtered `gapAnalysis` (dismiss/snooze applied) and `gapRollup`.
  - [ ] 1.2 Importance (AC6): feature-detect Epic 11 strength; else fall back to a deterministic proxy (document choice). Never throw when Epic 11 absent.
  - [ ] 1.3 Perf (AC7): drive `items` from the gap-population SQL (contacts that HAVE ≥1 open gap, from 49.2's `gapQueries`), paginated — then compute per-contact `GapSignal[]` only for the page. Do NOT scan all contacts.

- [ ] **Task 2 — IPC + preload + renderer types** (AC: 1, 2, 3)
  - [ ] 2.1 `kg:intelligence:gap-review` handler in `intelligenceHandlers.ts` (schema `{ limit?, offset?, gap_type? }`), preload entry, both renderer type surfaces — same discipline as 49.3/49.4.
  - [ ] 2.2 Return the rollup + items; transform snake→camel at the boundary.

- [ ] **Task 3 — Review page + route + nav** (AC: 1, 3, 4, 8, 9)
  - [ ] 3.1 Create `src/renderer/src/pages/WhatToFix.tsx` (model on `Duplicates.tsx` / `Suggestions.tsx` — existing base-wide review pages). Summary header (rollup counts), prioritized list, positive all-clear state.
  - [ ] 3.2 Add the route in `src/renderer/src/layout/AppRoutes.tsx` and a nav entry (match how `Duplicates`/`Suggestions` are registered in the sidebar/command palette).
  - [ ] 3.3 Reuse the gap item rendering + action/dismiss/snooze controls from 49.3/49.4 (extract a shared `GapItem` presentational component if the panel and review surface duplicate markup — MEMORY "Split a god class: extract-delegate"; keep it DRY across `ProfileGapsPanel` and `WhatToFix`).
  - [ ] 3.4 `useWhatToFix()` hook: fetch `gap-review`, expose `{ rollup, items, isLoading, error, refetch }`, refetch on `kg:change` and after inline actions (live update, AC4).
  - [ ] 3.5 i18n keys (en.json + fr.json), a11y (aria-live, severity non-color, keyboard, stable keys).

- [ ] **Task 4 — MCP weekly-review parity** (AC: 5)
  - [ ] 4.1 Update `src/mcp/plugins/maintenance/prompts/weeklyReview.ts` so its "missing info / orphans" guidance references the shared gap definitions (the `gapQueries` primitives from 49.2 that `crm-summary` now also uses). If a `gap-analysis` MCP tool exists by then (Story 32.8), point the prompt at it; otherwise ensure the prompt's `crm-summary`-driven numbers already reflect the shared definitions (they do, post-49.2).
  - [ ] 4.2 Add/confirm a parity test asserting the Electron review surface and the MCP data source resolve the same "missing info" contact set for a shared fixture.

- [ ] **Task 5 — Tests + DoD gate** (AC: all, 10)
  - [ ] 5.1 `tests/unit/services/kg/intelligence/gapReview.test.ts` — prioritization: high-severity-gap contact ranks above low-only; among equal severity, higher importance first (AC1). Dismissed/snoozed excluded (AC2). Pagination bounded (AC7). Empty base → all-clear payload (AC8).
  - [ ] 5.2 Importance feature-detection: Epic 11 stub present → used; absent → fallback proxy, no throw (AC6).
  - [ ] 5.3 `tests/unit/renderer/pages/WhatToFix.test.tsx` — summary header, prioritized order, inline action removes item + aria-live, all-clear state, i18n keys, keyboard/a11y (AC3/4/8/9).
  - [ ] 5.4 MCP parity test (AC5).
  - [ ] 5.5 **DoD gate:** run `npm run typecheck`, `npm run lint`, `npm run test:unit` — all green (epic Task 5.5). Fix any Epic-49-surface failures before marking done.

## Dev Notes

### Previous Story Intelligence (Stories 49.1–49.4)

- **Filtered `gapAnalysis` is the ONE source (49.4):** dismiss/snooze filtering lives inside `GapAnalysisService.gapAnalysis`. The review surface consumes filtered output — it MUST NOT re-implement filtering (that would drift from the profile panel). AC2 depends on this.
- **`gapRollup()` (49.2)** gives the summary header counts, already reconciled with `crm-summary`. Reuse it; don't re-count in the renderer.
- **Severity table (49.1):** high = `missing_email`/`orphan`; medium = `missing_company_relation`/`stale_interaction`/`incomplete_role`; low = `missing_phone`/`missing_linkedin`. Primary sort key.
- **Shared gap SQL (49.2)** lives in `src/services/kg/intelligence/gapQueries.ts` and now backs `crm-summary` too — this is what makes MCP parity (AC5) structurally true rather than aspirational. The population query "contacts with ≥1 open gap" for pagination (Task 1.3) should be built from these primitives.
- **Actions + dispositions (49.3/49.4):** the `Record<GapType, actionLabel>` map, `LinkCompanyDialog`/`ContactModal`/add-note affordances, and the `gap-dismiss` channel already exist. Reuse them; extract a shared `GapItem` component so `ProfileGapsPanel` and `WhatToFix` don't diverge.
- **IPC round-trip discipline** (49.3): exact channel-name pairing, camelCase in / transformed camelCase out, both renderer type surfaces, `window.kg.intelligence.*` not raw invoke.
- **Determinism/perf:** everything stays no-LLM. The review list must page (Task 1.3) — do not eagerly `gapAnalysis` every contact (that would be N×300ms).

### Epic 11 is still not implemented — importance fallback (AC6)

No relationship-strength / "Neglected" service exists in `src/services` today (grep-confirmed across 49.1–49.4). The pragmatic importance proxy: reuse `SuggestionScoringService`'s deterministic frequency+recency composite (already imported for `stale_interaction`), or interaction/relation count, or a "VIP" tag if present. Feature-detect Epic 11 (runtime capability check, as 49.2 does for Epic 48) and prefer its strength score when it lands. Document the fallback in a code comment and pin it with test 5.2. Do NOT block the epic on Epic 11.

### MCP parity is a definition, not a UI (AC5)

`weekly-review` is a PROMPT — it returns text instructing the model to call `crm-summary` and `find-duplicates`. "Parity" here means the prompt's data flows through the SAME gap definitions the Electron surface uses. After 49.2, `crm-summary`'s orphan/missing-info come from the shared `gapQueries`. The 49.5 change is: make the prompt's "missing info" language reflect the gap taxonomy (no email / no company / stale / orphan) and, if Story 32.8's `gap-analysis` MCP tool exists, reference it. The parity TEST asserts the shared fixture yields the same contact set both ways — it does NOT require rendering the MCP output.

### Where the page lives

`src/renderer/src/pages/` already has base-wide review pages: `Duplicates.tsx`, `Suggestions.tsx`, `MergeHistory.tsx`, `Bookmarks.tsx`. Model `WhatToFix.tsx` on `Duplicates.tsx` (summary + prioritized list + actions). Register the route in `src/renderer/src/layout/AppRoutes.tsx` and add nav parity (sidebar + command palette) the way `Duplicates`/`Suggestions` are registered — check both classic sidebar and graph-mode nav (MEMORY "graph mode after onboarding breaks classic-sidebar nav" — verify the nav entry appears in both modes).

### Naming / conventions

- Backend payload snake_case (`gap_type`, `entity_id`), transformed to camelCase at the boundary. `gapReview` return type camelCase in the renderer.
- License EUPL-1.2 on backend; renderer files carry the SPDX header too.
- Stable keys `entityId + gapType`.

### What this story does NOT do

- ❌ No new gap types, no change to 49.1–49.4 public contracts.
- ❌ No re-implementation of filtering (49.4 owns it) or counting (49.2 owns it).
- ❌ No MCP tool creation — Story 32.8 (Epic 32) owns the `gap-analysis` MCP tool; this story only aligns the `weekly-review` prompt's data source.
- ❌ No migration, no new dependency.

### Project Structure Notes

Files to CREATE:

- `src/renderer/src/pages/WhatToFix.tsx`
- `src/renderer/src/components/ContactIntelligence/GapItem.tsx` (shared presentational, extracted from 49.3's panel if duplication warrants)
- `src/renderer/src/components/ContactIntelligence/hooks/useWhatToFix.ts`
- `tests/unit/services/kg/intelligence/gapReview.test.ts`
- `tests/unit/renderer/pages/WhatToFix.test.tsx`

Files to UPDATE:

- `src/services/kg/intelligence/GapAnalysisService.ts` (+ `InsightsService.ts`, `IntelligenceServiceFacade.ts`) — `gapReview`.
- `src/electron/validation/intelligenceSchemas.ts` + `intelligenceHandlers.ts` — `kg:intelligence:gap-review`.
- `src/main/preload/intelligence.ts` + `intelligenceOperations.ts` + `window.d.ts` — `gapReview` on both surfaces.
- `src/renderer/src/layout/AppRoutes.tsx` + nav registration — route + sidebar/command-palette entry.
- `src/renderer/src/components/ContactIntelligence/ProfileGapsPanel.tsx` — refactor shared `GapItem` if extracted.
- `src/mcp/plugins/maintenance/prompts/weeklyReview.ts` — parity language / data source.
- `src/renderer/src/i18n/locales/en.json` + `fr.json` — `whatToFix.*` keys.

### References

- Epic file: `epic-49-profile-gap-analysis.md` § "Story 49.5" + FR-GA7 + Design Principle 3/5 + related Epic 32 (weekly-review, gap-analysis tool).
- Previous stories: `49-1-*.md` (severity table), `49-2-*.md` (`gapRollup`, shared `gapQueries`, crm-summary reconciliation), `49-3-*.md` (panel, IPC round-trip, actions), `49-4-*.md` (dismiss/snooze filter — the single filter site).
- MCP weekly-review: `src/mcp/plugins/maintenance/prompts/weeklyReview.ts`; crm-summary: `src/mcp/plugins/maintenance/tools/crmSummary.ts`.
- Review-page models: `src/renderer/src/pages/Duplicates.tsx`, `Suggestions.tsx`; routing: `src/renderer/src/layout/AppRoutes.tsx`.
- Importance fallback: `src/services/kg/integrations/SuggestionScoringService.ts`.
- MEMORY → "graph mode after onboarding breaks classic-sidebar nav (pin classic in fixture)", "kg-change-broadcast-required", "Renderer caches are fast-path, not fetch gates", "React controlled input locator", "Split a god class: extract-delegate + re-export surface", "preload↔handler exact-name pairing drift".
- `CLAUDE.md` → "Development Workflow" (typecheck/lint/test:unit gate), "i18n", "Accessibility Checklist", "React Keys".

## Open Questions for Architect (resolve before merging the story PR)

1. **Importance definition.** With Epic 11 absent, which deterministic proxy is canonical for "contact importance" — `SuggestionScoringService` composite, raw interaction count, VIP tag, or a blend? This drives AC1 ordering and should match whatever Epic 11 will later formalize.
2. **Click-to-filter summary counts (AC3).** Should clicking a rollup count filter the list to that `gap_type` (nice-to-have), or is the summary read-only in v1?
3. **Story 32.8 sequencing.** Is the `gap-analysis` MCP tool (Story 32.8) expected to land before or after 49.5? If after, the `weekly-review` parity is satisfied via the shared `gapQueries`/`crm-summary` alone (49.2); if before, the prompt should reference the tool directly. Confirm ordering.
4. **Nav placement.** Where does "What to Fix" belong in the sidebar/command palette (near Duplicates? under a "Maintenance"/"Review" grouping)? Confirm both classic and graph-mode nav get the entry.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
