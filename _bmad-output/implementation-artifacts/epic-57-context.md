# Epic 57 Context: Capture Health & Diagnostics

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Make LinkedIn capture quality observable before users see garbage. Every capture is tagged with how it was extracted (Voyager API vs DOM fallback vs manual edit), local counters track source share and selector-failure rate, offline-queue overflow warns visibly instead of silently dropping data, and a Settings diagnostics panel surfaces all of it — so LinkedIn DOM drift becomes visible early. The maintainer-facing half consolidates LinkedIn DOM parsing into exactly one selector surface so drift has one place to break and one place to fix. (Issue #574; cross-refs #438.)

## Stories

- Story 57.1: Extraction-Source Telemetry + Queue-Loss Warnings
- Story 57.2: Diagnostics Panel
- Story 57.3: One LinkedIn DOM Extractor

## Requirements & Constraints

- Every LinkedIn capture payload is tagged `extraction_source: voyager | dom | manual-edit`; local counters accumulate extraction-source share and selector-failure rate, visible in a diagnostics panel.
- Telemetry is **local-only**: stored on-device, never transmitted. The privacy NFR applies — no contact or usage data leaves the machine without explicit consent; everything works fully offline in default `local` mode.
- Offline-queue overflow (the queue has a 100-item cap) must produce a visible popup warning with the count of dropped items — silent loss is a failure.
- Exactly one LinkedIn DOM-parsing module remains: callers of the Cheerio-based `LinkedInParser.ts` migrate to the shared `profileExtractor` and the file is deleted — OR both survive with dedicated fixtures/tests and documented distinct roles. Either way, an architecture test must enforce that no production code path parses LinkedIn DOM outside the surviving module(s).
- Extension changes require the rebuilt bundle to pass the extension-bundle sync test (the committed bundle artifact must match the regenerated one).
- Diagnostics panel shows: extraction-source share over the last 50 captures (window configurable), selector-failure rate, offline-queue state including overflow events, and per-connector sync health (last sync, token state, pending conflicts) where available.
- A spike in DOM-fallback share is visually flagged with a "LinkedIn may have changed — captures may degrade" style warning; status must not be conveyed by color alone.
- Standing quality gates apply: snake_case backend / camelCase frontend on any new IPC surface, all strings via i18n keys, accessibility checklist (DialogDescription, aria-labels, keyboard nav), typecheck + lint zero-warnings, coverage-on-new-code gate, and contract-integrity snapshot updated in the same PR if new IPC channels are added.

## Technical Decisions

- Telemetry lives in the Chrome extension side (capture path) as local counters; the diagnostics panel lives in the app's Settings area and reads whatever the extension/server surface exposes.
- Per-connector sync health data originates from the sync-status work in Epic 53 (story 53.6). The panel must render **defensively** when that data is absent — Epic 57 has no hard dependency on Epic 53 shipping first.
- The extraction-source tag travels with the capture payload itself, so downstream provenance can distinguish Voyager-sourced fields from DOM-fallback fields.
- Extractor consolidation (57.3) is a refactor with a decision point: prefer migrate-and-delete; keeping both requires tests + documented roles. Cross-reference issue #438 for the known selector-set divergence between the two parsers.

## UX & Interaction Patterns

- Single diagnostics panel in Settings — do not scatter health indicators across multiple surfaces.
- Queue-overflow warning appears in the extension popup at the moment of loss, with the dropped count; the diagnostics panel additionally records overflow events historically.
- Degradation warnings are phrased for users ("LinkedIn may have changed — captures may degrade"), not as raw error codes.
- All new UI meets the standing checklist: i18n keys, `DialogDescription` on dialogs, `aria-label` on icon-only buttons, keyboard navigation, non-color-only status indicators.

## Cross-Story Dependencies

- 57.2 consumes the telemetry produced by 57.1 — implement 57.1 first.
- 57.2 optionally renders per-connector sync health from Epic 53 (53.6); render defensively if that data source does not yet exist.
- 57.3 is independent of 57.1/57.2 and can proceed in parallel.
- Epic 57 has no upstream epic dependencies and can be sequenced anytime within the program.
