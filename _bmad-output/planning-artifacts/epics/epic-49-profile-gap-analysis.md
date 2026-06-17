---
epicNumber: 49
title: 'Profile Gap Analysis — What the Graph Does Not Know'
status: 'draft'
dependencies:
  - 1 # Core Contact & Company Management — entities/relations the analysis reads
  - 2 # Local AI Infrastructure — IntelligenceServiceFacade / InsightsService host
relatedEpics:
  - 11 # Relationship Intelligence — "Neglected" indicator / strength overlaps stale_interaction
  - 32 # MCP Server — Story 32.8 gap-analysis tool delegates to this service; crm-summary primitives reused
  - 40 # Universal Audit Log — dismiss/snooze recorded as provenance
sourceFile: 'authored 2026-06-14 from gbrain company-brain analysis (honest gap-disclosure: surface what is missing, not only what is found)'
authoredAt: '2026-06-14'
---

## Epic 49: Profile Gap Analysis — What the Graph Does Not Know

Today PersonalFLOW surfaces what it _knows_. This epic adds a first-class capability to surface what it _doesn't_ — the gbrain "honest uncertainty over hallucination" lesson. `InsightsService` gains a deterministic `gapAnalysis` that returns structured missing-data signals per contact (no email, no company relation, no LinkedIn, stale last-interaction, orphan, incomplete role) and a graph-wide rollup. These are rendered in the Electron contact profile as actionable items — telling the user _what to go find_, not just what already exists.

Analysis is **deterministic-first** (plain Knowledge Graph queries, no LLM), which keeps it fast, private, and — importantly — runnable from the headless MCP server so Story 32.8 can delegate to the same single source of truth.

**FRs covered:** FR-GA1 through FR-GA7 (defined inline below)
**NFRs covered:** NFR-GA1 (`gapAnalysis(entityId)` returns under 300ms — local KG queries, no ML), NFR-GA2 (i18n via `useTranslation()` + a11y: aria-live, keyboard-navigable, non-color-only severity), NFR-GA3 (additive — new methods on `InsightsService`/`IntelligenceServiceFacade`, no breaking changes), NFR-GA4 (snake_case backend / camelCase frontend on the gap payload), NFR-GA5 (privacy — computed entirely on-device, no data leaves the machine)
**Hard dependencies:** Epic 1 (graph substrate), Epic 2 (Intelligence/Insights host)
**Related epics:** Epic 11 (relationship strength / Neglected), Epic 32 (MCP delegation + crm-summary reuse), Epic 40 (audit)

### FR Coverage Map (Epic 49)

```
FR-GA1: Story 49.1 — InsightsService.gapAnalysis(entityId) returns structured GapSignal[]
FR-GA2: Story 49.1 — Gap taxonomy: missing_email, missing_phone, missing_company_relation, missing_linkedin, stale_interaction, orphan, incomplete_role
FR-GA3: Story 49.1 — Deterministic computation (no LLM); each GapSignal carries severity + recommended_action
FR-GA4: Story 49.2 — Graph-wide gap rollup reusing Epic 32 crm-summary primitives (orphan_contacts, contacts_missing_info)
FR-GA5: Story 49.3 — "Profile Gaps" panel in the Electron contact profile (actionable, i18n, a11y)
FR-GA6: Story 49.4 — Dismiss / snooze a gap with provenance; snoozed gaps do not resurface during the window
FR-GA7: Story 49.5 — "What to fix" review surface aggregates open gaps across the base, prioritized
```

### Design Principles

1. **Honest about absence.** The feature's value is naming what is missing. It never invents a value to fill a gap; it points the user to where a value should exist.
2. **Deterministic-first.** Gaps are computed from graph state (field presence, relation presence, timestamps) — not from an LLM. Fast, private, reproducible, and headless-safe.
3. **Single source of truth.** One `gapAnalysis` implementation serves the Electron UI and the MCP `gap-analysis` tool (Story 32.8). No parallel logic.
4. **Reuse, don't duplicate.** The graph-wide rollup builds on Epic 32's `crm-summary` (`orphan_contacts`, `contacts_missing_info`) rather than re-deriving them.
5. **Actionable, not nagging.** Every gap carries a recommended action and can be dismissed/snoozed, so the surface stays a to-do list, not noise.

---

### Story 49.1: GapAnalysisService — Deterministic Per-Contact Gap Signals

