# Implementation Plan: Bulk Contact Import from CSV

**Branch**: `001-csv-bulk-import` | **Date**: 2025-11-04 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/001-csv-bulk-import/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command. See `.specify/templates/commands/plan.md` for the execution workflow.

## Summary

Implement bulk contact import from CSV files with automatic column mapping, validation, duplicate detection, and batch processing. Users can upload CSV files up to 50MB, map columns to PersonalFlow fields, validate data before import, handle duplicates with multiple strategies, and monitor progress with cancellation capability. All imported contacts are created as Knowledge Graph entities (Contact, Email, Phone, Company) with proper relationships, encrypted locally, and tagged with batch metadata for tracking.

## Technical Context

**Language/Version**: TypeScript 5.x (Node.js 18 for Electron main process, browser runtime for renderer)
**Primary Dependencies**:

- CSV Parsing: Papa Parse or csv-parser (for streaming large files)
- Validation: Zod (schema validation), validator.js (email/phone validation)
- Fuzzy Matching: fuzzball or string-similarity (for duplicate detection by name)
- File Handling: Node.js fs/streams (main process), File API (renderer)
- UI: React 18, Tailwind CSS
  **Storage**: SQLite (Knowledge Graph: entities, relations, observations tables)
  **Testing**: Vitest (unit + integration), React Testing Library (component tests), Playwright (E2E)
  **Target Platform**: Electron desktop application (macOS/Windows)
  **Project Type**: Electron application (main process backend + renderer frontend)
  **Performance Goals**:
- 100 contacts/second throughput (batch processing)
- <2 minutes for 1000+ contacts
- <500MB memory usage for 50MB CSV files
- UI updates within 500ms
  **Constraints**:
- Offline-capable (no external API dependencies)
- Privacy-first (local processing only)
- <50MB file size limit
- Batch size: 100 contacts per batch
- Must handle UTF-8, ISO-8859-1, Windows-1252 encodings
  **Scale/Scope**:
- Support up to 50,000 contacts per import (50MB CSV)
- Handle 6 concurrent user stories (P1-P3 priorities)
- 5 new services/modules (CSV parser, mapper, validator, import orchestrator, progress tracker)

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

**Knowledge Graph First**: ✅ Does this feature store all data as entities and relationships?

- FR-015: Creates Contact entities for each imported contact
- FR-016: Creates Email entities with has_email relationships
- FR-017: Creates Phone entities with has_phone relationships
- FR-018: Creates/links Company entities when present
- Import session metadata stored as entities with batch relationships

**Privacy by Design**: ✅ Is data stored locally first with optional cloud sync?

- FR-019: All import operations processed locally without external services
- FR-020: Imported contact data encrypted with AES-256 before storage (using SecureConfigService patterns for key management via system keychain)
- FR-021: Temporary CSV files securely deleted after processing
- No cloud sync for CSV import feature (consistent with local-first principle)
- Encryption key derivation: Use existing PersonalFlow encryption utilities or create shared utility if not present

**Repository Pattern**: ✅ Will services use EntityRepository/RelationRepository instead of direct SQL?

- BulkImportService will use EntityRepository for entity creation
- RelationRepository for creating has_email, has_phone relationships
- No direct SQL queries in import services
- Repository pattern enables batch optimization

**SOLID Principles**: ✅ Are services focused with single responsibility? Will any exceed 1,000 lines?

- BulkImportService: Orchestrates import workflow (~600 lines estimated)
- CSVParserService: Handles CSV parsing and encoding detection (~300 lines)
- ColumnMappingService: Auto-mapping and user overrides (~400 lines)
- ValidationService: Email, phone, data validation (~500 lines)
- DuplicateDetectionService: Duplicate finding and merge logic (~600 lines)
- No service exceeds 1,000 lines; each has single responsibility

**Test-First Development**: ✅ Are integration tests planned for KG operations?

- Integration tests for entity creation in batches
- Integration tests for relationship creation (has_email, has_phone)
- Integration tests for duplicate detection queries
- Integration tests for batch rollback on errors
- Real SQLite :memory: databases for all integration tests

