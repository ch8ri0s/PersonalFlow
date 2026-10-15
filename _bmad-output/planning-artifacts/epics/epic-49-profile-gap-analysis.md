---
epicNumber: 49
title: 'Profile Gap Analysis — What the Graph Does Not Know'
status: 'in-progress'
dependencies:
  - 1 # Core Contact & Company Management — entities/relations the analysis reads
  - 2 # Local AI Infrastructure — IntelligenceServiceFacade / InsightsService host
relatedEpics:
  - 11 # Relationship Intelligence — a future "Neglected" indicator must import RECENCY_HALF_LIFE_DAYS; relationship strength feeds 49.5 once 11.2 ships
  - 32 # MCP Server — Story 32.8 gap-analysis tool delegates to this service; crm-summary orphan_contacts reused (after PersonalFlow-tk8)
  - 40 # Universal Audit Log — not required: 49.4 records dispositions as observations only
  - 48 # Two-Tier Relation Wiring — Story 48.5 structural-vs-inferred counts, optional context in the 49.2 rollup
  - 55 # Freshness Cockpit — shipped staleness tile, re-check queue and reconnect suggestions overlap the 49.5 surface
  - 83 # Review-console triage — another queue surface the 49.5 surface must not duplicate
  - 85 # Gmail retirement — removes a main writer of last_interaction_at, so stale_interaction rates must be re-checked
sourceFile: 'authored 2026-06-14 from gbrain company-brain analysis (honest gap-disclosure: surface what is missing, not only what is found)'
authoredAt: '2026-06-14'
amendedAt: '2026-10-15 (Epic 49 review: aligned with shipped 49.1, decisions for 49.2–49.5 recorded; 49.4 continuity rule decided: option D; 49.3 action table matched to the existing controls)'
---

## Epic 49: Profile Gap Analysis — What the Graph Does Not Know

Today PersonalFLOW surfaces what it _knows_. This epic adds a first-class capability to surface what it _doesn't_ know, following the "honest uncertainty over hallucination" lesson from the gbrain company-brain analysis. `InsightsService` gains a deterministic `gapAnalysis` method that returns structured missing-data signals per contact (the seven gap types in FR-GA2) and a graph-wide rollup. PersonalFLOW renders the per-contact signals in the Electron contact profile as actionable items, telling the user _what to go find_, not just what already exists.

### Requirements

| ID     | Story | Requirement                                                                                                                                      |
| ------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| FR-GA1 | 49.1  | `InsightsService.gapAnalysis(entityId)` returns a structured `GapSignal[]`                                                                       |
| FR-GA2 | 49.1  | Gap taxonomy: `missing_email`, `missing_phone`, `missing_company_relation`, `missing_linkedin`, `stale_interaction`, `orphan`, `incomplete_role` |
| FR-GA3 | 49.1  | Deterministic computation (no LLM); each `GapSignal` carries a severity and a recommended action                                                 |
| FR-GA4 | 49.2  | Graph-wide gap rollup, with `orphan` matching Epic 32 `crm-summary` `orphan_contacts`                                                            |
| FR-GA5 | 49.3  | "Profile Gaps" panel in the Electron contact profile (actionable, i18n, a11y)                                                                    |
| FR-GA6 | 49.4  | Dismiss or snooze a gap with provenance; a snoozed gap does not resurface during the window                                                      |
| FR-GA7 | 49.5  | "What to Fix" review surface aggregates open gaps across the base, prioritized                                                                   |

| ID      | Non-functional requirement                                                                                                           | Status                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| NFR-GA1 | `gapAnalysis(entityId)` returns in under 300 ms for a contact in a 10,000-entity graph, including a hub contact with 2,000 relations | Verified on real SQLite: `tests/integration/kg/gapAnalysisRecency.test.ts` |
| NFR-GA2 | i18n through `useTranslation()`; a11y: `aria-live`, keyboard navigation, severity not conveyed by color alone                        | 49.3 / 49.4 / 49.5                                                         |
| NFR-GA3 | Additive: new methods on `InsightsService` and `IntelligenceServiceFacade`, no breaking changes to existing callers                  | Met by 49.1                                                                |
| NFR-GA4 | snake_case backend and camelCase frontend on the gap payload                                                                         | Backend met by 49.1; bridge in 49.3                                        |
| NFR-GA5 | Determinism and privacy: computed entirely on-device from graph state, no LLM or AI provider, no data leaves the machine             | Met by 49.1 (narrowed dependency types, spy-free by construction)          |

