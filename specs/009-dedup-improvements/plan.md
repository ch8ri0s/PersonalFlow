# Implementation Plan: Deduplication System Improvements

**Branch**: `feature/dedup-improvements` | **Date**: 2026-01-21 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/009-dedup-improvements/spec.md`
**Parent Feature**: [008-golden-record-hash](../008-golden-record-hash/spec.md)

## Summary

Address code review findings from the golden record hash-based deduplication system by closing test coverage gaps (75%→100% FR, 60%→100% SC), fixing important code quality issues (SQL safety, atomic updates), and optimizing search integration with hash keys. This is a refinement feature that enhances 008 without modifying core deduplication functionality.

## Technical Context

**Language/Version**: TypeScript 5.9+ (strict mode enabled) - same as 008
**Primary Dependencies**: Vitest (testing), ESLint security plugin (SQL injection detection), better-sqlite3 (SQLite ≥3.38 for json_set)
**Storage**: SQLite via Knowledge Graph schema - extends existing entities.properties.dedupe_keys
**Testing**: Vitest with happy-dom (components), node environment (services/integration)
**Target Platform**: Desktop (macOS, Windows, Linux) via Electron - same as 008
**Project Type**: Electron desktop application - refinement of existing deduplication module
**Performance Goals**: Maintain <100ms hash lookups, improve search performance by ≥30%, test coverage to 100%
**Constraints**: No breaking changes to deduplication API, no performance regression, SQLite ≥3.38 required
**Scale/Scope**: ~51 tasks from 008 + ~15-20 new tasks for improvements (test coverage, code quality, search integration)

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

**Knowledge Graph First**: Does this feature store all data as entities and relationships? ✅

- No new tables - only test files and code quality improvements to existing DedupeKeyService

**Privacy by Design**: Is data stored locally first with optional cloud sync? ✅

- No changes to data storage - purely code quality and testing improvements

**Repository Pattern**: Will services use EntityRepository/RelationRepository instead of direct SQL? ⚠️ (Documented Exception)

- DedupeKeyService maintains direct SQL for performance (same as 008)
- Repository pattern exception is architecturally justified and documented

**SOLID Principles**: Are services focused with single responsibility? Will any exceed 1,000 lines? ✅

- No new services >1000 lines
- Refactoring existing methods for atomicity (json_set)

**Test-First Development**: Are integration tests planned for KG operations? ✅

- This feature IS about adding comprehensive test coverage (primary goal)

**Type Safety**: Will TypeScript strict mode pass? Are Zod schemas defined for IPC? ✅

- Enhancing type safety with type narrowing for queryByArrayKey

**Security First**: Are inputs validated? Is PII handling planned? ✅

- Fixing SQL injection risk via type narrowing
- No new PII handling - same as 008

**Local-First AI**: If AI is used, is it local (Transformers.js) by default? N/A

- No AI components in this feature

**Violations Requiring Justification**: None - ⚠️ Repository pattern exception inherited from 008 and documented

## Project Structure

### Documentation (this feature)

```text
specs/[###-feature]/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

<!--
  ACTION REQUIRED: Replace the placeholder tree below with the concrete layout
  for this feature. Delete unused options and expand the chosen structure with
  real paths (e.g., apps/admin, packages/something). The delivered plan must
  not include Option labels.
-->

```text
# [REMOVE IF UNUSED] Option 1: Single project (DEFAULT)
src/
├── models/
├── services/
├── cli/
└── lib/

tests/
├── contract/
├── integration/
└── unit/

# [REMOVE IF UNUSED] Option 2: Web application (when "frontend" + "backend" detected)
backend/
├── src/
│   ├── models/
│   ├── services/
│   └── api/
└── tests/

frontend/
├── src/
│   ├── components/
│   ├── pages/
│   └── services/
└── tests/

# [REMOVE IF UNUSED] Option 3: Mobile + API (when "iOS/Android" detected)
api/
└── [same as backend above]

ios/ or android/
└── [platform-specific structure: feature modules, UI flows, platform tests]
```

**Structure Decision**: [Document the selected structure and reference the real
directories captured above]

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation                  | Why Needed         | Simpler Alternative Rejected Because |
| -------------------------- | ------------------ | ------------------------------------ |
| [e.g., 4th project]        | [current need]     | [why 3 projects insufficient]        |
| [e.g., Repository pattern] | [specific problem] | [why direct DB access insufficient]  |
