---
epicNumber: 58
title: 'Repo Truth — Context Hygiene (sequenced first)'
status: 'done'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 58: Repo Truth — Context Hygiene (sequenced first)

No artifact in the repo lies to humans or AI agents. Agent-context safety for the whole program — executed before Epics 50–57 (ADR-E3). (Issue #573; FR-AR41–42.)

### Story 58.1: Remove the Artifacts That Lie

As a maintainer whose implementation work is agent-driven,
I want no repo artifact describing a system that doesn't exist,
So that neither humans nor AI agents build on misinformation.

**Acceptance Criteria:**

**Given** `knowledge-graph-schema.sql` (describes a schema the app never ran), `src/prompts/*.yaml` + `PromptLoader` (zero importers), and the three 2025-11 root debt docs
**When** this story ships
**Then** the schema file is deleted or regenerated from live migrations with a generation header; the prompt YAML + loader are deleted (or wired to live services — decision documented); each debt doc gains a prominent `> HISTORICAL (2025-11) — do not cite as current` banner (FR-AR41)
**And** grep confirms no remaining reference to the deleted artifacts

### Story 58.2: Trust Map + Root Sweep

As a maintainer,
I want CLAUDE.md to tell agents what to trust and the repo root to stop shedding debris,
So that every AI session starts from truth.

**Acceptance Criteria:**

**Given** CLAUDE.md's stale counts and the root-level debris (3.6 MB `lint-unused-vars.json`, lint/test outputs, `emergency-patch.js`, one-off `test-*.js`, orphaned `eslint.config.mjs`, ~12 stray images)
**When** this story ships
**Then** CLAUDE.md contains the source-of-truth map (schema → migrations; live prompts → inline locations; dedup thresholds → config; merge semantics → value-decider module) and directory pointers replace rot-prone counts (FR-AR42)
**And** the debris is deleted (or relocated under `assets/`/`docs/` where genuinely used) and `.gitignore` gains patterns preventing recurrence
**And** `npm run typecheck && npm run lint` still pass (nothing deleted was live)