### Design Principles

1. **Honest about absence.** The feature's value is naming what is missing. It never invents a value to fill a gap; it points the user to where a value should exist. A blank string or an empty array entry is absence, not data. An unknown, deleted or non-Contact id is an error, never "no gaps".
2. **Deterministic-first.** Gaps are computed from graph state (field presence, relation presence, timestamps), not from an LLM. Fast, private, reproducible, and headless-safe.
3. **Single source of truth.** One `GapAnalysisService` serves the Electron UI and the MCP `gap-analysis` tool (Story 32.8). The rollup (49.2) may use set-based SQL for speed, but a parity test must prove that, for every gap type, the rollup count equals the number of contacts whose `gapAnalysis` includes that type.
4. **Reuse, don't duplicate.** The rollup's `orphan` count matches Epic 32 `crm-summary` `orphan_contacts` exactly. `crm-summary` `contacts_missing_info` is a different predicate (no email AND no phone, properties only) and is not reproduced.
5. **Actionable, not nagging.** Every gap carries a recommended action and can be dismissed or snoozed, so the surface stays a to-do list, not noise. When a contact is an `orphan`, the UI groups its field-level gaps under the orphan item instead of listing them as separate tasks.
6. **Headless-safe registration.** The MCP `gap-analysis` tool is registered whether or not an AI provider is configured; it never depends on one.

### Definition of Done (every story)

`npm run typecheck`, `npm run lint` and the affected unit and integration tests pass, and the change meets the CI gates in `tests/CLAUDE.md` (diff coverage, related integration).

### 49.1 as shipped — decisions binding on 49.2–49.5

Story 49.1 shipped in PR #933, was reviewed in PR #948, and was amended by the 2026-10-15 epic review. Later stories build on these rules and must not re-decide them:

- **Presence.** A value is present only when it holds real content: a string that is not blank after trimming, or an array with at least one such entry (entry keys `value`, `address`, `email`, `number`, `phone`, `url`, `profile_url`). Predicates live in `src/services/kg/intelligence/gapPresence.ts` and are the only definition.
  - Email: an outgoing `has_email` relation, or `properties.emails` / `properties.email`.
  - Phone: an outgoing `has_phone` relation, or `properties.phones` / `properties.phone`.
  - LinkedIn: an outgoing `has_social_profile` relation whose `platform`, `url` or `profile_url` names LinkedIn, or `properties.linkedin_url` / `properties.linkedin`. Another social network does not count.
  - Role: `job_title`, `title` or `current_position`. Typed company: `company`, `company_name` or `company_id`.
