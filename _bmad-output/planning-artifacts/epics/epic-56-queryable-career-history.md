---
epicNumber: 56
title: 'Queryable Career History'
status: 'done'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 56: Queryable Career History

"Where did Jane work in 2024?" answered from indexed relation temporality via an asOf(date) API; dead temporal columns resolved by ADR; career history backfilled from rich-profile extraction. (Issue #572; FR-AR39–40, 48; FR-AR48 depends on Epic 51.)

### Story 56.1: Temporal Columns Decided and Enforced

As a maintainer,
I want the schema to contain no temporal columns that nothing writes,
So that the data model tells the truth about what it tracks.

**Acceptance Criteria:**

**Given** entity `valid_from`/`valid_to` are never written (`EntityCRUDRepository.ts:47-71, :232`)
**When** this story ships
**Then** an ADR records the decision — recommended: drop the dead entity columns (honest tombstone model) and promote `works_at` `start_date`/`end_date` to indexed relation columns or indexed generated columns (FR-AR39)
**And** the schema change ships as a reversible migration; existing `works_at` JSON dates migrate into the indexed representation
**And** an architecture test (or documented exception list) enforces "no column no code writes" going forward

### Story 56.2: asOf(date) Employment Queries

As a networker,
I want to ask "where did Jane work in 2024" or "who did I know at Google in 2023",
So that my graph answers questions about the past, not just the present.

**Acceptance Criteria:**

**Given** the indexed temporality from 56.1
**When** `RelationshipServiceFacade.asOf(date)` queries run (employer-of-contact-as-of, contacts-at-company-during-period)
**Then** results are correct across LinkedIn-diff job rotations (verified with a rotated fixture) (FR-AR40)
**And** EXPLAIN QUERY PLAN shows index usage — no full-table JSON extraction (NFR-AR5)
**And** the query is exposed over IPC (contract snapshot updated) and consumed by the contact-detail career timeline

### Story 56.3: Career-History Backfill from Extracted Experiences

As a user enriching a contact from LinkedIn,
I want their whole career history to land in the graph,
So that asOf() has years of history from the very first capture.

**Acceptance Criteria:**

**Given** a rich-profile extraction (Epic 51) returning `experiences[]` with companies, titles, and dates
**When** the user applies the enrichment
**Then** past positions create dated historical `works_at` relations (ended, with `start_date`/`end_date`), deduplicated against existing relations by company + overlapping period (FR-AR48)
**And** each backfilled relation carries provenance (`source: linkedin_enrichment`, confidence)
**And** conflicting overlaps (extraction says X, graph says Y for the same period) queue in the unified Review Inbox (UX-DR7) rather than overwrite
**And** re-applying the same enrichment is idempotent
