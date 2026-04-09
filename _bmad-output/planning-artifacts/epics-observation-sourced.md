---
stepsCompleted:
  [
    'step-01-validate-prerequisites',
    'step-02-design-epics',
    'step-03-create-stories',
  ]
inputDocuments:
  - .scratch/2026-04-08-adr-observation-sourced-architecture.md
  - _bmad-output/planning-artifacts/architecture.md
scope: Observation-Sourced Architecture (CRDT-Lite) — contacts merge provenance, audit log, field-strategy registry, and offline rebuild tooling
epicNumberStart: 34
---

# PersonalFlow — Observation-Sourced Architecture (CRDT-Lite) Epic Breakdown

## Overview

This document decomposes the **Observation-Sourced Architecture ADR** (`.scratch/2026-04-08-adr-observation-sourced-architecture.md`, dated 2026-04-08) into implementable epics and stories. Scope is intentionally narrow: only the four "Adopt" decisions from the ADR plus the optional fifth step. The full product PRD is _not_ the input — this is a targeted architecture extension.

The CRDT-lite design solves three observable problems in the current contact merge pipeline: (1) lossy merges that discard `fieldSources`, (2) no per-field provenance audit trail, and (3) brittle snapshot-based undo. It does so without adopting full academic CRDT machinery (no HLCs, no formal OR-Set, no reducer-on-read).

## Requirements Inventory

### Functional Requirements

FR1: The system MUST persist `fieldSources` and `fieldConfidence` (currently computed in memory by `GoldenRecordBuilder.build` at `src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts:82`) so that, after any merge, every field on the resulting golden record has a queryable record of which source contributed the value and with what confidence score.

FR2: The Merge Field Comparison UI (`src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison.tsx`) MUST display the persisted source for each field on a merged contact, allowing the user to see "this title came from LinkedIn on 2026-04-01" without re-running the merge.

FR3: Every entity property update performed via `EntityLifecycleService.update` (and any other path that writes to `entities.properties`) MUST emit one observation row per changed field, in the same SQL transaction as the entity update, preserving (entity_id, field, old_value, new_value, source, observed_at).

FR4: The system MUST provide a complete inventory of every code path that writes to `entities.properties` so that no write path bypasses the observation emission required by FR3.

FR5: A field-strategy registry MUST classify every contact field into one of three strategies: `single` (last value wins, e.g. first_name, birthday), `multi` (set of values per source, e.g. emails, phones, tags), or `manual` (human resolution required, e.g. bio, notes).

FR6: `GoldenRecordBuilder` MUST be refactored to dispatch field merging through the strategy registry rather than carrying merge logic inline, so that adding or changing a strategy is a one-place change.

FR7: An offline `rebuild-entity-from-observations` administrative command MUST take an entity ID, walk that entity's observation history through the strategy registry, and produce an entity object that can be compared to the live `entities` cache row.

FR8: The rebuild command MUST report any divergence between the rebuilt entity and the live cache row, with field-level detail, so the divergence can be diagnosed.

FR9: (Optional, deferred) Merge undo MUST be reframed as "ignore the merge's emitted observations and re-materialize the entity," replacing the current `ContactSnapshotRepository`-based undo flow once steps 1–4 are stable.

### NonFunctional Requirements

NFR1: **Write latency budget.** `EntityLifecycleService.update` MUST NOT exceed an upper-bound latency budget (to be set during Story 2.1 benchmarking) after the FR3 observation-emission wrapper is added. The budget MUST be measured against a real-size dev DB (16,000+ entities) before the wrapper is merged.

NFR2: **Transaction atomicity.** The observation-emission wrapper MUST guarantee that an entity update and all its emitted observations either both commit or both roll back. No partial state is acceptable.

NFR3: **Storage growth bound.** Cumulative `observations` table size MUST NOT exceed 10% of total database size after 12 months of typical user activity. If exceeded, the ADR is to be re-opened per the Decision Matrix.

NFR4: **Backward compatibility.** All FR1–FR8 work MUST be incrementally shippable. No flag day. Code reading from `entities.properties` MUST remain correct throughout the migration, even when `observations` is incomplete.

NFR5: **Read-path isolation.** The `rebuild-entity-from-observations` command (FR7) MUST NOT execute on any entity read code path. Live reads continue to hit the `entities` cache directly. The reducer is for rebuilds, not reads.

NFR6: **Test coverage.** Each field strategy in the registry (FR5) MUST have unit tests covering: a single-source case, a two-source agreement case, a two-source conflict case, and a missing-value case.

NFR7: **Observability.** Write latency for `EntityLifecycleService.update` MUST be measurable in production via existing logging or metrics so that NFR1 can be verified post-launch.

### Additional Requirements

- The `observations` table schema does NOT need to change for stories implementing FR1–FR8. A `merge_id` foreign key may be added in the optional FR9 work.
- No new runtime dependencies. No new libraries. No new database engines.
- Index `observations(entity_id, observed_at)` MUST exist (or be added) before FR3 ships, to keep rebuild and audit-trail queries fast.
- A grep for `UPDATE entities SET properties` across `src/` is a hard prerequisite for any Story implementing FR3 — the call-site inventory (FR4) gates the wrapper work.
- Calendar MVP runs in parallel and adopts the observation pattern from day one. The calendar feature MUST decide (open question, separate ADR) whether to share the `observations` table or use a sibling `calendar_observations` table. This epic does not block on that decision.
- Backfill strategy is deferred to a per-story decision: either synthesize observations from existing `merge_history` snapshots (better UX, more work) or start the log fresh from migration date (simpler). The default for Story 2.1 is "fresh start."

