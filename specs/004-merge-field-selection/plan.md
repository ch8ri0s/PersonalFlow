# Implementation Plan: Merge Field Selection

**Branch**: `004-merge-field-selection` | **Date**: 2025-12-07 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/004-merge-field-selection/spec.md`

## Summary

Enhance the merge screen to support N-way merging with granular field selection: single-selection for identity fields (first_name, last_name, company) and multi-selection for linked entities (emails, phones). The representative contact's ID is preserved, non-selected entries are deleted, and a real-time preview shows the merged result before confirmation.

## Technical Context

**Language/Version**: TypeScript 5.9+ (strict mode enabled)
**Primary Dependencies**: React 18, Electron 32, better-sqlite3-multiple-ciphers, Zod, shadcn/ui
**Storage**: SQLite via Knowledge Graph schema (entities, relations, observations) + workflow tables (duplicate_groups, merge_history, contact_snapshots)
**Testing**: Vitest (unit), Vitest + real SQLite (integration), Playwright (E2E)
**Target Platform**: Desktop (macOS, Windows, Linux) via Electron
**Project Type**: Electron (main process services + renderer React UI)
**Performance Goals**: Merge preview updates <100ms, merge execution <2 seconds for groups with 10+ emails/phones
**Constraints**: Atomic merge operations, data integrity (no orphaned relations), memory-efficient for large relation counts
**Scale/Scope**: Support merging groups of 2-20 contacts with up to 50 combined emails/phones

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Knowledge Graph First**: ✅ Contacts, emails, phones stored as KG entities with relations. Merge updates entities and relations.
**Privacy by Design**: ✅ All data local, no cloud sync for merge operations.
**Repository Pattern**: ✅ Uses EntityRepository, RelationRepository via existing services. No direct SQL.
**SOLID Principles**: ✅ Existing MergeOperationsService, MergeValidationService pattern. New logic extends existing focused services.
**Test-First Development**: ✅ Integration tests planned for merge operations with real SQLite.
**Type Safety**: ✅ TypeScript strict mode. Zod schemas for IPC (merge:execute, merge:preview).
**Security First**: ✅ Input validation via Zod. No PII logging in merge operations.
**Local-First AI**: ✅ N/A - No AI in this feature (deduplication detection is separate).

**Violations Requiring Justification**: None

## Project Structure

### Documentation (this feature)

```text
specs/004-merge-field-selection/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
└── tasks.md             # Phase 2 output (via /speckit.tasks)
```

### Source Code (repository root)

```text
# Backend (Electron main process)
src/
├── services/kg/workflows/
│   ├── EntityMergeService.ts           # Extend for N-way merge with field selections
│   └── merge/
│       ├── MergeOperationsService.ts   # Extend property merge logic
│       └── MergeFieldSelectionService.ts # NEW: Field selection logic
├── electron/handlers/migrated/
│   └── mergeHandlers.ts                # Update merge:execute, merge:preview contracts
└── types/
    └── merge.ts                        # NEW: MergeFieldSelection types

# Frontend (Electron renderer)
src/renderer/src/
├── components/DuplicateManagement/
│   ├── SideBySideComparisonView.tsx    # Major update: N-way field selection UI
│   ├── MergePreviewPanel.tsx           # Update for dynamic preview
│   └── components/
│       ├── FieldSelectionPanel.tsx     # NEW: Single/multi-select field UI
│       ├── EmailPhoneSelector.tsx      # NEW: Multi-select for emails/phones
│       └── ComparisonTable.tsx         # Update for N candidates
├── hooks/mergeOperations/
│   ├── useMergeFieldSelection.ts       # NEW: Field selection state management
│   └── useMergePreview.ts              # Update for real-time preview
└── ipc/operations/
    └── mergeOperations.ts              # Update IPC contracts

# Tests
tests/
├── unit/services/kg/workflows/
│   └── MergeFieldSelectionService.test.ts  # NEW
├── integration/
│   └── merge-field-selection.integration.test.ts  # NEW
└── e2e/
    └── merge-field-selection.electron.test.ts     # NEW
```

**Structure Decision**: Follows existing PersonalFlow Electron architecture with main process services and renderer React components. New functionality extends existing merge service architecture.

## Complexity Tracking

> No violations - all checks pass.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| N/A | N/A | N/A |

---

## Phase 0: Research

### Research Tasks

1. **Existing Merge Architecture**: Understand current EntityMergeService, MergeOperationsService patterns
2. **Email/Phone Relation Handling**: How transferEntityRelations() currently works
3. **UI Component Patterns**: Existing selection patterns in shadcn/ui components
4. **De-duplication Logic**: How to efficiently de-duplicate values across N candidates

### Research Findings

See [research.md](./research.md) for complete findings.

---

## Phase 1: Design

### Data Model

See [data-model.md](./data-model.md) for entity definitions and relationships.

### API Contracts

See [contracts/](./contracts/) for IPC handler schemas.

### Quickstart

See [quickstart.md](./quickstart.md) for implementation guide.
