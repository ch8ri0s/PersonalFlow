---
epicNumber: 59
title: 'LinkedIn DMA Connector (EEA/CH)'
status: 'done'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 59: LinkedIn DMA Connector (EEA/CH)

Swiss/EEA users get the industry's first compliant LinkedIn freshness pipeline: yearly consent, connection snapshots via LinkedIn's official Member Data Portability API, diffed locally into job-change events. (Added during elicitation; FR-AR49–51; depends on Epic 52 foundations.)

### Story 59.1: Validation Spike + Consent Flow

As a Swiss/EEA user,
I want to grant PersonalFLOW consented access to my own LinkedIn data,
So that my connections stay fresh through an official, compliant channel.

**Acceptance Criteria:**

**Given** a time-boxed validation spike (Epic 47 precedent)
**When** it completes
**Then** self-serve access to the "Member Data Portability API (3rd Party)" product is confirmed with a working token against `memberSnapshotData`, and findings (quotas, field coverage, approval friction) are documented before further stories are built (FR-AR49)
**Given** the spike passes and a user connects LinkedIn from Settings
**When** OAuth runs
**Then** the `r_dma_portability_3rd_party` scope is requested with the consent date stored; expiry (≤1 year) is surfaced ahead of time with a guided re-consent flow
**And** the feature is geo-gated (EEA/CH) with an honest explanation elsewhere, clearly labeled as an opt-in cloud connection (NFR-AR1); disconnect revokes tokens and offers source-record deletion

### Story 59.2: Connections Snapshot into Source Records

As a connected user,
I want my LinkedIn connections (with company and position) pulled on demand,
So that my graph has an authoritative, consented LinkedIn baseline.

**Acceptance Criteria:**

**Given** a valid token
**When** a snapshot pull runs
**Then** `GET /rest/memberSnapshotData?q=criteria&domain=CONNECTIONS` is paginated to completion with quota-aware backoff and the correct `LinkedIn-Version` header (FR-AR50)
**And** each connection lands as a `linkedin_api` source record via the raw layer (52.1) — a distinct source from extension captures — flowing through the 52.3 matcher for aggregation
**And** re-pulling is idempotent (no duplicate source records)
**And** the job-change diff (59.3) consumes only complete snapshots — an interrupted pull resumes or restarts without corrupting the previous stored snapshot
**And** pull runs are audited (when, how many, quota state), visible in the diagnostics panel where present

### Story 59.3: Snapshot-to-Snapshot Job-Change Diff

As a user,
I want job changes among my connections detected from consecutive snapshots,
So that career moves surface as events I confirm — the compliant UserGems mechanic.

**Acceptance Criteria:**

**Given** a new snapshot and the previous one
**When** the diff runs locally
**Then** per-connection company/position changes emit events into the unified Review Inbox (UX-DR7) with evidence (old → new, snapshot dates) — never silent edits (FR-AR51)
**And** accepting an event rotates `works_at` through the standard apply machinery with provenance (`source: linkedin_dma`)
**And** events coalesce with email-domain hints (55.6) for the same contact — one review item, two evidence lines
**And** first-snapshot runs (no previous) emit no change events

### Story 59.4: Cadence + Consent Lifecycle

As a user,
I want snapshots pulled on a sensible schedule with my consent respected,
So that freshness is automatic and never outlives my permission.

**Acceptance Criteria:**

**Given** a connected account
**When** the scheduler runs
**Then** snapshots pull on a configurable cadence (default within 14–30 days), pausable per the standard connector controls (FR-AR51)
**And** an approaching consent expiry (≤1 year) surfaces a re-consent prompt; an expired consent pauses pulls and never errors silently
**And** consent revocation (detected via API auth failure) stops pulls immediately and marks the connector state honestly
