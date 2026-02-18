# Story 6.0: Technical Foundation Gate

Status: complete

<!-- Note: This is a GATE STORY — it blocks all Epic 6 feature work (Stories 6-1 through 6-11). -->
<!-- Origin: Epic 5 Retrospective (2026-02-15), Team Agreement: max 3 items per gate story. -->

## Story

As a developer,
I want to resolve accumulated technical debt (i18n validation gaps, loose ServiceResult typing, phantom sonner dependency),
so that Epic 6 starts on a clean foundation and recurring issues stop compounding across epics.

## Acceptance Criteria

1. **AC1: i18n Validation Enforced** — Running `npm run validate:i18n` exits with code 0 (zero missing keys, zero structural mismatches between en.json and fr.json). The 87 currently missing French translations are added. The validation script catches duplicate keys, missing translations, and structural mismatches.

2. **AC2: ServiceResult Strict Typing** — All `ServiceResult<any>` instances in service type definitions and facades are replaced with proper generic types. `ServiceResult<any>` count in `/src/services/` and `/src/types/` drops to zero (excluding example files and generic type constraints in MonitoringDecorator). TypeScript compilation (`npm run typecheck`) passes with zero errors.

3. **AC3: Sonner Phantom Dependency Removed** — The `sonner` mock file (`tests/__mocks__/sonner.js`) is deleted, the sonner resolve alias in `vitest.config.ts` is removed, and all tests pass. Only `react-hot-toast` remains as the toast library. Zero imports of `sonner` exist in the codebase.

4. **AC4: Full Test Suite Green** — All existing tests continue to pass after all changes. No regressions introduced. `npm test` exits with code 0.

## Tasks / Subtasks