### UX Design Requirements

UX-DR1: The Merge Field Comparison UI MUST surface, for every field on a merged contact, a visible source badge or tooltip showing the originating source (Apple Contacts, Gmail, LinkedIn, CSV, Manual) and the timestamp the value was set. Use existing color/typography tokens — no new design system work.

UX-DR2: The source-badge UX MUST gracefully handle the "unknown source" case for entities that existed before FR1 ships and have no persisted provenance. Display "Unknown" or omit the badge — do not throw, do not show an empty pill.

UX-DR3: Audit log and provenance views MUST visibly distinguish "no recorded history" (the entity has not been touched since the audit log shipped) from "no history existed before audit log shipped" (the entity predates FR3). Use a clear pre-audit marker (e.g. greyed-out "Imported before audit log — 2026-04-15") so users do not assume nothing happened. Prevents support tickets from the migration discontinuity.

### FR Coverage Map

| FR  | Epic                 | Notes                                                                             |
| --- | -------------------- | --------------------------------------------------------------------------------- |
| FR1 | Epic 34              | Persist `fieldSources` / `fieldConfidence` from `GoldenRecordBuilder.build`       |
| FR2 | Epic 34              | Wire `MergeFieldComparison.tsx` to display source per field                       |
| FR3 | Epic 35              | Wrap `EntityLifecycleService.update` to emit observations in same txn             |
| FR4 | Epic 35              | Complete `UPDATE entities SET properties` call-site inventory (prerequisite task) |
| FR5 | Epic 36              | Define `single` / `multi` / `manual` strategy registry                            |
| FR6 | Epic 36              | Refactor `GoldenRecordBuilder` to dispatch via registry                           |
| FR7 | Epic 37              | Build `rebuild-entity-from-observations` admin command                            |
| FR8 | Epic 37              | Divergence reporting in rebuild command                                           |
| FR9 | Epic 38 _(deferred)_ | Replay-based undo, gated on Epic 35 having 4 weeks of production data             |

| NFR  | Epic                 | Notes                                               |
| ---- | -------------------- | --------------------------------------------------- |
| NFR1 | Epic 35              | Latency budget set during prerequisite benchmarking |
| NFR2 | Epic 35              | Transaction atomicity for write wrapper             |
| NFR3 | Epic 35              | 12-month storage growth bound                       |
| NFR4 | Epics 34, 35, 36, 37 | Incremental shippability — applies to all           |
| NFR5 | Epic 37              | Rebuild is not on read path                         |
| NFR6 | Epic 36              | Per-strategy unit-test matrix                       |
| NFR7 | Epic 35              | Production observability for write latency          |

| UX-DR  | Epic    | Notes                                         |
| ------ | ------- | --------------------------------------------- |
| UX-DR1 | Epic 34 | Source badge/tooltip on merged contact fields |
| UX-DR2 | Epic 34 | "Unknown source" fallback for legacy entities |
| UX-DR3 | Epic 34 | Honest pre-audit empty-state marker           |

## Epic List

### Epic 34: Visible Provenance on Merged Contacts

**Audience:** User-visible
**User outcome:** A user looking at a merged contact in PersonalFLOW can see, for every field, which source the value came from and when it was set. They can answer "why does this title say 'Senior Engineer' when LinkedIn says 'Staff'?" without re-running anything. Pre-audit entities are clearly marked so the migration discontinuity doesn't confuse anyone.
**Standalone:** Yes. Ships independently. No write-path changes. No data migration. Highest leverage / lowest risk per the ADR (1–2 days of work).
**Dependencies:** None. Can ship in parallel with the calendar MVP.
**FRs covered:** FR1, FR2
**NFRs covered:** NFR4
**UX-DRs covered:** UX-DR1, UX-DR2, UX-DR3

### Epic 35: Universal Audit Log for Contact Changes

**Audience:** Internal capability (operator + future undo / forensics)
**Operator outcome:** Every change to any contact field — sync, merge, manual edit, or import — leaves a queryable trail in the `observations` table. An operator can answer "what changed on this contact, when, and from which source?" with one query. Internally, this is the substrate for Epic 37 (rebuild tool) and the deferred Epic 38 (replay-based undo).
**Standalone:** Yes. Useful immediately once the wrapper ships, even before Epics 36 and 37 land. Reads from `entities.properties` continue unchanged.
**Prerequisite task (not a story):** Run `grep -rn "UPDATE entities SET properties" src/` and produce a complete call-site inventory. Story 35.2 (the wrapper) is blocked until this is done.
**Prerequisite task (not a story):** Benchmark `EntityLifecycleService.update` baseline latency on a 16K+ entity dev DB and set the NFR1 budget number. Story 35.2 is blocked until this is done.
**Dependencies:** None on other epics in this slice.
**FRs covered:** FR3, FR4
**NFRs covered:** NFR1, NFR2, NFR3, NFR4, NFR7

### Epic 36: Field-Strategy Registry Refactor

**Audience:** Internal capability (maintainer)
**Maintainer outcome:** When two sources disagree on a field, the rule that decides who wins is one place in the codebase, named after what it does (`single` / `multi` / `manual`), and unit-tested per strategy. A maintainer changing how `emails` merge does it in one file, not by tracing through 447 lines of `GoldenRecordBuilder`.
**Standalone:** Yes. Pure refactor of existing logic. Does not require Epics 35 or 37 to ship.
**Dependencies:** Soft dependency on Epic 37 for end-to-end validation (the rebuild tool exercises every strategy), but Epic 36 can ship and be tested via unit tests alone.
**FRs covered:** FR5, FR6
**NFRs covered:** NFR4, NFR6

