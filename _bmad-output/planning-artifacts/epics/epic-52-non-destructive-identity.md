---
epicNumber: 52
title: 'One Person, Many Sources — Non-Destructive Identity'
status: 'done'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 52: One Person, Many Sources — Non-Destructive Identity

Every source keeps its own record; matching is explainable per field; merge is a reversible link; field values are decided by per-field survivorship computed at read. Unmerge is always possible. Foundation pair (52.1/52.2) first — Epic 53 depends on exactly these two. (Issues #570 + #571; FR-AR15–18, 35–38, 46; UX-DR1; extends Epic 41, uses Epic 45.)

### Story 52.1: Raw Source-Record Layer (foundation)

As a user with contacts arriving from several sources,
I want each source's version of a person kept as its own record,
So that no import ever overwrites what another source knew.

**Acceptance Criteria:**

**Given** a capture/import from LinkedIn, Gmail, Apple, or a manual edit
**When** the write lands
**Then** it upserts that connector's own source record for the person — carrying `(connector, remote_id, payload, provenance, observed_at)` — and never mutates another connector's record (FR-AR15)
**And** manual edits write to a dedicated `manual` source record (which later outranks connectors in survivorship)
**And** a connector attempting to write outside its own records fails a guard (enforced in code + tested)
**And** the KG contact entity remains the aggregate view over its source records — existing read paths keep working
**And** implementation is preceded by a short solution-design doc (source-record representation within the 3-table KG, read-path strategy) reviewed before code — Epic 45 design-spec precedent
**And** schema changes ship as a migration via `npm run migration:create`

### Story 52.2: Aggregation-Exceptions Link Store — Merge as a Reversible Rule (foundation)

As a user merging or separating duplicate contacts,
I want my decision stored as a rule instead of a destructive operation,
So that I can undo any merge at any time — forever.

**Acceptance Criteria:**

**Given** two contacts the user merges
**When** the merge completes
**Then** a pairwise rule `(record_a, record_b, keep_together)` is written and the aggregate recomputed — both source records remain intact (FR-AR16)
**Given** a duplicate suggestion the user dismisses
**When** the dismissal lands
**Then** a `keep_separate` rule is written and that pair is excluded from future matching (hard negative)
**Given** a previously merged contact
**When** the user unmerges
**Then** the rule is deleted and both contacts reappear with their source data — with no time limit (NFR-AR4; generalizes the current 90-day snapshot undo)
**And** existing `MergeHistoryRepository` entries remain undo-able through the transition

### Story 52.3: Explainable Fellegi-Sunter Matcher

As a user reviewing duplicate suggestions,
I want to see exactly why two records matched,
So that I can decide merges quickly and confidently.

**Acceptance Criteria:**

**Given** indexed blocking-key columns (`email_norm`, `phone_e164`, `name_dm`, `company_domain`, `linkedin_url_norm`)
**When** candidate pairs are scored
**Then** each field comparison contributes a log-odds weight and the pair result includes the per-field breakdown (FR-AR36)
**And** scores ≥ auto threshold aggregate automatically; the suggest-band goes to the review queue; below is ignored
**And** two records from the same source are never auto-joined — same-source pairs go to review only
**And** the hand-rolled Double Metaphone is replaced by `natural` v8's implementation (FR-AR38), with mutation-test baseline non-regression (NFR-AR7)
**And** blocking-key candidate generation is index-backed (EXPLAIN QUERY PLAN verified, NFR-AR5)
**And** initial per-field weights are hand-set config values documented with rationale (Android-tier priors: identity/email/phone decisive, name-only must be strong), with a documented offline recalibration path (Splink + DuckDB on an exported corpus)

### Story 52.4: One Dedup Engine, One Threshold Source, Embeddings Decided

As a maintainer,
I want a single dedup pipeline with one configuration,
So that behavior is predictable and tunable in one place.

**Acceptance Criteria:**

**Given** the current two engines and three threshold sources (config 0.93/0.65, service default 0.8, creation-time 0.7)
**When** this story ships
**Then** creation-time, background, and on-demand scan paths all consume the 52.3 matcher with thresholds from exactly one config (FR-AR35)
**And** embedding similarity either participates as a matcher comparison field via Epic 45's substrate, or the dead `EmbeddingConfig` is removed — no decoy config remains (FR-AR37)
**And** `DuplicateGroupRepository` output/review flow keeps working unchanged

### Story 52.5: Per-Field Survivorship Computed at Read

As a user with conflicting data across sources,
I want the displayed value chosen by a clear, per-field policy I can override,
So that the freshest trustworthy value always wins — and I have the final say.

**Acceptance Criteria:**

**Given** Epic 41's field-strategy registry
**When** this story ships
**Then** the registry gains `source_priority` (default `manual > apple > linkedin > gmail`, recency tiebreak), `union` (multi-valued; demote, never drop), and `pin` (per-field manual override that always wins) strategies (FR-AR17)
**And** the golden view is computed at read time from source records — any materialization is a cache invalidated on member change
**And** `entity_field_provenance` is written by the same code path that decides values — provenance can no longer disagree with stored values
**And** per-field provenance is recorded on normal integration writes, not only merges (FR-AR18)
**And** changing a survivorship rule re-decides values without data migration
**And** if Epic 41 is not yet implemented when this story starts, it absorbs story 41.1 (create the minimal registry with `single`/`multi`/`manual`) as its first task — the registry is a real dependency, not an assumption

### Story 52.6: Merge-Review Panel — Reasons and Star-Picks

As a user working the duplicate queue,
I want to see why each pair was flagged and pick winning values per field,
So that reviewing duplicates is fast and safe.

**Acceptance Criteria:**

**Given** a suggest-band pair in the review panel
**When** it renders
**Then** the per-field match-weight breakdown from 52.3 is displayed (why flagged), all values from both records are shown, and multi-value fields offer a star-pick for the primary (UX-DR1 — folk pattern; surfaced via the unified Review Inbox, UX-DR7)
**And** confirming writes a `keep_together` rule + any star-picks as field pins; dismissing writes `keep_separate`
**And** the panel meets the a11y checklist and uses i18n keys (NFR-AR6)

### Story 52.7: Corpus Migration + Historical Dedup Sweep

As a long-time user whose database already contains extension-made duplicates,
I want existing data migrated and historical duplicates queued for cleanup,
So that the new model starts from a clean corpus.

**Acceptance Criteria:**

**Given** the pre-existing contact corpus
**When** the one-time migration runs
**Then** every contact lands in the source-record model with provenance inferred where possible (`source` column, observations, sync-state tables) and `unknown` otherwise (FR-AR46)
**And** a full matcher sweep queues historical duplicates — including pre-fix extension duplicates — into the review queue, auto-merging only pairs at/above the auto threshold with disjoint sources
**And** existing merge history remains undo-able; the migration is reversible (`migration:down`)
**And** the migration completes on a 5k-contact corpus without data loss (integration-tested on a seeded fixture)