- **Company link.** Only a current `works_at` (no `end_date`, and `properties.is_current !== false`) counts. Without one, a role or typed company gives `missing_company_relation`; neither gives `incomplete_role`. The two are mutually exclusive.
- **Orphan.** Zero current relations in either direction. Incoming relations count.
- **Recency.** The latest interaction is the latest of `entities.last_interaction_at`, the newest `contact_interactions` row (read directly, because the entity cache is not invalidated by interaction writers), and the `created_at` of each Note the contact owns through `has_note`. A note is dated by the Note entity, not by the relation, because a merge re-creates relations. Observations and `participated_in` are not read.
- **Staleness.** Stale when the latest interaction is more than `RECENCY_HALF_LIFE_DAYS` (90) whole days old: 90 days is fresh, 91 is stale. A future interaction (an upcoming meeting) is fresh, but only up to one window ahead; a later timestamp is treated as corrupt and ignored. A contact with no interaction is stale once it has existed more than 90 whole days; with no usable `created_at` no staleness is claimed. Zone-less SQLite timestamps are read as UTC.
- **Threshold coupling.** The cutoff is `RECENCY_HALF_LIFE_DAYS` in `src/services/kg/integrations/recencyConstants.ts`, shared on purpose with the Gmail suggestion scorer: changing it moves both. There is no user setting in Epic 49. `staleness_days` is a per-call option for tests and tooling only; product surfaces (IPC, rollup, MCP) must not pass it. An invalid value (not a positive finite number) fails the call.
- **Not the reconnect definition.** `EngagementSuggestionService` also counts `last_verified_at`, rejects every future signal, skips never-touched contacts and ignores notes. The two share the constant, not the definition, and UI copy must not present them as the same thing.
- **Errors.** An unknown, soft-deleted or non-Contact id, an invalid `staleness_days`, or a failed lookup returns a failed `ServiceResult`. "No gaps" (`success: true, data: []`) only ever means a real contact with nothing missing.
- **Payload.** `GapSignal` = `entity_id`, `gap_type`, `severity`, `description`, `recommended_action`, `confidence` (1.0), `days_since` (`stale_interaction` with a known interaction only, otherwise `null`). `description` and `recommended_action` are English fallbacks for MCP; the renderer localizes from `gap_type` and `days_since`.
- **Severity and order.** High: `orphan`, `missing_email`. Medium: `missing_company_relation`, `incomplete_role`, `stale_interaction`. Low: `missing_phone`, `missing_linkedin`. The array is sorted by severity, then in that listed order, so every consumer sees the same list.

---

### Story 49.1: GapAnalysisService — Deterministic Per-Contact Gap Signals

As a developer,
I want `InsightsService.gapAnalysis(entityId)` to return a structured list of missing-data signals computed from the graph,
So that both the UI and the MCP server have one trustworthy, fast, on-device source of "what's missing."

**FRs covered:** FR-GA1, FR-GA2, FR-GA3
**Depends on:** None (reads existing entities and relations through `EntityServiceFacade` and `RelationshipServiceFacade`, and interactions through `ContactInteractionRepository`)

**Acceptance Criteria:**

**Given** a contact with no email relation and no non-blank email property
**When** `gapAnalysis(contact_id)` is called
**Then** the result includes a `GapSignal` with `gap_type: 'missing_email'`, a `severity`, a human-readable `description` and a `recommended_action`
**And** no LLM or AI provider is reachable from the service (Design Principle 2, NFR-GA5)

**Given** a contact with no phone relation and no non-blank phone property
**When** `gapAnalysis` runs
**Then** a `missing_phone` gap is returned

**Given** a contact with no LinkedIn social-profile relation and no non-blank LinkedIn property, even if it has another social profile
**When** `gapAnalysis` runs
**Then** a `missing_linkedin` gap is returned

**Given** a contact with a job title or a typed company but no current `works_at` relation (none, or only an ended one)
**When** `gapAnalysis` runs
**Then** a `missing_company_relation` gap is returned

**Given** a contact with no current `works_at`, no role and no typed company
**When** `gapAnalysis` runs
**Then** an `incomplete_role` gap is returned, and never together with `missing_company_relation`

**Given** a contact whose latest interaction (see "49.1 as shipped" → Recency) is more than 90 whole days old
**When** `gapAnalysis` runs
**Then** a `stale_interaction` gap is returned with the number of days since the last interaction in `days_since` and the description
**And** the check uses `RECENCY_HALF_LIFE_DAYS`, not a second threshold

**Given** a contact with zero current relations in either direction
**When** `gapAnalysis` runs
**Then** an `orphan` gap is returned

**Given** an unknown, soft-deleted or non-Contact id, or an invalid `staleness_days`
**When** `gapAnalysis` runs
**Then** it returns a failed `ServiceResult`, never `success: true` with an empty list

**Given** any `GapSignal`
**When** it is returned
**Then** its fields are snake_case (`gap_type`, `recommended_action`, `days_since`) per NFR-GA4

