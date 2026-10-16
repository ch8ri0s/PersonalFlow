# Epic 49 Context: Profile Gap Analysis — What the Graph Does Not Know

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

PersonalFLOW today shows what the graph knows; this epic makes it name what it does not know. A deterministic, on-device gap analysis (no LLM) returns structured missing-data signals per contact (missing email, phone, LinkedIn, company link, role; stale interaction; orphan) plus a graph-wide rollup, rendered as an actionable "Profile Gaps" panel on the contact profile, dismissible or snoozable, and aggregated into a prioritized base-wide "What to Fix" surface. The value is honest gap disclosure: telling the user what to go find, never inventing a value. Story 49.1 is shipped and its rules are binding on the rest.

## Stories

- Story 49.1: GapAnalysisService — Deterministic Per-Contact Gap Signals (done)
- Story 49.2: Graph-Wide Gap Rollup (done)
- Story 49.3: "Profile Gaps" Panel in the Contact Profile
- Story 49.4: Dismiss / Snooze Gaps
- Story 49.5: "What to Fix" Review Surface

## Requirements & Constraints

- **Taxonomy (closed):** `missing_email`, `missing_phone`, `missing_company_relation`, `missing_linkedin`, `stale_interaction`, `orphan`, `incomplete_role`. Severity: high = `orphan`, `missing_email`; medium = `missing_company_relation`, `incomplete_role`, `stale_interaction`; low = `missing_phone`, `missing_linkedin`. Lists are sorted by severity then that order, for every consumer.
- **Binding 49.1 semantics — do not re-decide:**
  - Presence predicates live only in `src/services/kg/intelligence/gapPresence.ts` (blank strings / empty-entry arrays are absence; finite numbers and nested objects count). Mirror them, never re-define them.
  - Only a current `works_at` (no `end_date`, `is_current !== false`) counts as a company link. `missing_company_relation` and `incomplete_role` are mutually exclusive.
  - Orphan = zero current relations in either direction.
  - Recency = latest of `entities.last_interaction_at`, newest valid `contact_interactions` row (read directly; the entity cache is stale), and `created_at` of owned Notes (via `has_note`, dated by the Note entity). Stale when > `RECENCY_HALF_LIFE_DAYS` (90) whole days; future timestamps fresh up to one window ahead, beyond that ignored as corrupt; zone-less timestamps are UTC.
  - The threshold is the shared `RECENCY_HALF_LIFE_DAYS` constant; no user setting. `staleness_days` is a test/tooling option only — IPC, rollup and MCP must never pass it.
  - This is not the reconnect/engagement definition; UI copy must not equate them ("not contacted in N days", never "not verified").
  - Unknown, soft-deleted or non-Contact ids, invalid options, or failed lookups return a failed `ServiceResult`. `success: true, data: []` only means a real contact with nothing missing.
  - Payload `GapSignal`: `entity_id`, `gap_type`, `severity`, `description`, `recommended_action`, `confidence` (1.0), `days_since` (stale with known interaction only, else `null`). `description` / `recommended_action` are English MCP fallbacks; the renderer localizes from `gap_type` + `days_since`.
- **Rollup:** per gap type `{ total, open }` (open = minus active dispositions). A constant number of bulk queries, never per-contact calls; as shipped in 49.2, `computeGapRollup` runs the shared `evaluateGaps` in JS over those rows, so presence and recency have one definition. A real-SQLite parity test must prove `total` equals the number of contacts whose per-contact analysis includes that type. `orphan` must equal `crm-summary` `orphan_contacts`; `contacts_missing_info` is a different predicate and is not reproduced. Empty base → all zeros; a failed query → failed result, never zeros.
- **Dispositions:** dismiss and snooze (1–365 days) are immutable `gap_disposition` observations keyed by entity + `gap_type`; latest wins; undo appends a reversing observation. A dismissal holds only while the gap is continuously present, judged by per-type evidence (option D): for `stale_interaction`, an interaction at or after dismissal minus 90 days; relation-backed gaps, a matching relation write (ended/soft-deleted included, merge copies excluded) after dismissal; `orphan`, any relation write either direction. Never use `entities.updated_at`. Property set-then-cleared is an accepted undetectable miss. Dismissing `orphan` hides its grouped field gaps. Filled data always resolves a gap regardless of disposition. Survivors inherit still-applicable dispositions on merge. `gap_disposition` is excluded from `has_observations` filters and observation counts. Panel, MCP and rollup `open` apply one suppression rule (an `include_dismissed` option returns the raw list).
- **Performance:** per-contact < 300 ms on a 10k-entity graph with a 2,000-relation hub; rollup < 500 ms at 1k contacts, < 2 s at 10k.
- **"What to Fix":** order by severity → open-gap count on the contact → most recent `last_interaction_at` → entity id (relationship strength slots after severity only once it exists, detected at runtime); excludes dismissed/snoozed; `missing_linkedin` only for contacts with a role or typed company; 50 contacts per page.
- **Definition of done:** typecheck, lint, affected unit + integration tests, diff coverage and related-integration CI gates.