**Type Safety**: ✅ Will TypeScript strict mode pass? Are Zod schemas defined for IPC?

- Zod schemas for CSV upload IPC requests
- Zod schemas for column mapping configuration
- Zod schemas for import start/cancel/status requests
- Backend uses snake_case, Frontend uses camelCase with transformers
- Strict TypeScript for all import services

**Security First**: ✅ Are inputs validated? Is PII handling planned?

- CSV file validation: size, type, encoding
- Email validation using RFC 5322 standard (FR-005)
- Phone number validation and normalization (FR-006)
- Column mapping validation before import
- PII sanitization in logs (no contact data in error logs)
- User consent not required (user explicitly uploads their own data)

**Local-First AI**: ✅ If AI is used, is it local (Transformers.js) by default?

- Fuzzy name matching for duplicate detection uses local algorithms (fuzzball/string-similarity)
- No external AI API calls
- Future enhancement: Could use local Transformers.js for advanced column mapping
- Current implementation: Rule-based column name matching (no AI required for MVP)

**Violations Requiring Justification**: None - all constitutional principles satisfied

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

```text
# Electron Application Structure (Main Process + Renderer)

# Main Process (Backend Services)
src/services/kg/workflows/
├── BulkImportService.ts                  # Import orchestration (NEW)
├── CSVParserService.ts                   # CSV parsing and encoding (NEW)
├── ColumnMappingService.ts               # Auto-mapping logic (NEW)
├── ValidationService.ts                  # Email/phone validation (NEW)
└── DuplicateDetectionService.ts          # Duplicate finding (NEW)

src/electron/handlers/migrated/
└── bulkImportHandlers.ts                 # IPC handlers for import ops (NEW)

src/types/
├── bulkImport.ts                         # Import types and interfaces (NEW)
└── services.ts                           # ServiceResult types (EXISTING)

src/utils/
├── csvUtils.ts                           # CSV parsing helpers (NEW)
├── validationUtils.ts                    # Validation helpers (NEW)
└── typeGuards.ts                         # Type guards (EXISTING)

# Renderer Process (Frontend UI)
src/renderer/
├── components/
│   ├── import/
│   │   ├── CSVUploadZone.tsx            # Drag-drop upload UI (NEW)
│   │   ├── ColumnMappingInterface.tsx   # Mapping configuration (NEW)
│   │   ├── ValidationResults.tsx        # Validation display (NEW)
│   │   ├── DuplicateReview.tsx          # Duplicate handling UI (NEW)
│   │   ├── ImportProgress.tsx           # Progress bar (NEW)
│   │   └── ImportSummary.tsx            # Results summary (NEW)
│   └── shared/
│       └── FileUpload.tsx               # Reusable upload component (EXISTING)
├── pages/
│   └── ImportContacts.tsx               # Main import page (NEW)
└── hooks/
    └── useCSVImport.ts                   # Import state management (NEW)

# Tests
tests/
├── unit/
│   ├── services/kg/workflows/
│   │   ├── BulkImportService.test.ts    # (NEW)
│   │   ├── CSVParserService.test.ts     # (NEW)
│   │   ├── ColumnMappingService.test.ts # (NEW)
│   │   ├── ValidationService.test.ts    # (NEW)
│   │   └── DuplicateDetectionService.test.ts # (NEW)
│   └── utils/
│       ├── csvUtils.test.ts             # (NEW)
│       └── validationUtils.test.ts      # (NEW)
├── integration/
│   └── kg/
│       ├── bulk-import.test.ts          # End-to-end import tests (NEW)
│       └── duplicate-detection.test.ts  # Duplicate detection integration (NEW)
└── e2e/
    └── import-workflow.spec.ts          # Playwright E2E tests (NEW)
```

**Structure Decision**: Electron application structure with main process (Node.js backend) and renderer process (React frontend). Services follow existing PersonalFlow patterns with workflow services in `src/services/kg/workflows/`. IPC handlers follow unified factory pattern in `src/electron/handlers/migrated/`. Frontend components organized by feature domain under `src/renderer/components/import/`. Tests mirror source structure with unit, integration, and E2E separation.

## Complexity Tracking

No constitutional violations - this section is not needed.