### Epic 37: Offline Rebuild & Forensics Tool

**Audience:** Internal capability (operator + maintainer)
**Operator/maintainer outcome:** Given an entity ID, an offline admin command walks that entity's observation history and produces a rebuilt entity that can be diffed against the live cache. Used for forensics ("did this contact actually get edited last Tuesday?"), dedup re-runs, and recovery from cache corruption. Validates that the strategy registry (Epic 36) is semantically equivalent to the legacy merge code.
**Standalone:** Yes for forensics on raw observations. Becomes more valuable once Epic 36 ships, but degrades gracefully — without the registry, the rebuild walks observations through inline strategy logic.
**Dependencies:** Soft dependency on Epic 35 (needs observations to rebuild from). If Epic 35 is partial, Epic 37 rebuilds whatever subset of observations exist.
**FRs covered:** FR7, FR8
**NFRs covered:** NFR5

### Epic 38: (Deferred) Replay-Based Merge Undo

**Audience:** Internal capability — **DEFERRED**
**Status:** Placeholder. Not in current scope.
**Trigger condition to open this epic:** Epic 35 has been in production for ≥ 4 weeks AND no NFR1/NFR2/NFR3 violations have been observed AND a stakeholder has explicitly requested replacing snapshot-based undo.
**Outcome (when opened):** `ContactSnapshotRepository`-based merge undo is replaced by "ignore the merge's emitted observations and re-materialize the entity through the strategy registry." Removes the dual-undo-system tech debt that exists between Epic 35 shipping and FR9 landing.
**Why deferred:** The ADR explicitly marks FR9 as optional and gates it on Epics 34–37 being stable. Parking it as Epic 38 with a trigger condition prevents it from being forgotten without committing scope.
**FRs covered:** FR9

---

## First-Principles Alternative Considered (Not Adopted — Flagged for Review)

**Status:** Counter-proposal surfaced during step-2 advanced elicitation (First Principles Analysis, 2026-04-08). Not applied. Documented here so the decision is explicit rather than implicit.

### What the alternative is

A first-principles re-derivation of the ADR's value (provenance + audit log + better undo) suggests the audit log can be implemented as a **SQLite trigger on `entities` UPDATE** writing to a dedicated `entity_audit_log` table, instead of as an application-level wrapper around `EntityLifecycleService.update` emitting rows into the existing `observations` table.

### Epic structure under the alternative

Two epics, not five:

1. **Epic 34 — Provenance** (unchanged from current proposal). Persist `fieldSources` from `GoldenRecordBuilder`, ship the UI badge. Solves merge-time source attribution.
2. **Epic 35′ — Audit Trail via SQLite Trigger.** Add a trigger that captures every `entities` UPDATE into `entity_audit_log`. Add a `materializePastEntity(entity_id, at_time)` query function. Replace `ContactSnapshotRepository`-based undo with a query against the log.

**Eliminated under the alternative:**

- The grep prerequisite for `UPDATE entities SET properties` (the trigger fires unconditionally; bypass is impossible).
- The NFR2 transaction-atomicity story (the trigger is atomic with the write by SQLite definition).
- The NFR1 latency-budget benchmarking _as a gating concern_ (still needs measurement, but against a trigger, not an application transaction stack).
- Epic 36 (strategy registry refactor) — re-classified as separate work belonging to its own ADR. Not load-bearing for the value the ADR claims.
- Epic 37 (rebuild tool) — collapses to a ~30-line forensics script against the audit log.
- Epic 38 (deferred replay undo) — folded into Epic 35′ as the `materializePastEntity` query. Nothing to defer.

### Why this wasn't adopted

The current ADR was already decided and the round-table optimization in step 2 worked within that framing. Overturning the framing requires amending the ADR itself, which is a heavier decision than this workflow should make unilaterally.

### Honest trade-offs

**In favor of the alternative:**

- Less code, smaller blast radius, no call-site inventory work.
- Trigger cannot be bypassed by future code paths that forget to use the wrapper.
- Eliminates two prerequisite tasks and one full deferred epic.
- The undo replacement (FR9) becomes free instead of being deferred indefinitely.

**Against the alternative:**

- SQLite triggers are harder to unit-test than application-level code.
- A trigger cannot natively know _which sync source_ (Apple / Gmail / LinkedIn / CSV / Manual) initiated a write — only the SQL. Requires a session variable like `current_setting('app.current_source')` set before each transaction, OR acceptance that source attribution lives in Epic 34's provenance column and the audit log captures only "what changed" without "who".
- Requires amending the existing 2026-04-08 ADR with a revision section.
- Discards the `observations` table as the substrate, leaving its current limited use (relationship events) in place while introducing a parallel `entity_audit_log` table — two log tables instead of one.
- Strategy registry refactor (Epic 36) is _worth doing on its own merits_ even if it's not load-bearing for the audit log; treating it as separate work risks it never happening.

### Open questions before this could be adopted

