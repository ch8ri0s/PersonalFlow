---
epicNumber: 57
title: 'Capture Health & Diagnostics'
status: 'done'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 57: Capture Health & Diagnostics

Extraction-source telemetry, a diagnostics panel, one DOM extractor — LinkedIn DOM drift becomes visible before users see garbage. (Issue #574; FR-AR43–45; UX-DR5; cross-refs #438.)

### Story 57.1: Extraction-Source Telemetry + Queue-Loss Warnings

As a user relying on LinkedIn capture,
I want the extension to record how each capture was extracted and warn when the queue drops data,
So that silent quality decay becomes impossible.

**Acceptance Criteria:**

**Given** a capture completing in the extension
**When** the payload is built
**Then** it is tagged `extraction_source: voyager | dom | manual-edit`, and local counters accumulate source share + selector-failure rate (FR-AR43) — stored locally, never transmitted (NFR-AR1)
**And** when the offline queue overflows its 100-item cap, the popup shows a visible warning with the dropped count instead of silently discarding (FR-AR45)
**And** the rebuilt bundle passes `extension-bundle-sync.test.ts`

### Story 57.2: Diagnostics Panel

As a user,
I want one place showing capture and sync health,
So that I notice LinkedIn DOM drift before my data quality does.

**Acceptance Criteria:**

**Given** telemetry from 57.1
**When** the diagnostics panel (Settings) renders
**Then** it shows: extraction-source share over the last 50 captures (configurable), selector-failure rate, offline-queue state incl. overflow events, and per-connector sync health where available (last sync, token state, pending conflicts — from 53.6, rendered defensively if absent) (UX-DR5)
**And** a DOM-fallback share spike is visually flagged as "LinkedIn may have changed — captures may degrade"
**And** i18n + a11y checklists pass (NFR-AR6)

### Story 57.3: One LinkedIn DOM Extractor

As a maintainer,
I want a single selector surface for LinkedIn parsing,
So that DOM drift has one place to break and one place to fix.

**Acceptance Criteria:**

**Given** the shared `profileExtractor` and the older Cheerio-based `LinkedInParser.ts` (different selector set, no dedicated tests)
**When** this story ships
**Then** `LinkedInParser`'s callers are migrated to the shared extractor and the file is deleted — or both are kept with dedicated fixtures/tests and documented distinct roles (FR-AR44; cross-ref issue #438)
**And** no production code path parses LinkedIn DOM outside the surviving module (architecture test)
