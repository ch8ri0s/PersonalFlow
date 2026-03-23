# Implementation Plan: Service Layer Refactoring

**Branch**: `011-service-refactor` | **Date**: 2026-01-23 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/011-service-refactor/spec.md`

## Summary

Refactor three oversized service files (IntelligenceService.ts at 1,250 lines, RelationshipService.ts at 2,386 lines, EntityRepository.ts at 762 lines) to comply with ESLint complexity rules (500 line limit). The approach extracts focused helper services while maintaining 100% backward compatibility through the facade pattern.

**Critical Gate (P0)**: All related tests must be fixed and passing BEFORE any code modifications to the service files themselves.

## Technical Context

**Language/Version**: TypeScript 5.x (Node.js 22 for Electron main process)
**Primary Dependencies**: Electron, better-sqlite3, Transformers.js, Zod, Vitest
**Storage**: SQLite (Knowledge Graph: entities, relations, observations tables)
**Testing**: Vitest (unit + integration tests with real SQLite :memory: databases)
**Target Platform**: Desktop (Electron - macOS, Windows, Linux)
**Project Type**: Desktop application (Electron main + React renderer)
**Performance Goals**: Local-first with responsive UI (<100ms for common operations)
**Constraints**: Offline-capable, local data storage, optional cloud sync
**Scale/Scope**: Single-user desktop CRM

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Knowledge Graph First**: Does this feature store all data as entities and relationships? ✅ (No data model changes - refactoring only)
**Privacy by Design**: Is data stored locally first with optional cloud sync? ✅ (No changes to storage)
**Repository Pattern**: Will services use EntityRepository/RelationRepository instead of direct SQL? ✅ (Preserving existing pattern)
**SOLID Principles**: Are services focused with single responsibility? Will any exceed 1,000 lines? ✅ (This is the goal - reducing from 1250/2386/762 to <500 each)
**Test-First Development**: Are integration tests planned for KG operations? ✅ (P0 requires fixing existing tests first)
**Type Safety**: Will TypeScript strict mode pass? Are Zod schemas defined for IPC? ✅ (Preserving existing types)
**Security First**: Are inputs validated? Is PII handling planned? ✅ (No changes to security model)
**Local-First AI**: If AI is used, is it local (Transformers.js) by default? ✅ (No changes to AI pipeline)

**Violations Requiring Justification**: None - all checks pass

## Project Structure

### Documentation (this feature)

```text
specs/011-service-refactor/
├── spec.md              # Feature specification
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output (minimal - no schema changes)
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output (API preservation docs)
└── tasks.md             # Phase 2 output (/speckit.tasks command)
```

### Source Code (affected files)

```text
# Current files to refactor
src/services/kg/IntelligenceService.ts         # 1,250 lines → <500 lines
src/services/kg/RelationshipService.ts         # 2,386 lines → <500 lines
src/repositories/EntityRepository.ts           # 762 lines → <500 lines

# Existing extraction targets (already created)
src/services/kg/intelligence/
├── EntityExtractionService.ts
├── EmbeddingService.ts
├── DuplicationIntelligenceService.ts
├── InsightsService.ts
├── RelationshipInferenceService.ts
└── helpers/

src/services/kg/relationship/
├── RelationshipCRUDService.ts
├── RelationshipHelperService.ts
├── RelationshipNetworkService.ts
├── RelationshipQueryService.ts
└── helpers/

src/repositories/helpers/
├── EntityEmbeddingHelper.ts
├── EntityMapperHelper.ts
├── EntityValidationHelper.ts
└── ...

# Test files requiring fixes (P0)
src/services/kg/__tests__/IntelligenceService.integration.test.ts     # 5 failures
src/services/kg/__tests__/RelationshipService.integration.test.ts     # 19 failures
tests/integration/kg/IntelligenceServiceFacade.test.ts                # 2 failures
tests/integration/kg/RelationshipServiceFacade.test.ts                # Import error
```

**Structure Decision**: Electron desktop application with existing service extraction patterns. Helper services will be added to existing subdirectories following established patterns.

## Current Test Status

**P0 Gate: NOT MET - Tests must be fixed before proceeding**

| Test File | Status | Failures |
|-----------|--------|----------|
| tests/unit/repositories/EntityRepository.test.ts | ✅ PASS | 53/53 |
| tests/unit/services/kg/IntelligenceService.test.ts | ✅ PASS | 24/24 |
| tests/unit/services/kg/RelationshipService.test.ts | ✅ PASS | 38/38 |
| src/services/kg/__tests__/IntelligenceService.integration.test.ts | ❌ FAIL | 5 failures |
| src/services/kg/__tests__/RelationshipService.integration.test.ts | ❌ FAIL | 19 failures (EntityService import) |
| tests/integration/kg/IntelligenceServiceFacade.test.ts | ❌ FAIL | 2 failures (embedding storage) |
| tests/integration/kg/RelationshipServiceFacade.test.ts | ❌ FAIL | Import error |

**Root Causes Identified**:
1. `RelationshipService.integration.test.ts`: `EntityService is not a constructor` - import issue
2. `RelationshipServiceFacade.test.ts`: Cannot find package `@services/kg/RelationshipServiceFacade`
3. `IntelligenceServiceFacade.test.ts`: Embedding storage assertions failing
4. `IntelligenceService.integration.test.ts`: LLM entity extraction not returning expected results

## Complexity Tracking

> No constitution violations to justify

| Current Issue | Resolution Approach |
|--------------|---------------------|
| IntelligenceService 1,250 lines | Delegate to existing intelligence/ subdirectory services |
| RelationshipService 2,386 lines | Delegate to existing relationship/ subdirectory services |
| EntityRepository 762 lines | Extract helpers to repositories/helpers/ |
| 24 failing integration tests | Fix before any refactoring (P0 gate) |

## Phase 0: Research Tasks

1. Analyze test failures and determine root causes
2. Research existing extraction patterns in codebase
3. Identify which helper services already exist vs need creation
4. Document API contracts that must be preserved

## Phase 1: Design Tasks

1. Document existing public APIs for each service (contracts/)
2. Design delegation patterns from main services to helpers
3. Create quickstart guide for refactoring approach