- [x] Task 1: Add missing French translations (AC: #1)
  - [x] 1.1: Add missing `contacts.connectionNetwork` key to fr.json
  - [x] 1.2: Add missing `duplicates.undo.postMergeWarningTitle` and `duplicates.undo.postMergeWarningDescription` keys to fr.json
  - [x] 1.3: Add missing `duplicates.warning.*` namespace (18 keys) to fr.json
  - [x] 1.4: Add missing `duplicates.review.*` namespace (34 keys) to fr.json
  - [x] 1.5: Add missing `duplicates.mergeDialog.*` namespace (19 keys) to fr.json
  - [x] 1.6: Add entire missing `merge` namespace (15 keys) to fr.json
  - [x] 1.7: Run `npm run validate:i18n` and confirm exit code 0 — 1636/1636 keys pass

- [x] Task 2: Replace ServiceResult<any> with strict generics (AC: #2)
  - [x] 2.1: Define missing return types where needed — `CSVImportSummary` defined in BulkImportCSV.ts; other types already existed
  - [x] 2.2: Fix `EntityServiceFacade.ts` — replaced 5 `ServiceResult<any>` with BatchCreateResult/BatchUpdateResult/BatchDeleteResult/Entity[]
  - [x] 2.3: Fix `IntelligenceService.types.ts` and `IntelligenceServiceFacade.ts` — replaced 4 `ServiceResult<any>` with ExtractedEntity[]
  - [x] 2.4: Fix `RelationshipService.types.ts` — replaced 3 `ServiceResult<any>` with NetworkGraph/Relation[]/stats object
  - [x] 2.5: Fix `SearchService.types.ts` — replaced 1 `ServiceResult<any>` with network stats object
  - [x] 2.6: Fix `SettingsService.ts` — replaced 1 `ServiceResult<any>` with `unknown`
  - [x] 2.7: Fix `ValidationService.ts` — replaced 3 `ServiceResult<any>` with proper typed objects
  - [x] 2.8: Fix remaining services — PathBookmarkService (2), LinkedInService (1), BulkImportService (1), BulkImportCSV (1), EntityMergeService (1), StructuredOutputValidator (1) — all replaced
  - [x] 2.9: Fix `src/types/services.ts` — replaced 7 `ServiceResult<any>` in service type definitions
  - [x] 2.10: Fix `src/types/ipc.ts` — replaced 1 `ServiceResult<any>` in IPC channel type definitions
  - [x] 2.11: Run `npm run typecheck` and confirm zero errors — passes cleanly

- [x] Task 3: Remove sonner phantom dependency (AC: #3)
  - [x] 3.1: Delete `tests/__mocks__/sonner.js`
  - [x] 3.2: Remove sonner resolve alias from `vitest.config.ts` (entire resolve.alias block removed as sonner was the only alias)
  - [x] 3.3: Grep codebase for any remaining `sonner` references — zero found in src/ and tests/
  - [x] 3.4: Run all tests to confirm no breakage — 10,518 pass, 0 fail

- [x] Task 4: Full regression validation (AC: #4)
  - [x] 4.1: Run `npm run typecheck` — zero errors (main + renderer)
  - [x] 4.2: Run `npm run lint` — 5 pre-existing issues (2 errors, 3 warnings), zero new issues introduced
  - [x] 4.3: Run `npm test` — 10,518 tests pass, 190 skipped, 0 fail (457 test files)
  - [x] 4.4: Run `npm run validate:i18n` — exit code 0, 1636/1636 keys complete

## Dev Notes

### Architecture Context

This is a **gate story** — a new process pattern adopted in the Epic 5 retrospective (2026-02-15) to address the declining action item follow-through rate (Epic 2: 20% → Epic 3: 7% → Epic 4: 0%). Gate stories block all feature work in the epic until completed.

**Team Agreement**: Maximum 3 items per gate story. This story has exactly 3.

### Task 1: i18n Validation — Detailed Context

**Current State**:
- `en.json`: 1,636 keys across 35 namespaces
- `fr.json`: 1,549 keys across 34 namespaces (missing `merge` namespace entirely)
- **87 keys missing** from French translations

**Validation script**: `scripts/validate-i18n.cjs` already exists and works correctly. It recursively compares all language files against the English base. Pre-commit hook is already configured for `src/renderer/src/i18n/locales/*.json`.

**Missing keys by namespace**:
- `contacts`: 1 key (`connectionNetwork`)
- `duplicates`: 80 keys across `undo`, `warning`, `review`, `mergeDialog` sub-namespaces
- `merge`: 6+ keys (entire namespace missing from fr.json)

**Approach**: Look at `en.json` for each missing key, write the French translation. For technical/UI terms, follow established fr.json patterns (e.g., "Knowledge Graph" stays in English, "contacts" → "contacts", "merge" → "fusionner").

**CRITICAL**: Do NOT modify `en.json` — only add missing translations to `fr.json`.

**Test Setup Note**: `tests/setup/i18n-setup.ts` has inline English translations for testing. These do NOT need French equivalents — tests run in English only. Do not modify the test setup for this task.

### Task 2: ServiceResult Strict Typing — Detailed Context

**Current State**: 50 instances of `ServiceResult<any>` across 18 files. The 95.3% of usages are already properly typed — this task closes the remaining 4.7%.

**ServiceResult definition** (`src/utils/ServiceResultBuilder.ts`):
```typescript
export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  code?: number;
  metadata?: Record<string, any>;
}
```

**EntityQueryResult** (`src/types/kg/entity.types.ts`):
```typescript
export interface EntityQueryResult {
  entities: Entity[];
  total: number;
  limit: number;
  offset: number;
}
```

**The Bug This Prevents**: In Epic 5, code review found 5 IPC handlers calling `queryEntities()` and treating `.data` as an array (`.data.length`), when the actual type is `EntityQueryResult` with `.data.entities`. Because `ServiceResult<any>` suppresses type checking, TypeScript couldn't catch this. Proper typing would make `result.data.length` a compile error.

**Files to modify** (by priority):

| File | Count | Types Needed |
|------|-------|-------------|
| `EntityServiceFacade.ts` | 5 | `BatchResult<Entity>`, `Entity[]` |
| `IntelligenceService.types.ts` + Facade | 4 | Define `LinkedInProfileExtraction`, `CompanyExtraction` or use `ExtractedEntity[]` |
| `RelationshipService.types.ts` | 3 | `NetworkData`, `MergeResult`, `RelationshipStats` |
| `ValidationService.ts` | 3 | `ValidationResult` (may already exist) |
| `types/services.ts` | 6 | Various — check each method's actual return |
| `types/ipc.ts` | 2 | Match handler return types |
| `SettingsService.ts` | 1 | `SettingValue \| null` |
| `SearchService.types.ts` | 1 | `NetworkStats` |
| Other services | 6 | Various per method |

**Approach**:
1. For each `ServiceResult<any>`, trace the actual runtime return value
2. If a proper type already exists, use it
3. If no type exists, define one in the appropriate `.types.ts` file
4. Use `ServiceResult<unknown>` ONLY as a last resort for truly polymorphic returns
5. Run `npm run typecheck` after each file to catch cascading issues

**CRITICAL**: Do NOT change the `ServiceResult` interface itself. Only change the generic parameter at each usage site.

**Exclude from count**: `MonitoringDecorator.ts` uses `ServiceResult<any>` in generic type constraints — this is intentional and correct. `entityHandlers.enhanced.example.ts` is an example file, not production code.

### Task 3: Sonner Cleanup — Detailed Context

**Current State**:
- `sonner` is NOT in `package.json` — never was a real dependency
- `react-hot-toast` (v2.5.2) is the actual toast library
- Zero files import `sonner` in `src/`
- The only sonner artifacts are:
  1. `tests/__mocks__/sonner.js` — unused mock file
  2. `vitest.config.ts` line ~196-198 — resolve alias pointing to that mock

**Why it exists**: Historical artifact. The mock was created to prevent import errors from a presumed transitive dependency. Investigation shows there is no transitive dependency — sonner was never pulled in.

**Approach**: Delete the mock file, remove the alias, run tests. This is the simplest of the 3 tasks.

**CAUTION**: The resolve alias is inside the `happy-dom` project config in `vitest.config.ts`. When removing it, preserve the `resolve.alias` object structure if other aliases exist in that section.

### Project Structure Notes

- Translation files: `src/renderer/src/i18n/locales/{en,fr}.json`
- Service types: `src/services/kg/*.types.ts`, `src/types/`
- Service facades: `src/services/kg/*Facade.ts`
- Vitest config: `vitest.config.ts` (root)
- Test mocks: `tests/__mocks__/`
- Validation scripts: `scripts/validate-i18n.cjs`

### References

- [Source: _bmad-output/implementation-artifacts/epic-5-retro-2026-02-15.md#Action Items]
- [Source: _bmad-output/implementation-artifacts/epic-5-retro-2026-02-15.md#Technical Debt Incurred]
- [Source: _bmad-output/implementation-artifacts/epic-5-retro-2026-02-15.md#Team Agreements]
- [Source: src/utils/ServiceResultBuilder.ts — ServiceResult<T> definition]
- [Source: src/types/kg/entity.types.ts — EntityQueryResult definition]
- [Source: scripts/validate-i18n.cjs — i18n validation script]
- [Source: vitest.config.ts lines 194-198 — sonner mock alias]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Debug Log References

- TypeScript error in EntityMergeService.ts: `deleteEntity` returns `ServiceResult<{deleted: boolean; entityId: string}>` not `ServiceResult<void>` — fixed by updating EntityServiceLike interface
- TypeScript error in BulkImportCSV.ts: `importFromCSV` returns a summary with numeric counts, not the full `BulkImportResult` with Entity arrays — fixed by defining `CSVImportSummary` interface
- Lint max-lines violations in LinkedInService.ts and EntityMergeService.ts caused by multi-line type expansion — fixed by collapsing signatures to single lines

### Completion Notes List

- Task 1: Added 87 missing French translations to fr.json. Validation passes 1636/1636 keys.
- Task 2: Replaced all `ServiceResult<any>` in production services/types with proper generics. Created `CSVImportSummary` interface for BulkImportCSV return type. Zero `ServiceResult<any>` remains in production code (excludes MonitoringDecorator generic constraints and example files).
- Task 3: Deleted `tests/__mocks__/sonner.js` and removed resolve alias from vitest.config.ts. Zero sonner references remain.
- Task 4: Full regression green — typecheck 0 errors, lint 5 pre-existing (0 new), 10,518 tests pass, i18n 1636/1636.
- Note: AC4.2 says "zero warnings" but there are 5 pre-existing lint issues (2 errors, 3 warnings) that predate this story. No new issues introduced.

### File List

**Modified:**
- `src/renderer/src/i18n/locales/fr.json` — 87 missing French translations added
- `src/services/kg/EntityServiceFacade.ts` — 5 ServiceResult<any> replaced
- `src/services/kg/IntelligenceService.types.ts` — 2 ServiceResult<any> replaced
- `src/services/kg/IntelligenceServiceFacade.ts` — 2 ServiceResult<any> replaced
- `src/services/kg/RelationshipService.types.ts` — 3 ServiceResult<any> replaced
- `src/services/kg/SearchService.types.ts` — 1 ServiceResult<any> replaced
- `src/services/kg/SettingsService.ts` — 1 ServiceResult<any> replaced
- `src/services/kg/ValidationService.ts` — 3 ServiceResult<any> replaced
- `src/services/kg/PathBookmarkService.ts` — 2 ServiceResult<any> replaced
- `src/services/kg/StructuredOutputValidator.ts` — 1 ServiceResult<any> replaced
- `src/services/kg/integrations/LinkedInService.ts` — 1 ServiceResult<any> replaced
- `src/services/kg/intelligence/EntityExtractionService.ts` — 2 ServiceResult<any> replaced
- `src/services/kg/workflows/BulkImportService.ts` — 1 ServiceResult<any> replaced, importFromCSV return type updated to CSVImportSummary
- `src/services/kg/workflows/BulkImportCSV.ts` — CSVImportSummary interface added, 2 ServiceResult<any> replaced
- `src/services/kg/workflows/EntityMergeService.ts` — 1 ServiceResult<any> replaced (deleteEntity return type)
- `src/types/services.ts` — 7 ServiceResult<any> replaced
- `src/types/ipc.ts` — 1 ServiceResult<any> replaced
- `vitest.config.ts` — sonner resolve alias removed

**Deleted:**
- `tests/__mocks__/sonner.js` — sonner phantom mock removed

### Change Log

| Change | File(s) | Reason |
|--------|---------|--------|
| Added 87 French translations | fr.json | AC1: i18n validation |
| Replaced ServiceResult<any> with strict types | 17 service/type files | AC2: Type safety |
| Created CSVImportSummary interface | BulkImportCSV.ts, BulkImportService.ts | AC2: Correct return type for CSV import |
| Deleted sonner mock + alias | sonner.js, vitest.config.ts | AC3: Remove phantom dependency |

