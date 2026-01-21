# Implementation Plan: Merge UI Cleanup

**Branch**: `005-merge-ui-cleanup` | **Date**: 2025-12-08 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `/specs/005-merge-ui-cleanup/spec.md`

## Summary

Streamline the duplicate management UI by implementing automatic view refresh after merge operations, removing the batch session feature, and consolidating duplicate group cards to show one clean summary per group. The approach leverages existing React key-based refresh patterns and simplifies the DuplicateGroupCard component.

## Technical Context

**Language/Version**: TypeScript 5.9+ (strict mode enabled)
**Primary Dependencies**: React 18, react-router-dom, shadcn/ui, lucide-react
**Storage**: SQLite via better-sqlite3 with Knowledge Graph schema + workflow metadata tables
**Testing**: Vitest with happy-dom (components) and node (services)
**Target Platform**: Electron desktop (macOS, Windows, Linux)
**Project Type**: Electron with React renderer (frontend/backend split)
**Performance Goals**: View refresh within 2 seconds of merge completion (FR-001/002/003)
**Constraints**: Duplicate group card max 120px vertical height (SC-003)
**Scale/Scope**: ~40% fewer UI elements in duplicate management page (SC-004)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Knowledge Graph First**: Does this feature store all data as entities and relationships? ✅ N/A - UI cleanup only, no new data storage
**Privacy by Design**: Is data stored locally first with optional cloud sync? ✅ N/A - UI changes only
**Repository Pattern**: Will services use EntityRepository/RelationRepository instead of direct SQL? ✅ N/A - No backend changes required
**SOLID Principles**: Are services focused with single responsibility? Will any exceed 1,000 lines? ✅ N/A - Frontend component modifications only
**Test-First Development**: Are integration tests planned for KG operations? ✅ Unit tests for component changes, E2E for user flows
**Type Safety**: Will TypeScript strict mode pass? Are Zod schemas defined for IPC? ✅ All changes must pass typecheck
**Security First**: Are inputs validated? Is PII handling planned? ✅ N/A - No new inputs
**Local-First AI**: If AI is used, is it local (Transformers.js) by default? ✅ N/A - No AI changes

**Violations Requiring Justification**: None - this is a pure UI cleanup feature

## Project Structure

### Documentation (this feature)

```text
specs/005-merge-ui-cleanup/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output (minimal - UI only)
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output (empty - no API changes)
└── tasks.md             # Phase 2 output (/speckit.tasks command)
```

### Source Code (repository root)

```text
src/renderer/src/
├── pages/
│   └── Duplicates.tsx                    # MODIFY: Add cross-view refresh coordination
├── components/DuplicateManagement/
│   ├── DuplicateListView.tsx             # MODIFY: Remove batch session integration
│   ├── components/
│   │   ├── DuplicateGroupCard.tsx        # MODIFY: Simplify to consolidated card
│   │   └── DuplicateListControls.tsx     # MODIFY: Remove batch session button
│   └── hooks/
│       └── useDuplicateListState.ts      # MODIFY: Remove batch session handlers
├── hooks/
│   └── useDuplicateDetection.ts          # MODIFY: Remove batch session methods
└── i18n/locales/
    ├── en.json                           # MODIFY: Remove batch session translations
    └── fr.json                           # MODIFY: Remove batch session translations

tests/
├── unit/
│   └── components/DuplicateManagement/
│       └── DuplicateGroupCard.test.tsx   # ADD: Card simplification tests
└── e2e/
    └── duplicate-merge-refresh.test.ts   # ADD: View refresh E2E tests
```

**Structure Decision**: Frontend-only modifications within existing Electron renderer structure. No backend changes needed as the refresh mechanism already exists (key-based remounting). The batch session feature removal is a deletion task.

## Complexity Tracking

> No constitution violations - this is a UI cleanup feature with no new data patterns.

| Decision | Rationale |
|----------|-----------|
| Key-based refresh | Existing pattern in Duplicates.tsx already works; enhancing rather than replacing |
| Remove batch session entirely | Per spec FR-006; feature complexity not justified for current user needs |
| Card consolidation | Display one representative per group instead of listing all members inline |