1. Does SQLite's trigger latency on `UPDATE entities` (with a 16K+ row table) fit within an acceptable budget? Needs measurement.
2. Can the application reliably set a session variable before every transaction so the trigger can capture source attribution? If not, the wrapper approach retains a real advantage at the merge boundary.
3. Is duplicating the existing `observations` table with a sibling `entity_audit_log` worth the simpler implementation, or does it muddy the data model?
4. If Epic 36 (strategy registry) is removed from this slice, does it get re-scheduled or quietly dropped? "Separate ADR" must not become "never."
5. How does this interact with the Calendar MVP, which the original ADR positioned as adopting the same observation pattern? A trigger-based audit trail for contacts and an observation pattern for calendar would diverge the two slices.

### Decision required

Before story creation begins, someone (Olivier or a designated reviewer) should:

1. Read this section cold (i.e., not in the same session it was written)
2. Either adopt the alternative (rewrite ADR + epic list to 2 epics) or explicitly reject it (annotate this section with "Reviewed and rejected on YYYY-MM-DD because \_\_\_")
3. If neither happens within one week, default to the current 5-epic structure and proceed.

This section is **non-blocking** for step 3 (story creation) under the default. Stories will be written against the current 5-epic structure unless this counter-proposal is explicitly adopted.

---

## Epic 34: Visible Provenance on Merged Contacts

A user looking at a merged contact can see, for every field, which source the value came from and when. Pre-audit entities are clearly marked so the migration discontinuity doesn't confuse anyone.

### Story 34.1: Persist Field Provenance from Merge

As a PersonalFLOW maintainer,
I want `GoldenRecordBuilder` to persist the `fieldSources` and `fieldConfidence` it already computes in memory,
So that every field on a merged contact has a queryable record of where its value came from, without re-running the merge.

**Acceptance Criteria:**

**Given** a new SQLite migration `entity_field_provenance(entity_id TEXT NOT NULL, field TEXT NOT NULL, source TEXT NOT NULL, confidence REAL NOT NULL, set_at INTEGER NOT NULL, PRIMARY KEY(entity_id, field))` exists with a foreign key on `entity_id` referencing `entities(id)` ON DELETE CASCADE
**When** `npm run migration:up` is executed against a fresh dev DB
**Then** the table is created and the migration is recorded as applied

**Given** `GoldenRecordBuilder.build` runs as part of a contact merge in `EntityMergeService`
**When** the merge produces a `MergeResult` containing non-empty `fieldSources` and `fieldConfidence`
**Then** one row per field is upserted into `entity_field_provenance` keyed on `(entity_id, field)`, in the same SQL transaction as the merge's entity write, replacing any prior provenance for those fields

**Given** a field provenance row is upserted
**When** the upsert completes
**Then** `set_at` is set to `Date.now()` and `source` is one of the existing `MergeSource` literals (`apple_contacts`, `gmail`, `linkedin`, `csv`, `manual`, `import`, `api`, `sync`)

**Given** an existing entity is deleted via the standard cascade path
**When** the entity row is removed
**Then** all its `entity_field_provenance` rows are removed by the foreign key cascade

**Given** the field-provenance write fails (e.g. constraint violation)
**When** the merge transaction is committed
**Then** the entire merge transaction rolls back — no partial state where the entity is updated but provenance is missing

**Given** unit tests for the provenance persistence
**When** the test suite runs
**Then** there is at least one test for each of: single-source merge, two-source conflict where source priority decides, cascade delete cleanup, transaction rollback on provenance write failure

**Requirements covered:** FR1, NFR4

### Story 34.2: Show Source Badge in Merge Field Comparison UI

As a PersonalFLOW user reviewing a merged contact,
I want to see, for every field, which source the value came from and when it was set,
So that I can answer "why does this title say X?" without re-running the merge or guessing.

**Acceptance Criteria:**

**Given** a merged contact with `entity_field_provenance` rows for at least one field
**When** I open the contact in the Merge Field Comparison UI (`src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison.tsx`)
**Then** each field with provenance shows a small source badge displaying the source name (e.g. "LinkedIn") and a tooltip on hover with the `set_at` timestamp formatted via the existing date utility

**Given** the badge component is rendered
**When** I inspect it visually
**Then** it uses existing color and typography tokens from `tailwind.css` / `globals.css` — no new design tokens are introduced

**Given** the contact provenance data is fetched
**When** the component mounts
**Then** the data is retrieved through a new IPC channel `kg:provenance:getByEntity` that follows the existing factory-pattern handler convention in `src/electron/handlers/migrated/`

**Given** the badge is keyboard-focusable and screen-reader accessible
**When** a screen reader navigates to it
**Then** the announced text matches the format `Source: {source_name}, set on {timestamp}`

**Given** the user is using i18n
**When** the badge text or tooltip is rendered
**Then** all strings use translation keys via `useTranslation()` — no hardcoded literals

**Given** integration tests for the IPC channel
**When** the test suite runs
**Then** there is a test that fetches provenance for an entity with mixed-source fields and asserts the response shape `{ field: string, source: string, confidence: number, set_at: number }[]`

**Requirements covered:** FR2, UX-DR1, NFR4

### Story 34.3: Honest Empty State for Pre-Audit Entities

As a PersonalFLOW user looking at a contact that existed before provenance shipped,
I want the UI to clearly tell me "no provenance was recorded for this contact" instead of showing a missing badge or an empty pill,
So that I don't assume something is broken or that the contact has no history.

**Acceptance Criteria:**

**Given** a contact with no rows in `entity_field_provenance` for any field
**When** I open it in the Merge Field Comparison UI
**Then** every field displays a single "Imported before provenance log" pre-audit marker using a muted/secondary visual treatment from existing tokens, instead of a per-field source badge