**Given** a contact with 2,000 relations in a 10,000-entity SQLite graph
**When** `gapAnalysis` runs
**Then** it returns in under 300 ms (NFR-GA1)

**Tasks:**

- [x] 1.1: Define `GapSignal` (`entity_id`, `gap_type`, `severity`, `description`, `recommended_action`, `confidence`, `days_since`) and the `GapType` union in `IntelligenceService.types.ts`
- [x] 1.2: Implement `GapAnalysisService` with one deterministic rule per gap type (field and relation presence, plus recency)
- [x] 1.3: Expose `gapAnalysis(entityId)` on `InsightsService` and surface it through `IntelligenceServiceFacade`
- [x] 1.4: Share the recency threshold through `RECENCY_HALF_LIFE_DAYS` in `recencyConstants.ts` (no duplicate threshold)
- [x] 1.5: Unit tests per gap type (positive and negative), the no-AI dependency check, and a real-SQLite integration suite including the 10,000-entity performance assertion

---

### Story 49.2: Graph-Wide Gap Rollup

As a user,
I want a single summary of how many contacts have each kind of gap,
So that I can see the overall health of my contact base at a glance.

**FRs covered:** FR-GA4
**Depends on:** Story 49.1; beads `PersonalFlow-tk8` fixed first (`crm-summary` queries `e.entity_type`, but the column is `type`, and its catch block turns the SQL error into a count of 0)

**Acceptance Criteria:**

**Given** a contact base with mixed completeness
**When** the graph-wide gap rollup is computed
**Then** it returns, for every `gap_type`, both the `total` count and the `open` count (total minus dismissed or snoozed gaps from 49.4), for example `missing_email: { total: 42, open: 40 }`
**And** a parity test on a seeded real-SQLite database covering every rule branch asserts that `total` equals the number of contacts whose `gapAnalysis` includes that type

**Given** the rollup's `orphan` count
**When** it is compared with Epic 32 `crm-summary` `orphan_contacts` on the same database
**Then** the two are equal
**And** `contacts_missing_info` is not reproduced; `crm-summary` keeps it as its own, documented predicate

**Given** a base with no contacts
**When** the rollup is computed
**Then** it returns 0 for every `gap_type`

**Given** an aggregate query fails
**When** the rollup is computed
**Then** it returns a failed `ServiceResult`, never zero counts

**Given** a 1,000-contact base, and separately a 10,000-contact base
**When** the rollup executes
**Then** it completes in under 500 ms and under 2 s respectively, using set-based SQL rather than calling `gapAnalysis` once per contact

**Given** the structural-versus-inferred relation breakdown from Story 48.5 is available
**When** the rollup renders
**Then** it includes how many relations are inferred versus structural; the rollup detects the feature at runtime, so Epic 48 is not a hard dependency

**Tasks:**

- [ ] 2.1: Implement `gapRollup()` on `InsightsService` with set-based SQL in a repository, mirroring the "49.1 as shipped" predicates
- [ ] 2.2: Match `orphan` with `crm-summary` `orphan_contacts` (after `PersonalFlow-tk8`) and document that `contacts_missing_info` is a separate predicate
- [ ] 2.3: Optionally fold in Epic 48 relation-provenance counts (detected at runtime)
- [ ] 2.4: Real-SQLite parity test against `gapAnalysis`, failure-path test, empty-base test, and the 500 ms and 2 s targets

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
**Then** a "Profile Gaps" panel lists each gap using `t('gaps.<gapType>.description', { daysSince })` and `t('gaps.<gapType>.action')`; the backend `description` and `recommended_action` are never rendered
**And** each gap has one primary action that opens the matching edit control, already scoped to that field or relation:

