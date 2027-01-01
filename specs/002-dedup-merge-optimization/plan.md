# Implementation Plan: Dedup and Merge Optimization

**Branch**: `002-dedup-merge-optimization` | **Date**: 2025-01-16 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/002-dedup-merge-optimization/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command. See `.specify/templates/commands/plan.md` for the execution workflow.

## Summary

Optimize the existing deduplication and merge system with enhanced AI-powered duplicate detection, side-by-side comparison UI, selective field merging, and batch review capabilities. The feature builds on the existing 6-stage deduplication pipeline (normalization, blocking, similarity, composite scoring, transitive closure, merge strategy) and existing UI components to deliver a complete, production-ready duplicate management experience.

## Technical Context

**Language/Version**: TypeScript 5.9+ (strict mode enabled)
**Primary Dependencies**:

- Backend: better-sqlite3, @xenova/transformers (all-MiniLM-L6-v2), fuzzball (Jaro-Winkler), libphonenumber-js, zod
- Frontend: React 19, @tanstack/react-virtual, @tanstack/react-table, framer-motion, shadcn/ui (radix-ui), zustand
  **Storage**: SQLite via better-sqlite3-multiple-ciphers with Knowledge Graph schema (entities, relations, observations) + workflow metadata tables (duplicate_groups, merge_history, contact_snapshots)
  **Testing**: Vitest (unit/integration), Playwright (E2E), happy-dom (components), node environment (services)
  **Target Platform**: Electron desktop (macOS, Windows, Linux) with local-first architecture
  **Project Type**: Electron (React renderer + Node.js main process)
  **Performance Goals**:
- Duplicate detection: <30 seconds for 10,000 contacts
- Side-by-side comparison load: <2 seconds
- Merge operation: <5 seconds
- Batch review navigation: <1 second
  **Constraints**:
- All AI processing must be local (Transformers.js, no external APIs required)
- Merge history retained 90+ days for undo operations
- No maximum number of contacts per duplicate group (spec FR-034)
- Side-by-side comparison must fit standard desktop viewport without horizontal scrolling
- Accessible to colorblind users (patterns/icons in addition to color)
  **Scale/Scope**: Up to 10,000 contacts, 100+ duplicate groups, field-by-field merge selection

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

**Knowledge Graph First**: ✅ Core data (contacts, companies) stored as entities in KG. Workflow metadata tables (duplicate_groups, merge_history, contact_snapshots) approved per Constitution v1.1.0 exception for workflow orchestration.
**Privacy by Design**: ✅ All duplicate detection and merging occurs locally. No contact data sent to external services.
**Repository Pattern**: ✅ Services use EntityRepository/RelationRepository for KG operations. Direct SQL only in repository layer.
**SOLID Principles**: ✅ Existing deduplication pipeline already decomposed into focused services (PreprocessingService, BlockingService, ComparisonService, MatchingService, ClusteringService). Each service <500 lines.
**Test-First Development**: ✅ Comprehensive test suite exists (136+ tests). TDD approach for new features.
**Type Safety**: ✅ TypeScript strict mode. Zod schemas defined for IPC handlers. snake_case backend, camelCase frontend with transformer layer.
**Security First**: ✅ Input validation via Zod. PII not logged. Soft-delete for merge operations enables undo.
**Local-First AI**: ✅ Uses Transformers.js (all-MiniLM-L6-v2) for embeddings. No external AI API dependencies.

**Violations Requiring Justification**: None - all principles satisfied.

## Project Structure

### Documentation (this feature)

```text
specs/002-dedup-merge-optimization/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
# Electron Application Structure
src/
├── database/
│   └── migrations/              # Umzug migrations (duplicate_groups, merge_history tables)
├── electron/
│   └── handlers/                # IPC handlers (workflowHandlers.ts extended for dedup)
├── repositories/                # Repository pattern (EntityRepository, RelationRepository)
├── services/
│   └── kg/
│       ├── workflows/
│       │   ├── deduplication/   # Core deduplication services
│       │   │   ├── config/      # DeduplicationConfig (centralized params)
│       │   │   ├── clustering/  # UnionFind for transitive closure
│       │   │   ├── merge/       # GoldenRecordBuilder, MergeHistoryService
│       │   │   ├── normalization/ # Email, Name, Phone normalizers
│       │   │   ├── orchestration/ # DeduplicationOrchestrator, pipeline stages
│       │   │   ├── scoring/     # CompositeScorer, MatchClassifier
│       │   │   └── similarity/  # JaroWinkler, Levenshtein, Phonetic calculators
│       │   └── merge/           # MergeOperationsService, MergeHistoryService
│       └── intelligence/        # EmbeddingService (Transformers.js)
├── renderer/
│   └── src/
│       ├── components/
│       │   ├── ContactIntelligence/  # DuplicateMergeModal, DuplicateContactsPanel
│       │   ├── DuplicateManagement/  # DuplicateListView, DuplicateGroupCard
│       │   └── ContactModal/
│       │       └── steps/DeduplicationStep/  # Pre-save duplicate check UI
│       ├── hooks/domain/        # useDuplicateDetection, usePreSaveDuplicateCheck
│       ├── ipc/operations/      # duplicateOperations, mergeOperations
│       └── pages/               # Duplicates.tsx
└── types/                       # TypeScript interfaces (kg.ts, bulkImport.ts)

tests/
├── unit/
│   └── services/kg/workflows/deduplication/  # Strategy, config, orchestrator tests
├── integration/
│   └── services/kg/workflows/deduplication/  # Pipeline integration tests
└── e2e/                         # Electron E2E tests (duplicate-merge-workflow)
```