**Given** a contact that has provenance rows for some fields but not others
**When** I open it
**Then** fields with provenance show their source badge and fields without show the pre-audit marker — never an empty or broken pill

**Given** the pre-audit marker is rendered
**When** a screen reader navigates to it
**Then** the announced text matches `No source recorded — entity predates provenance log` via translation key

**Given** unit tests for the UI component
**When** the test suite runs
**Then** there is a test for each of: all-fields-have-provenance, no-fields-have-provenance, and mixed case

**Requirements covered:** UX-DR2, UX-DR3

---

## Epic 35: Universal Audit Log for Contact Changes

Every change to any contact field — sync, merge, manual edit, or import — leaves a queryable trail in the `observations` table. An operator can answer "what changed on this contact, when, and from which source?" with one query. Unlocks future replay-based undo and dedup re-runs.

### Story 35.1: Call-Site Inventory & Latency Baseline for Entity Writes

As a PersonalFLOW maintainer planning the observation-emission wrapper,
I want a complete inventory of every code path that writes to `entities.properties` and a measured baseline latency for `EntityLifecycleService.update` on a real-size DB,
So that I can correctly scope Story 35.2 and set a defensible NFR1 budget before touching production code.

**Acceptance Criteria:**

**Given** a clean working directory at the `feature/epic-35-audit-log` branch
**When** a maintainer runs `rg -n "UPDATE entities SET" src/`, `rg -n "properties\s*=" src/repositories src/services`, and `rg -n "entities\.properties" src/`
**Then** the union of matches is captured in a new doc at `.scratch/2026-04-XX-entity-write-callsite-inventory.md` with one row per match: `file:line | enclosing function | called-by chain (top 2 levels) | expected to emit observation? (Y/N)`

**Given** the call-site inventory doc
**When** every row is classified Y or N
**Then** the "N" rows have a one-line justification (e.g. "test fixture", "migration script", "read-only projection")

**Given** a dev DB seeded to ≥ 16,000 entities (use `npm run seed:large` or equivalent; create the script as part of this story if missing)
**When** a benchmark harness invokes `EntityLifecycleService.update` 1,000 times on randomly sampled entities, measuring p50/p95/p99 wall-clock latency
**Then** the results are captured in the inventory doc with the columns `p50_ms`, `p95_ms`, `p99_ms`, `sample_size`, `db_entity_count`

**Given** the measured baseline
**When** the maintainer proposes an NFR1 budget
**Then** the budget is written to the inventory doc as `NFR1 budget = <N> ms p95` with a one-sentence rationale (e.g. "2× baseline p95 allows one extra write + transaction overhead without degrading sync throughput")

**Given** the inventory doc and the NFR1 budget
**When** Story 35.2 is opened
**Then** it links to this doc and cites the budget number

**Requirements covered:** FR4, NFR1 (budget-setting), NFR7 (baseline)

### Story 35.2: Emit Observations on Entity Property Writes

As a PersonalFLOW operator,
I want every change to a contact's properties to leave a row in the `observations` table, in the same transaction as the entity write,
So that I have a complete audit trail and no write path can silently bypass the log.

**Acceptance Criteria:**

**Given** the call-site inventory from Story 35.1 lists all "Y" write paths
**When** Story 35.2 implementation begins
**Then** every "Y" call site is rerouted through a new `writeEntityWithAudit(entityId, changes, source, txn)` helper that takes the active transaction as a parameter (no new transactions opened)

**Given** a call to `writeEntityWithAudit` changes N fields on an entity
**When** the call returns successfully
**Then** exactly N rows are inserted into `observations` with `observer_type = 'system'`, `observation_type = 'field_update'`, `source = <passed source>`, and `data` containing `{ field, old_value, new_value }`

**Given** the helper is called inside a SQL transaction
**When** either the entity `UPDATE` or any observation `INSERT` fails
**Then** the entire transaction rolls back and neither the entity nor any observation row is persisted

**Given** an index `idx_observations_entity_observed` on `observations(entity_id, observed_at)` does not yet exist
**When** the story's migration is applied
**Then** the index exists and subsequent `SELECT * FROM observations WHERE entity_id = ? ORDER BY observed_at DESC` queries use it (verifiable via `EXPLAIN QUERY PLAN`)

**Given** the NFR1 budget from Story 35.1
**When** the wrapper is benchmarked with the same 1,000-call harness
**Then** the p95 latency is ≤ the budget; if it exceeds, the story is blocked and the maintainer escalates rather than merging