As a developer,
I want `InsightsService.gapAnalysis(entityId)` to return a structured list of missing-data signals computed from the graph,
So that both the UI and the MCP server have one trustworthy, fast, on-device source of "what's missing."

**FRs covered:** FR-GA1, FR-GA2, FR-GA3
**Depends on:** None (reads existing entities/relations/observations via `EntityServiceFacade` + `RelationshipServiceFacade`)

**Acceptance Criteria:**

**Given** a contact with no email relation and no `email` field
**When** `gapAnalysis(contact_id)` is called
**Then** the result includes a `GapSignal` with `gap_type: 'missing_email'`, a `severity`, a human-readable `description`, and a `recommended_action`
**And** no LLM/AI provider is invoked (verified by spy — deterministic per NFR-GA1)

**Given** a contact with a job title but no `works_at` relation to any company
**When** `gapAnalysis` runs
**Then** a `missing_company_relation` gap is returned
**And** a contact with neither company nor role yields `incomplete_role`

**Given** a contact whose most recent observation/meeting is older than the configured staleness window (default 90 days)
**When** `gapAnalysis` runs
**Then** a `stale_interaction` gap is returned with the days-since value in the description
**And** this reuses the same recency signal Epic 11 uses for its "Neglected" indicator (no divergent definition)

**Given** a contact with zero relations of any kind
**When** `gapAnalysis` runs
**Then** an `orphan` gap is returned

**Given** the full gap taxonomy
**When** the service evaluates a contact
**Then** it can emit any of: `missing_email`, `missing_phone`, `missing_company_relation`, `missing_linkedin`, `stale_interaction`, `orphan`, `incomplete_role`
**And** each `GapSignal` payload uses snake_case fields (`gap_type`, `recommended_action`) per NFR-GA4
**And** `gapAnalysis` returns in under 300ms for a contact in a 10K-entity graph (NFR-GA1)

**Tasks:**

- [ ] 1.1: Define `GapSignal` type (`gap_type`, `severity`, `description`, `recommended_action`, `confidence`) and the `gap_type` enum in `IntelligenceService.types.ts`
- [ ] 1.2: Implement `GapAnalysisService` with one deterministic rule per gap type (field/relation presence + recency)
- [ ] 1.3: Expose `gapAnalysis(entityId)` on `InsightsService` and surface via `IntelligenceServiceFacade`
- [ ] 1.4: Reuse Epic 11's recency definition for `stale_interaction` (shared helper, no duplicate threshold)
- [ ] 1.5: Unit tests per gap type (positive + negative), zero-AI-invocation spy, and a perf assertion against a seeded 10K graph

---

### Story 49.2: Graph-Wide Gap Rollup

As a user,
I want a single summary of how many contacts have each kind of gap,
So that I can see the overall health of my contact base at a glance.

**FRs covered:** FR-GA4
**Depends on:** Story 49.1

**Acceptance Criteria:**

**Given** a contact base with mixed completeness
**When** the graph-wide gap rollup is computed
**Then** it returns counts per `gap_type` (e.g., `missing_email: 42`, `orphan: 7`, `stale_interaction: 18`)
**And** the `orphan` and `contacts_missing_info` figures are sourced from / reconciled with Epic 32 `crm-summary` (no second, divergent definition)

**Given** the rollup is requested
**When** it executes over a 1,000-contact base
**Then** it completes in under 500ms (aggregate queries; within the existing `crm-summary` performance envelope)

**Given** the structural-vs-inferred relation breakdown from Epic 48 (Story 48.5) is available
**When** the rollup renders
**Then** it can include relation-provenance context (how many relations are inferred vs structural) where present, feature-detected (no hard dependency on Epic 48)

**Tasks:**

- [ ] 2.1: Implement `gapRollup()` aggregate on `InsightsService` reusing `crm-summary` primitives
- [ ] 2.2: Reconcile `orphan` / `missing_info` definitions with Epic 32 so counts match across surfaces
- [ ] 2.3: Optionally fold in Epic 48 relation-provenance counts (feature-detected)
- [ ] 2.4: Unit tests for count accuracy and the performance bar

---

### Story 49.3: "Profile Gaps" Panel in the Contact Profile

As a user,
I want to see a contact's gaps as an actionable panel on their profile,
So that I know exactly what to go find or fill in.

**FRs covered:** FR-GA5
**Depends on:** Story 49.1

**Acceptance Criteria:**