## Technical Decisions

- **Placement:** `GapAnalysisService` (method `analyze`) behind `InsightsService.gapAnalysis` and `IntelligenceServiceFacade`; additions are additive, no breaking changes to existing callers. Rollup SQL goes in a repository (new repository classes need a test per the repo-coverage gate).
- **Single source of truth:** one service feeds the Electron UI and the MCP `gap-analysis` tool (Story 32.8). The MCP tool must not depend on AI-provider availability. MCP consumes services, not repositories.
- **Suppression injection:** suppression is applied inside `GapAnalysisService` through an injected, narrowed `GapDispositionReader`; `ObservationRepository` currently only creates, so a read method is needed.
- **IPC:** factory-registered handler in `src/electron/handlers/migrated/`, Zod-validated with snake_case fields, channel added to allowlist, preload and contract snapshot together. Channel `kg:intelligence:gapAnalysis` (camelCase siblings) with a strict `{ entity_id }` schema. Key conversion happens only in the typed intelligence renderer client (the preload passes payloads through untouched). Services never transform case.
- **Errors:** domain services throw typed errors; handlers convert to `ServiceResult`; renderer clients never throw.
- **Graph changes:** mutations emit through the injected `GraphChangePort` (after commit). Relation handlers do not broadcast `kg:change`, and note creation broadcasts the note id, so the panel must refetch explicitly after its own actions as well as on `kg:change` for the contact.
- **Known pending items:** `crm-summary` queries `e.entity_type` (column is `type`) in three metrics and swallows errors as 0 — must be fixed before the orphan parity (49.2 Task 0). Epic 48 relation tiers do not exist on dev yet, so relation-provenance counts in the rollup are a runtime-detected no-op for now.

## UX & Interaction Patterns

- Panel strings via `t('gaps.<gapType>.description', { daysSince })` and `t('gaps.<gapType>.action')` (en + fr); backend English text is never rendered.
- One primary action per gap, opening an existing control: email/phone/LinkedIn → `ContactModal` in edit mode with a new `focusField` prop; company link, orphan, and the company half of `incomplete_role` → a single page-level `LinkCompanyDialog`; job title → inline field on the Information tab; stale → Notes tab with its add-note dialog open. No new edit form or combined title+company editor.
- Orphan groups the contact's field gaps under it. States: loading, error with retry, positive "Profile is complete" empty state (never shown while loading or on error).
- a11y: `aria-live` announces only gaps that appeared or disappeared; keyboard navigable; severity conveyed by text or icon, not colour alone; `aria-label` on icon-only buttons; `DialogDescription` on dialogs; stable React keys.
- `ContactDetailTabs` is already past the prop limit — pass panel actions as one grouped prop. Watch component-size gates.
- "What to Fix" must not create a second competing "needs attention" queue: embed in or link to the remaining freshness surfaces (Dashboard staleness tile, `/recheck-queue`). The SMART LISTS rail is fixed at three items, so no new rail slot; a tab on the Re-check Queue page plus a Dashboard deep-link is the recommended placement. Inline actions recompute that contact's gaps, announce changes via `aria-live`, and keep the item with an error on failure.

## Cross-Story Dependencies

- 49.2, 49.3 build on 49.1. 49.4 depends on 49.1 and 49.3, and owns the rollup's `open` count (suppression applied in `computeGapRollup` over bulk-read dispositions and relation evidence) plus its parity with the panel/MCP rule. 49.5 depends on 49.2 and 49.4; base-wide ordering needs per-contact `(entity_id, gap_type)` rows from 49.2's predicates with dispositions subtracted in bulk, then per-contact analysis only for the visible page.
- Epic 32 Story 32.8 (MCP `gap-analysis`, `weekly-review` parity) must be amended before its story is written: it currently registers the tool in the AI-gated plugin and reuses `contacts_missing_info`.
- Epic 48 (relation provenance) and Epic 11 Story 11.2 (relationship strength) are optional, runtime-detected; neither exists on dev.
- Epic 55 freshness surfaces constrain 49.5 placement. Epic 85 (Gmail retirement) removes a writer of `last_interaction_at`; re-check the `stale_interaction` rate on a real base afterwards. Epic 40 audit log is not required — observations are the provenance record.
