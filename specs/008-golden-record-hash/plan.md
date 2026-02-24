# Implementation Plan: Golden Record Hash-Based Deduplication

**Branch**: `008-golden-record-hash` | **Date**: 2025-12-18 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/008-golden-record-hash/spec.md`

## Summary

Implement SHA-256 hash-based deduplication keys for O(1) exact-match duplicate detection. Hash keys are generated from normalized email+phone combinations and stored in contact entity properties. Integrates as the first stage of the existing 5-stage deduplication pipeline, providing instant detection for exact matches while preserving fuzzy matching for near-duplicates.

## Technical Context

**Language/Version**: TypeScript 5.9+ (strict mode enabled)
**Primary Dependencies**: React 18, Electron 32, better-sqlite3-multiple-ciphers, Zod, Node.js crypto module
**Storage**: SQLite via Knowledge Graph schema (entities, relations, observations) + workflow tables
**Testing**: Vitest with happy-dom (components), node environment (services/integration)
**Target Platform**: Desktop (macOS, Windows, Linux) via Electron
**Project Type**: Electron desktop application (web-like architecture)
**Performance Goals**: <100ms single contact lookup, <5s for 1000 contact bulk import with 10% duplicates
**Constraints**: Local-first, privacy-focused, no external API calls for hashing
**Scale/Scope**: Millions of contacts, multi-key strategy per contact

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Knowledge Graph First**: Does this feature store all data as entities and relationships? ✅
- Hash keys stored in `entities.properties.dedupe_keys` JSON property
- No new tables required

**Privacy by Design**: Is data stored locally first with optional cloud sync? ✅
- All hashing performed locally using Node.js crypto
- No external API calls

**Repository Pattern**: Will services use EntityRepository/RelationRepository instead of direct SQL? ✅
- DedupeKeyService will use EntityRepository for hash key storage and lookup
- Index creation via migration (one-time SQL)

**SOLID Principles**: Are services focused with single responsibility? Will any exceed 1,000 lines? ✅
- New DedupeKeyService (~200 lines): Hash generation and lookup only
- Extends PreprocessingService minimally (~50 lines)
- Integration with DeduplicationOrchestrator (~30 lines)

**Test-First Development**: Are integration tests planned for KG operations? ✅
- Unit tests for DedupeKeyService hash generation
- Integration tests with real SQLite for hash lookup performance
- E2E tests for import duplicate detection

**Type Safety**: Will TypeScript strict mode pass? Are Zod schemas defined for IPC? ✅
- DedupeKeySet interface with strict typing
- Zod schema for IPC validation if exposed

**Security First**: Are inputs validated? Is PII handling planned? ✅
- Email/phone normalized before hashing (no raw PII in hash)
- SHA-256 is one-way (cannot reverse to get original values)
- Row-level locking prevents race conditions

**Local-First AI**: If AI is used, is it local (Transformers.js) by default? ✅
- No AI required - pure cryptographic hashing

**Violations Requiring Justification**: None

## Project Structure

### Documentation (this feature)

```text
specs/008-golden-record-hash/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
└── tasks.md             # Phase 2 output (via /speckit.tasks)
```

### Source Code (repository root)

```text
src/
├── services/kg/workflows/deduplication/
│   ├── DedupeKeyService.ts           # NEW: Hash key generation and lookup
│   ├── orchestration/
│   │   ├── PreprocessingService.ts   # EXTEND: Add dedupe key generation
│   │   └── DeduplicationOrchestrator.ts  # EXTEND: Add exact-match stage
│   └── interfaces.ts                  # EXTEND: Add DedupeKeySet type
├── database/migrations/
│   └── YYYYMMDDHHMMSS-add-dedupe-key-index.ts  # NEW: JSON index migration
└── utils/
    └── hashUtils.ts                   # NEW: SHA-256 hashing utilities

tests/
├── unit/
│   └── services/kg/workflows/deduplication/
│       └── DedupeKeyService.test.ts  # NEW
├── integration/
│   └── dedupe-key-lookup.integration.test.ts  # NEW
└── e2e/
    └── deduplication-exact-match.e2e.test.ts  # NEW
```

**Structure Decision**: Extends existing deduplication module structure. DedupeKeyService is a new service under workflows/deduplication that integrates with the existing 5-stage pipeline via PreprocessingService and DeduplicationOrchestrator.

## Complexity Tracking

> No violations - all constitutional principles satisfied.

| Aspect | Justification |
|--------|---------------|
| New service | Single responsibility - hash key operations only |
| Property storage | KG-compliant - stored in entities.properties JSON |
| Index | Required for O(1) lookup - standard SQLite capability |

## Phase Completion Status

### Phase 0: Research ✅

- **research.md**: Created with decisions on:
  - Hash algorithm (SHA-256, 16-char truncation)
  - Normalization strategy (reuse existing normalizers)
  - Multi-key approach (primary + email[] + phone[])
  - Index strategy (JSON1 with generated column)
  - Row-level locking (IMMEDIATE transaction)
  - Migration strategy (batch with progress)
  - Pipeline integration (Stage 0)

### Phase 1: Design ✅

- **data-model.md**: Created with:
  - DedupeKeySet type definition
  - DedupeMatchResult type
  - Extended NormalizedEntity
  - Database index schema
  - Validation rules (Zod)
  - Query patterns
  - State transitions

- **contracts/dedupe-key-service.ts**: Created with:
  - Zod schemas for validation
  - IDedupeKeyService interface
  - Method signatures with JSDoc
  - IPC channel definitions (if needed)

- **quickstart.md**: Created with:
  - Component overview
  - Usage examples
  - Testing commands
  - Migration instructions
  - Architecture diagram
  - Troubleshooting guide

### Constitution Re-Check (Post-Design) ✅

All constitutional principles remain satisfied after Phase 1 design:
- ✅ Knowledge Graph First: Data in entities.properties
- ✅ Privacy by Design: Local hashing only
- ✅ Repository Pattern: Uses EntityRepository
- ✅ SOLID Principles: Single-purpose DedupeKeyService
- ✅ Test-First: Integration tests planned
- ✅ Type Safety: Zod schemas defined
- ✅ Security First: Input validation, one-way hashing
- ✅ Local-First AI: No AI required

## Next Steps

Run `/speckit.tasks` to generate implementation tasks from this plan.