| `gap_type`                 | Action                    | Opens (existing control, decided 2026-10-15 against the code)                                        |
| -------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `missing_email`            | Add email                 | `ContactModal` in edit mode, focused on the email field (new `focusField` prop)                      |
| `missing_phone`            | Add phone                 | `ContactModal` in edit mode, focused on the phone field (`focusField`)                               |
| `missing_linkedin`         | Add LinkedIn profile      | `ContactModal` in edit mode, focused on the LinkedIn URL field (`focusField`)                        |
| `missing_company_relation` | Link a company            | `LinkCompanyDialog` (company picker, or create a company)                                            |
| `incomplete_role`          | Add job title and company | `LinkCompanyDialog` for the company; the inline job-title field on the Information tab for the title |
| `stale_interaction`        | Log an interaction        | The Notes tab, with its add-note dialog open                                                         |
| `orphan`                   | Link this contact         | `LinkCompanyDialog` (a company is the most common first link)                                        |

There is no "employment editor with a company picker": `EmploymentEditModal` edits an existing employment's dates and title only. A combined title-and-company editor is out of scope for Epic 49. `ContactModal` gains only a `focusField` prop; no new edit form is built.

**Given** a contact that is an `orphan`
**When** the panel renders
**Then** its field-level gaps appear grouped under the orphan item, not as separate top-level items

**Given** a contact with no gaps
**When** the profile renders
**Then** the panel shows a positive empty state ("Profile is complete") rather than an empty box

**Given** the gap request is still loading, or it failed
**When** the panel renders
**Then** it shows a loading state, or an error state with a retry, and never the "Profile is complete" empty state

**Given** a contact profile that shows the Profile Gaps panel
**When** the contact changes elsewhere (a `kg:change` event for this entity)
**Then** the panel recomputes, and `aria-live` announces only the gaps that appeared or disappeared, not the whole list

**Given** a contact profile that shows the Profile Gaps panel
**When** the panel is displayed
**Then** all strings use translation keys (no hardcoded text)
**And** severity is conveyed with text or an icon, not color alone
**And** the panel is keyboard-navigable (NFR-GA2)

**Given** gap data is requested from the renderer
**When** the IPC call returns
**Then** the payload is transformed from snake_case to camelCase at the boundary (NFR-GA4)

**Tasks:**

- [ ] 3.1: Add an IPC channel for gap analysis (extend the intelligence handlers, for example `kg:intelligence:gap-analysis`) with the snake_case to camelCase transform; it never passes `staleness_days`
- [ ] 3.2: Build the `ProfileGapsPanel` React component (actionable items, orphan grouping, loading, error and empty states)
- [ ] 3.3: Wire each gap action to the edit control in the table above, adding `focusField` to `ContactModal` and hosting one `LinkCompanyDialog` at the page level
- [ ] 3.4: Add i18n keys (`en.json`, `fr.json`) for every `gap_type` description and action; copy says "not contacted in N days", never "not verified"
- [ ] 3.5: Component tests: render per gap type, orphan grouping, loading and error states, empty state, i18n keys, aria labels, `aria-live` deltas, keyboard navigation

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
**Then** an immutable observation with `observation_type: 'gap_disposition'` records the dismissal (`gap_type`, timestamp, reason if provided)
**And** the gap stays hidden only while it is continuously present: evidence that the gap was absent after the dismissal ends it, so a gap that later recurs is shown again
**And** that evidence is per gap type and never `entities.updated_at` (decided 2026-10-15, option D): for `stale_interaction`, a latest interaction at or after the dismissal time minus `RECENCY_HALF_LIFE_DAYS`; for relation-backed gaps, a write to a matching relation (ended and soft-deleted rows included, merge copies excluded) after the dismissal; for `orphan`, any relation write in either direction
**And** a value typed into a property and later cleared keeps the dismissal: properties have no history before Epic 40, so this case cannot be detected by a pure read (accepted deviation)

**Given** an `orphan` gap whose field gaps are grouped under it (49.3)
**When** I dismiss or snooze the `orphan` gap
**Then** the grouped field gaps are hidden with it, and reappear only if `orphan` resolves while they are still open

**Given** a gap on a contact
**When** I snooze it for a chosen window between 1 and 365 days
**Then** the gap is hidden until the window elapses, then reappears if still unresolved
**And** the snooze is recorded as a `gap_disposition` observation