**Given** a fresh-start backfill policy
**When** Story 35.2 ships
**Then** existing entities have no backfilled observations — the log begins at the migration timestamp (consistent with the ADR's "fresh start" default)

**Given** unit tests for `writeEntityWithAudit`
**When** the test suite runs
**Then** there are tests for: single-field change emits one observation, multi-field change emits N observations, no-op change emits zero observations, transaction rollback on observation insert failure, and transaction rollback on entity update failure after observations are queued

**Requirements covered:** FR3, FR4, NFR1, NFR2, NFR4

### Story 35.3: Observability for Entity Write Latency

As a PersonalFLOW operator running the app in production,
I want write latency for `EntityLifecycleService.update` to be visible in the existing logging pipeline,
So that I can verify the NFR1 budget is holding after Story 35.2 ships and spot regressions.

**Acceptance Criteria:**

**Given** the existing logger infrastructure at `src/utils/logger.ts`
**When** `writeEntityWithAudit` runs
**Then** it emits a `debug`-level log entry `{ op: 'writeEntityWithAudit', entity_id, field_count, duration_ms }` on every successful call

**Given** the log entry is emitted
**When** `duration_ms` exceeds the NFR1 budget
**Then** the log level is upgraded to `warn` and the entry includes `{ budget_ms, overrun_ms }`

**Given** a developer wants to verify the NFR1 budget is holding
**When** they query recent logs or tail a dev session
**Then** they can compute p50/p95 from the emitted `duration_ms` values without needing a separate profiling run

**Given** unit tests for the logging instrumentation
**When** the test suite runs
**Then** there is a test that simulates a slow call and asserts the `warn`-level log is emitted with the correct overrun field

**Requirements covered:** NFR7

### Story 35.4: Observation Storage Growth Guard

As a PersonalFLOW operator,
I want the `observations` table size to be measurable and bounded relative to total DB size,
So that NFR3 (≤ 10% of DB after 12 months) can be verified and the ADR's re-open trigger is automatically detected.

**Acceptance Criteria:**

**Given** a new admin-facing IPC handler `kg:system:storageStats` under `src/electron/handlers/migrated/`
**When** called
**Then** it returns `{ total_db_bytes: number, observations_bytes: number, observations_ratio: number, observations_row_count: number }` computed from SQLite's `dbstat` virtual table (or `pragma page_count * page_size` fallback for the DB total)

**Given** the handler is registered
**When** a maintainer calls it via DevTools console `await window.kg.system.storageStats()`
**Then** it returns a valid result object with numeric fields

**Given** `observations_ratio > 0.10`
**When** the handler is called
**Then** the response also includes `{ warning: 'NFR3_BREACH', message: 'Observations exceed 10% of DB size — ADR should be re-opened per decision matrix' }`

**Given** the handler exists
**When** a future settings page or admin panel needs the data
**Then** it can consume the handler directly — this story does not add any UI, only the data access point

**Given** unit tests for the handler
**When** the test suite runs
**Then** there are tests for each of: normal case (ratio < 10%), breach case (ratio > 10% with warning present), and empty observations table

**Requirements covered:** NFR3

---

## Epic 36: Field-Strategy Registry Refactor

When two sources disagree on a field, the rule that decides who wins is one place in the codebase, named after what it does (`single` / `multi` / `manual`), and unit-tested per strategy. A maintainer changing how `emails` merge does it in one file, not by tracing through 447 lines of `GoldenRecordBuilder`.

### Story 36.1: Define Field-Strategy Registry & Three Built-in Strategies

As a PersonalFLOW maintainer,
I want a field-strategy registry with three built-in strategies (`single`, `multi`, `manual`),
So that merge logic has a single dispatch point and adding or changing a strategy is a one-file change.

**Acceptance Criteria:**

**Given** a new module `src/services/kg/workflows/deduplication/merge/strategies/` exists
**When** the story ships
**Then** it contains: `FieldStrategy.types.ts`, `SingleValueStrategy.ts`, `MultiValueStrategy.ts`, `ManualResolveStrategy.ts`, `FieldStrategyRegistry.ts`, and an `index.ts` barrel

**Given** the `FieldStrategy` interface
**When** implemented by a concrete strategy
**Then** it exposes exactly: `name: 'single' | 'multi' | 'manual'` and `merge(candidates: FieldCandidate[]): MergeOutcome`, where `FieldCandidate = { value, source, observedAt, confidence }` and `MergeOutcome = { winner: FieldCandidate | null, runners_up: FieldCandidate[], needs_manual: boolean }`

**Given** `SingleValueStrategy.merge` is called with N candidates
**When** it picks a winner
**Then** it applies the existing `GoldenRecordBuilder` rules: source priority (`manual > import > api > sync`) → recency (newer `observedAt` wins) → completeness (non-null wins), producing the same output as the current inline logic for the same inputs

**Given** `MultiValueStrategy.merge` is called with N candidates
**When** it returns
**Then** `winner` is null and `runners_up` contains the de-duplicated union of all candidate values keyed by `(value, source)` — every source contribution is preserved

**Given** `ManualResolveStrategy.merge` is called with 2+ candidates that disagree
**When** it returns
**Then** `needs_manual` is `true`, `winner` is null, and `runners_up` contains all candidates in source-priority order

**Given** `ManualResolveStrategy.merge` is called with 1 candidate or with N candidates that all agree
**When** it returns
**Then** `needs_manual` is `false` and `winner` is set

**Given** a `FieldStrategyRegistry` instance
**When** `.resolve(fieldName)` is called
**Then** it returns the strategy mapped to that field from a static lookup table: `first_name/last_name/birthday/title/company → single`, `emails/phones/tags/urls → multi`, `bio/notes → manual`, unknown fields default to `single`

**Given** unit tests for each of the three strategies
**When** the test suite runs
**Then** each strategy has tests for: single-source case, two-source agreement case, two-source conflict case, missing-value case

**Requirements covered:** FR5, NFR6

### Story 36.2: Refactor GoldenRecordBuilder to Dispatch Through Registry

As a PersonalFLOW maintainer,
I want `GoldenRecordBuilder.build` to dispatch every per-field merge decision through the `FieldStrategyRegistry`,
So that the 447-line `GoldenRecordBuilder` becomes a thin orchestrator and changing a merge rule is a one-file change instead of a trace through inline branches.

**Acceptance Criteria:**

**Given** `GoldenRecordBuilder.build` is called with a set of merge candidates
**When** it decides each field's winner
**Then** it calls `registry.resolve(fieldName).merge(candidates)` instead of using inline source-priority/recency/completeness logic

**Given** a `MergeOutcome` with `needs_manual: true`
**When** `GoldenRecordBuilder` processes it
**Then** the field is flagged in the `MergeResult` (extend the existing type with `unresolvedFields: Array<{ field: string, candidates: FieldCandidate[] }>`) so downstream consumers can surface it

**Given** the pre-existing `GoldenRecordBuilder` test suite
**When** run against the refactored implementation
**Then** every existing test passes without modification for `single` and `multi` strategy fields

**Given** a new end-to-end test that merges two entities with mixed single/multi/manual field conflicts
**When** the test runs
**Then** `unresolvedFields` is populated for every `manual` field with a real conflict and empty for all other fields

**Given** the refactor is complete
**When** a maintainer runs `wc -l src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts`
**Then** the file is meaningfully shorter than its starting 447 lines (target: < 200 lines; smoke check that dispatch actually replaced inline logic)

**Given** no production read path depends on `GoldenRecordBuilder` being synchronous
**When** the refactor lands
**Then** the method signature is unchanged (still returns `MergeResult` synchronously) — no caller is forced to update

**Requirements covered:** FR6, NFR4

### Story 36.3: Lock Down Strategy Behavior with Golden-Master Tests

As a PersonalFLOW maintainer,
I want a golden-master test suite that captures the current merge behavior as fixtures,
So that future changes to the strategy registry cannot silently alter merge semantics without a failing test.

**Acceptance Criteria:**

**Given** a new test fixture directory at `tests/fixtures/merge-golden-master/`
**When** the fixtures are generated
**Then** each fixture file is a JSON document with `{ candidates: FieldCandidate[], fieldName: string, expectedOutcome: MergeOutcome }` and there are at least 15 fixtures covering: all three strategies, every source priority pair, recency tiebreakers, completeness tiebreakers, single-candidate inputs, empty inputs, and any known-production-bug regression cases from git history

**Given** the golden-master test file
**When** the test suite runs
**Then** it loads every fixture, runs it through the registry, and asserts deep equality with `expectedOutcome`

**Given** a fixture's expected outcome changes
**When** a maintainer updates it
**Then** the update is a visible, reviewable diff in git — not hidden behind dynamic generation

**Given** the golden-master tests exist
**When** a future PR changes any strategy
**Then** any semantic change fails at least one fixture, forcing an explicit decision to update the fixture

**Given** the test suite is run as part of CI
**When** the golden-master tests execute
**Then** they complete in < 500ms total (pure-function tests with no I/O)

**Requirements covered:** NFR6

### Story 36.4: Manual-Resolve UI for Conflicting Fields

As a PersonalFLOW user merging two contacts where `bio` or `notes` differ in ways the system can't auto-resolve,
I want to see both candidate values side-by-side and pick one (or edit a combined value),
So that no free-form text content is ever silently discarded during a merge.

**Acceptance Criteria:**

**Given** a merge produces a `MergeResult` with a non-empty `unresolvedFields` array
**When** the Merge Field Comparison UI (`src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison.tsx`) renders
**Then** each unresolved field displays both candidate values in a side-by-side panel with radio buttons to select which to keep, plus an "Edit combined" affordance opening a textarea seeded with both values joined by a separator

**Given** the user selects a candidate or submits an edited combined value
**When** they confirm the merge
**Then** the chosen value is written to the entity and a provenance row is upserted to `entity_field_provenance` with `source = 'manual'` and `set_at = Date.now()` (consistent with Story 34.1)

**Given** the user has not resolved every field in `unresolvedFields`
**When** they click the confirm button
**Then** the button is disabled and a clear inline message lists which fields still need resolution (via translation keys)

**Given** the merge is confirmed with manual resolutions
**When** an observation is emitted for the merge (per Epic 35)
**Then** the observation for each manually-resolved field carries `source = 'manual'` — not the original source of either candidate

**Given** the UI is keyboard-accessible
**When** a user navigates with Tab and selects candidates with Space
**Then** focus moves through unresolved fields in document order and the selected radio is announced by the screen reader

**Given** the UI uses i18n
**When** any user-facing string is rendered
**Then** it comes from a translation key via `useTranslation()` — no hardcoded literals

**Given** unit and integration tests for the manual-resolve flow
**When** the test suite runs
**Then** there are tests for: (a) rendering with one unresolved field, (b) rendering with multiple unresolved fields, (c) confirm button disabled until all resolved, (d) selecting a candidate writes the correct provenance row, (e) editing a combined value writes `source = 'manual'`, (f) keyboard navigation

**Requirements covered:** FR6 (UI side of the `needs_manual` signal from Story 36.2), UX-DR1 (source badge for manually-resolved fields shows `Manual`)
**Depends on:** Story 34.1 (provenance persistence) and Story 36.2 (`unresolvedFields` in `MergeResult`). Without either, this story cannot ship.

---

## Epic 37: Offline Rebuild & Forensics Tool

Given an entity ID, an offline admin command walks that entity's observation history through the strategy registry and produces a rebuilt entity that can be diffed against the live cache. Used for forensics ("did this contact actually get edited last Tuesday?"), dedup re-runs, and recovery from cache corruption.

### Story 37.1: Build EntityRebuildService with Divergence Report

As a PersonalFLOW maintainer debugging a suspicious contact,
I want a pure function that takes an entity ID and returns a rebuilt entity plus a divergence report against the live cache,
So that I can answer "did this contact actually get edited last Tuesday?" and "does the entity cache match what the audit log says?" without running a full dedup re-pass.

**Acceptance Criteria:**

**Given** a new module at `src/services/kg/workflows/rebuild/EntityRebuildService.ts`
**When** the story ships
**Then** it exports a class `EntityRebuildService` with a method `rebuild(entityId: string): Promise<RebuildResult>` and no constructor dependencies beyond repositories and the `FieldStrategyRegistry` from Epic 36

**Given** the type `RebuildResult = { entityId: string, rebuiltEntity: Partial<Entity>, liveEntity: Partial<Entity>, divergences: Array<{ field: string, live: unknown, rebuilt: unknown, reason: string }>, observationCount: number, walkedFrom: number, walkedTo: number }`
**When** `rebuild` returns
**Then** the result conforms exactly to this shape

**Given** an entity with N observations in `observations` for the given entity_id
**When** `rebuild(entityId)` is called
**Then** it fetches all observations ordered by `observed_at ASC`, groups them by field, and feeds each field's observation sequence into `FieldStrategyRegistry.resolve(field).merge(candidates)` to produce the rebuilt value

**Given** an entity with no observations (pre-audit entity per Story 34.3)
**When** `rebuild(entityId)` is called
**Then** `rebuiltEntity` is empty, `observationCount` is 0, and `divergences` contains one row per live field with `reason: 'no_observations_for_field — entity predates audit log'`

**Given** a rebuilt field value differs from the live cache value
**When** the divergence is recorded
**Then** `reason` is one of `value_mismatch`, `live_missing`, `rebuilt_missing`, `no_observations_for_field`, or `strategy_needs_manual`

**Given** `rebuild` runs against an entity with 10,000 observations
**When** the call completes
**Then** it does so in < 500ms on the dev DB (smoke check — forensics tooling, not hot path)

**Given** Story 37.1 ships before Story 37.2
**When** a maintainer wants to test the function
**Then** they can invoke it directly from a unit test without needing IPC or the running Electron app

**Given** unit tests for `EntityRebuildService.rebuild`
**When** the test suite runs
**Then** there are tests for each of: entity with observations matching live cache (zero divergences), entity with observations diverging from live cache (divergences reported per field), entity with no observations (pre-audit case), entity not found (error case), entity with multi-value field observations correctly reconstructing the set, and entity with a `needs_manual` field correctly reporting `strategy_needs_manual`

**Requirements covered:** FR7, FR8, NFR5
**Depends on:** Story 36.1 (FieldStrategyRegistry must exist)

### Story 37.2: Expose Rebuild & Diff via Admin IPC Handler

As a PersonalFLOW maintainer running the app in dev mode,
I want to invoke `EntityRebuildService.rebuild` from DevTools console via an IPC call,
So that I can diagnose a suspicious contact without writing a one-off script or restarting the app.

**Acceptance Criteria:**

**Given** a new IPC handler file under `src/electron/handlers/migrated/` following the factory pattern
**When** the handler is registered
**Then** it exposes channel `kg:system:rebuildEntity` accepting `{ entityId: string }` and returning the full `RebuildResult` shape from Story 37.1

**Given** the handler exists
**When** a maintainer calls it from DevTools console as `await window.kg.system.rebuildEntity({ entityId: 'some-id' })`
**Then** it returns a valid `RebuildResult` object

**Given** the handler is called with an invalid or non-existent entity_id
**When** the service throws
**Then** the handler returns a well-formed error via the existing `ServiceResult` pattern (not an unhandled exception in the main process)

**Given** the handler is NOT invoked during normal entity reads, listings, searches, merges, or syncs
**When** the full unit + integration test suite runs
**Then** no non-admin code path imports or calls `EntityRebuildService` (verifiable via a dependency-graph test or grep check in CI)

**Given** the handler exists but the app has no UI surface for it
**When** a non-developer user interacts with the app
**Then** they cannot reach the rebuild command from any menu, button, or keyboard shortcut — it is DevTools-console-only in this story

**Given** integration tests for the handler
**When** the test suite runs
**Then** there are tests for each of: valid entity returns RebuildResult, invalid entity returns ServiceResult error, and handler registration (the channel exists and is callable)

**Requirements covered:** FR7, FR8, NFR5
**Depends on:** Story 37.1

---

## Epic 38: (Deferred) Replay-Based Merge Undo

**Status:** Deferred placeholder. No stories in this iteration.

**Trigger condition to open this epic:** Epic 35 has been in production for ≥ 4 weeks AND no NFR1/NFR2/NFR3 violations have been observed AND a stakeholder has explicitly requested replacing snapshot-based undo.

**When opened, the epic will decompose FR9 into stories covering:**

- A `materializePastEntity(entityId, beforeObservationId)` function that walks the audit log _up to but not including_ a given merge's observations and produces the pre-merge entity state
- A refactor of the existing merge-undo IPC handler to call `materializePastEntity` instead of reading from `ContactSnapshotRepository`
- Deprecation and eventual removal of `ContactSnapshotRepository` and its associated migration-history snapshot column
- Migration tooling to drain any in-flight snapshot-based undo records before the new path takes over

**Not in scope yet:** Writing those stories. This epic exists in the doc solely to prevent FR9 from being silently forgotten. See the "First-Principles Alternative Considered" section above for a competing proposal that would fold this work into Epic 35 instead of deferring it.

**Requirements covered (when opened):** FR9