**Structure Decision**: Electron application with React renderer. Backend services in `src/services/kg/workflows/deduplication/` following existing modular architecture. Frontend components in `src/renderer/src/components/DuplicateManagement/` and `src/renderer/src/components/ContactIntelligence/`. This aligns with existing project structure and constitutional principles.

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation                                                                     | Why Needed                                                                                                                                                                             | Simpler Alternative Rejected Because                                                                                                                                                                              |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow Metadata Tables (duplicate_groups, merge_history, contact_snapshots) | Transient/operational data for merge undo, batch review state, and audit trail. Relational queries (filtering by status, time-based expiration) would be inefficient via KG traversal. | KG-only storage rejected: Would require complex traversals for simple status filtering and time-based cleanup. Tables reference entities by ID, don't duplicate entity data. Pre-approved in Constitution v1.1.0. |

## Constitution Check: Post-Design Verification

_Re-evaluated after Phase 1 design artifacts generated._

| Principle                  | Pre-Design | Post-Design | Notes                                                                                                                         |
| -------------------------- | ---------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Knowledge Graph First**  | ✅         | ✅          | Data model uses entities table for contacts/companies. Workflow tables store only IDs and operational state, not entity data. |
| **Privacy by Design**      | ✅         | ✅          | All processing local. Snapshots stored in local SQLite only. No data export to external services.                             |
| **Repository Pattern**     | ✅         | ✅          | DuplicateGroupRepository, MergeHistoryRepository, ContactSnapshotRepository defined with proper interfaces.                   |
| **SOLID Principles**       | ✅         | ✅          | Separate services for detection, comparison, merging, history. No service exceeds 500 lines.                                  |
| **Test-First Development** | ✅         | ✅          | Test strategy defined in research.md. Coverage targets: 90% dedup module, 80% UI.                                             |
| **Type Safety**            | ✅         | ✅          | Zod schemas in contracts/. Full TypeScript interfaces in data-model.md.                                                       |
| **Security First**         | ✅         | ✅          | Input validation via Zod. PII in snapshots encrypted at rest via better-sqlite3-multiple-ciphers.                             |
| **Local-First AI**         | ✅         | ✅          | Transformers.js for embeddings. No external AI dependencies in design.                                                        |

**Post-Design Verdict**: ✅ All constitutional principles maintained. No new violations introduced.

## Generated Artifacts

| Artifact      | Location                                           | Status            |
| ------------- | -------------------------------------------------- | ----------------- |
| Plan          | `specs/002-dedup-merge-optimization/plan.md`       | ✅ Complete       |
| Research      | `specs/002-dedup-merge-optimization/research.md`   | ✅ Complete       |
| Data Model    | `specs/002-dedup-merge-optimization/data-model.md` | ✅ Complete       |
| API Contracts | `specs/002-dedup-merge-optimization/contracts/`    | ✅ Complete       |
| Quickstart    | `specs/002-dedup-merge-optimization/quickstart.md` | ✅ Complete       |
| Tasks         | `specs/002-dedup-merge-optimization/tasks.md`      | ✅ Already exists |

## Behavioral Updates (2025-12-08)

### Duplicate Detection Behavior Changes

1. **Clean Slate Detection (FR-042)**
   - Previous: Each duplicate scan created new groups without checking for existing groups, causing accumulation of stale/duplicate groups
   - New: System deletes all pending duplicate groups for the entity type before creating new ones during a scan
   - Implementation: `DuplicateGroupRepository.deletePendingGroups()` called at start of `DuplicateReviewService.createDuplicateGroups()`
   - Rationale: Ensures users always see the current state of duplicate detection, not historical accumulation

2. **Auto-Trigger on Threshold Change (FR-041)**
   - Previous: Changing the confidence threshold slider only filtered existing groups; required manual scan to re-detect
   - New: Threshold changes auto-trigger a fresh duplicate detection scan (debounced 500ms)
   - Implementation: `useDuplicateListState.ts` uses `useDebounce` and `useEffect` to trigger `findAllDuplicates()` when threshold changes
   - Skip initial mount to avoid double-scan on page load

3. **Refresh Button Rename (FR-018 clarified)**
   - Previous: "Scan for Duplicates" button implied full database scan
   - New: "Refresh" button for manual trigger (since threshold changes auto-trigger detection)
   - Implementation: Updated `DuplicateListControls.tsx` button label and aria-label
   - Translation keys: `duplicates.actions.refresh` (existing), `duplicates.actions.scanning` (loading state)

### Repository Changes

- `DuplicateGroupRepository.deletePendingGroups(entity_type)`: Deletes all pending groups for Contact or Company type
- `DuplicateGroupRepository.findPendingGroupByEntityIds(entity_ids, entity_type)`: Utility method for finding existing groups (not currently used but available for future optimization)

### Frontend Hook Changes

- `useDuplicateListState`: Added refs for `isInitialMount` and `previousThreshold` to track state changes
- Added separate debounced value `debouncedThresholdForScan` (500ms) for auto-trigger
- Renamed `scanForDuplicates` to `handleRefresh` with backward-compatible alias

## Next Steps

Run `/speckit.tasks` to generate implementation tasks from this plan, or proceed directly with implementation using the quickstart guide.