**Given** several dispositions for the same contact and `gap_type`
**When** suppression is evaluated
**Then** the latest one wins, and an un-dismiss or un-snooze appends a reversing observation rather than deleting anything

**Given** a dismissed or snoozed gap whose underlying data is later filled (for example, an email is added)
**When** `gapAnalysis` recomputes
**Then** the gap is absent (resolved), whatever its disposition

**Given** a contact with dispositions is merged into a survivor
**When** the merge completes
**Then** the survivor inherits the loser's dispositions that still apply

**Given** `gap_disposition` observations exist on a contact
**When** other features filter or count observations (`has_observations`, observation counts)
**Then** `gap_disposition` observations are excluded, so dismissing a gap never changes other filters

**Given** suppression is applied
**When** the Electron panel, the MCP `gap-analysis` tool or the rollup reads gaps
**Then** all three apply the same rule: the panel and MCP through `GapAnalysisService` (an `include_dismissed` option returns the raw list), the rollup's `open` count through the same rule in set-based SQL, owned by this story and held together by a parity test

**Tasks:**

- [ ] 4.1: Persist dispositions as `gap_disposition` observations (immutable), keyed by entity and `gap_type`, with a positive bounded snooze window
- [ ] 4.2: Apply suppression inside `GapAnalysisService` through an injected, narrowed `GapDispositionReader` that the MCP container can also construct; add the `include_dismissed` option
- [ ] 4.3: Add dismiss, snooze and undo controls to `ProfileGapsPanel` (i18n, a11y)
- [ ] 4.4: Exclude `gap_disposition` from `has_observations` filtering and observation counts; transfer still-applicable dispositions on merge
- [ ] 4.5: Tests: dismissal persistence, continuity rule, recurrence after resolution, snooze expiry and bounds, latest-wins, undo, merge transfer, parity of suppression across panel, MCP and rollup

Audit entries for dispositions are out of scope until Epic 40 ships; the observations are the provenance record.

---

### Story 49.5: "What to Fix" Review Surface

As a user,
I want a prioritized, base-wide list of open gaps,
So that I can spend a few minutes improving the most impactful records.

**FRs covered:** FR-GA7
**Depends on:** Stories 49.1, 49.2, 49.4, and Story 32.8 for the MCP parity criterion

**Acceptance Criteria:**

**Given** open gaps across my contact base
**When** I open the "What to Fix" review surface
**Then** I see gaps ordered by severity, then by the number of open gaps on the contact, then by most recent `last_interaction_at`, then by entity id; relationship strength joins the ordering after severity once Epic 11 Story 11.2 ships (detected at runtime)
**And** dismissed and snoozed gaps are excluded
**And** `missing_linkedin` is listed only for contacts that have a role or a typed company
**And** the list is paginated (50 contacts per page)

**Given** the review surface
**When** I act on a gap inline
**Then** that contact's gaps are recomputed: resolved gaps drop off, new ones appear, and `aria-live` announces the change
**And** if the action fails, the item stays and an error is shown

**Given** the MCP `weekly-review` prompt (Story 32.5, as changed by Story 32.8) runs
**When** it surfaces gaps
**Then** it draws from `gapAnalysis` and the rollup with the same suppression as the review surface

**Given** the Epic 55 freshness surfaces (staleness tile, re-check queue, reconnect suggestions)
**When** the review surface is designed
**Then** it either embeds in that cockpit or links to it; it does not create a second, competing "needs attention" queue

**Tasks:**

- [ ] 5.1: Build the "What to Fix" review surface consuming `gapRollup()` and per-contact gaps
- [ ] 5.2: Implement the ordering and pagination above (relationship strength detected at runtime)
- [ ] 5.3: Ensure parity with the MCP `weekly-review` prompt data source, with `gap-analysis` registered independently of AI-provider availability
- [ ] 5.4: Tests for ordering, pagination, live updates, failed inline actions and exclusion of dismissed and snoozed gaps
- [ ] 5.5: After Epic 85 retires Gmail, re-check the `stale_interaction` rate on a real base and record the result

---