**Given** I open a contact profile with one or more gaps
**When** the profile renders
**Then** a "Profile Gaps" panel lists each gap with its description and a primary action (e.g., "Add email", "Link a company", "Log an interaction")
**And** clicking an action opens the relevant edit affordance pre-scoped to that field/relation

**Given** a contact with no gaps
**When** the profile renders
**Then** the panel shows a positive empty state ("Profile is complete") rather than an empty box

**Given** the panel renders
**When** it is displayed
**Then** all strings use translation keys (i18n — no hardcoded text)
**And** severity is conveyed with text/icon, not color alone (a11y)
**And** the panel is keyboard-navigable and announces updates via `aria-live` (NFR-GA2)

**Given** gap data is requested from the renderer
**When** the IPC call returns
**Then** the payload is transformed snake_case → camelCase at the boundary (NFR-GA4)

**Tasks:**

- [ ] 3.1: Add an IPC channel for gap analysis (extend the intelligence handlers; e.g., `kg:intelligence:gap-analysis`) with snake_case→camelCase transform
- [ ] 3.2: Build the `ProfileGapsPanel` React component (actionable items, positive empty state)
- [ ] 3.3: Wire each gap action to the corresponding contact-edit affordance
- [ ] 3.4: Add i18n keys (`en.json`, `fr.json`); ensure non-color-only severity + aria-live
- [ ] 3.5: Component tests — render per gap type, empty state, i18n keys, aria labels, keyboard nav

---

### Story 49.4: Dismiss / Snooze Gaps

As a user,
I want to dismiss or snooze a gap I can't act on right now,
So that the panel stays a useful to-do list instead of nagging me.

**FRs covered:** FR-GA6
**Depends on:** Stories 49.1, 49.3

**Acceptance Criteria:**

**Given** a gap on a contact
**When** I dismiss it
**Then** an immutable observation records the dismissal (gap_type, timestamp, reason if provided) for provenance
**And** the gap does not reappear for that contact unless the underlying data changes meaningfully

**Given** a gap on a contact
**When** I snooze it for a chosen window (e.g., 30 days)
**Then** the gap is hidden until the window elapses, then reappears if still unresolved
**And** the snooze is recorded as provenance (and, where Epic 40 is present, an audit entry)

**Given** a dismissed/snoozed gap whose underlying data is later filled (e.g., an email is added)
**When** `gapAnalysis` recomputes
**Then** the gap is simply absent (resolved) — dismissal state is irrelevant once the gap no longer exists

**Tasks:**

- [ ] 4.1: Persist dismiss/snooze state as observations (immutable) keyed by entity + gap_type
- [ ] 4.2: Filter dismissed/snoozed gaps in `gapAnalysis` output (respecting snooze expiry)
- [ ] 4.3: Add dismiss/snooze controls to `ProfileGapsPanel` (i18n, a11y)
- [ ] 4.4: Emit audit entry when Epic 40 is available (feature-detected)
- [ ] 4.5: Tests — dismissal persistence, snooze expiry, auto-resolution when data is filled

---

### Story 49.5: "What to Fix" Review Surface

As a user,
I want a prioritized, base-wide list of open gaps,
So that I can spend a few minutes improving the most impactful records.

**FRs covered:** FR-GA7
**Depends on:** Stories 49.1, 49.2, 49.4

**Acceptance Criteria:**

**Given** open gaps across my contact base
**When** I open the "What to Fix" review surface
**Then** I see gaps grouped/prioritized by severity and contact importance (e.g., VIP / high relationship-strength first)
**And** dismissed/snoozed gaps are excluded

**Given** the review surface
**When** I act on a gap inline
**Then** the list updates live (aria-live) and the resolved gap drops off

**Given** the MCP `weekly-review` prompt (Story 32.5) runs
**When** it surfaces gaps
**Then** it draws from the same gap data (parity between the Electron review surface and the MCP weekly-review)

**Tasks:**

- [ ] 5.1: Build the "What to Fix" review surface consuming `gapRollup()` + per-contact gaps
- [ ] 5.2: Prioritize by severity and contact importance (reuse Epic 11 relationship strength where available)
- [ ] 5.3: Ensure parity with the MCP `weekly-review` prompt data source
- [ ] 5.4: Tests for prioritization, live updates, and exclusion of dismissed/snoozed gaps
- [ ] 5.5: Verify `npm run typecheck`, `npm run lint`, `npm run test:unit` all pass

---
