# Story 5.11: Validate Architecture with CSV Scan Adapter

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer verifying the data source adapter architecture,
I want to implement a CSV scan adapter as the simplest possible second source,
So that the generic architecture is proven before investing in Outlook or LinkedIn.

## Acceptance Criteria

1. **Given** a CSV file has been uploaded and parsed **When** `CsvScanAdapter` processes the parsed rows **Then** it produces `DiscoveredContact[]` from the CSV data **And** each contact has email, name (if available), `occurrence_count=1`, and company extraction from email domain

2. **Given** CSV contacts are processed by `CsvScanAdapter` **When** the orchestrator completes **Then** suggestions appear in `ai_suggestions` with `source_context = 'csv_import'` **And** the generic `DataSourcePanel` renders them correctly with CSV icon and display name

3. **Given** a contact `john@example.com` already has a pending suggestion from Gmail scan **When** CSV import discovers the same `john@example.com` **Then** the CSV adapter's orchestrator skips it via `ScanSkipCache` cross-source check **And** no duplicate suggestion is created

4. **Given** the CSV adapter is fully implemented **Then** it consists of approximately `CsvScanAdapter.ts` (~80 lines) and config entry (~15 lines) **And** zero new IPC handlers, zero new frontend components, zero new hooks, zero new DB migrations were needed (the generic `data_source_scan_state` table from Story 5.9 accepts `source_id = 'csv'` via its TEXT PRIMARY KEY) **And** this validates the architecture's goal of less than 500 lines per new source

## Tasks / Subtasks

- [x] Task 1: Implement CsvScanAdapter (AC: #1)
  - [x] 1.1: Create `CsvScanAdapter` implementing `DataSourceScanAdapter`
  - [x] 1.2: `isReady()` returns true when parsed CSV data is available
  - [x] 1.3: `getUserIdentifier()` returns null (no authenticated user for CSV)
  - [x] 1.4: `fetchPage()` returns all parsed rows in a single page (no pagination)
  - [x] 1.5: `extractContacts()` maps CSV rows to `DiscoveredContact[]` with email, name, company extraction
  - [x] 1.6: `classifyError()` returns `'fatal'` for all errors (no retry needed for CSV)
  - [x] 1.7: `refreshAuth()` returns false (no auth for CSV)
  - [x] 1.8: `getLastScanTimestamp()` / `storeLastScanTimestamp()` return null / no-op (no incremental)

- [x] Task 2: Register CSV data source config (AC: #2)
  - [x] 2.1: Add `'csv'` to `DataSourceId` union type in `src/types/dataSource.ts`
  - [x] 2.2: Add CSV config entry: `auth_method: 'none'`, `supports_incremental_scan: false`, `supports_cancel: false`, `has_rate_limits: false`
  - [x] 2.3: Set icon and display_name for CSV source

- [x] Task 3: Integrate with existing CSV parsing (AC: #1)
  - [x] 3.1: Accept pre-parsed CSV data (from `BulkImportService` or direct file read)
  - [x] 3.2: Map CSV columns to contact fields (email required, name optional)
  - [x] 3.3: Apply `CompanyExtractionService` for domain-based company extraction

- [x] Task 4: Verify cross-source dedup (AC: #3)
  - [x] 4.1: Write test: Gmail suggestion exists, CSV import same email, verify skip
  - [x] 4.2: Write test: KG contact exists, CSV import same email, verify skip
  - [x] 4.3: Write test: Blocklist email, CSV import same email, verify skip

- [x] Task 5: Verify end-to-end flow (AC: #2)
  - [x] 5.1: CSV adapter → orchestrator → suggestion pipeline → `ai_suggestions` table
  - [x] 5.2: Verify `source_context = 'csv_import'` on created suggestions
  - [x] 5.3: Verify `DataSourcePanel` renders CSV suggestions with correct icon

- [x] Task 6: Validate minimal footprint (AC: #4)
  - [x] 6.1: Count lines of code in `CsvScanAdapter.ts` (target: ~80 lines) — actual: 93 lines
  - [x] 6.2: Count lines added to `dataSource.ts` config (target: ~15 lines) — actual: 15 lines
  - [x] 6.3: Verify no new IPC handlers were created
  - [x] 6.4: Verify no new frontend components were created
  - [x] 6.5: Verify no new hooks were created
  - [x] 6.6: Verify no new DB migrations were created
  - [x] 6.7: Document total lines added for architecture validation — ~108 lines total (well under 500-line goal)

- [x] Task 7: Add i18n keys (AC: #2)
  - [x] 7.1: Add `datasource.csv.display_name` to `en.json` and `fr.json`
  - [x] 7.2: Add `datasource.csv.scan_button`, `datasource.csv.scan_complete` etc.

- [x] Task 8: Test coverage
  - [x] 8.1: Unit tests for `CsvScanAdapter.extractContacts()` with various CSV formats
  - [x] 8.2: Unit tests for `CsvScanAdapter.fetchPage()` single-page behavior
  - [x] 8.3: Integration test: full CSV scan → suggestions flow
  - [x] 8.4: Integration test: cross-source dedup with Gmail + CSV

## Dev Notes

### DO NOT REINVENT - These Already Exist

| What | Location | Use Instead Of |
| --- | --- | --- |
| DataSourceScanAdapter | `src/services/kg/integrations/scanning/DataSourceScanAdapter.ts` (Story 5.9) | New interface |
| DataSourceScanOrchestrator | `src/services/kg/integrations/scanning/DataSourceScanOrchestrator.ts` (Story 5.9) | New orchestrator |
| ScanSkipCache | `src/services/kg/integrations/scanning/ScanSkipCache.ts` (Story 5.9) | New skip cache |
| DataSourceConfig | `src/types/dataSource.ts` (Story 5.9) | New config type |
| DataSourcePanel | `src/renderer/src/components/DataSource/DataSourcePanel.tsx` (Story 5.10) | New UI |
| registerDataSourceHandlers | `src/electron/handlers/migrated/dataSourceHandlers.ts` (Story 5.10) | New IPC handlers |
| useDataSourceScan | `src/renderer/src/hooks/integrations/useDataSourceScan.ts` (Story 5.10) | New hooks |
| CompanyExtractionService | `src/services/kg/integrations/CompanyExtractionService.ts` | Custom company extraction |
| BulkImportService | `src/services/kg/workflows/BulkImportService.ts` | Custom CSV parsing — NOTE: `BulkImportService.source` defaults to `'bulk_import'`, NOT `'csv_import'`. The CsvScanAdapter is a DISTINCT import path using `source_context = 'csv_import'` through the adapter pipeline. Do NOT conflate these two flows. |
| ContactSuggestionPipeline | `src/services/kg/integrations/ContactSuggestionPipeline.ts` | Custom suggestion creation |

### CRITICAL: This Story is a Validation Exercise

The primary purpose of this story is to **prove** the adapter architecture works end-to-end. If the CSV adapter requires ANY of the following, the architecture needs revision:

- New IPC handlers beyond what `registerDataSourceHandlers()` provides
- New React components beyond `DataSourcePanel`
- New frontend hooks beyond `useDataSourceScan()`
- New database migrations
- Modifications to the orchestrator or skip cache

If any of these are needed, document the gap and create a follow-up task in Story 5.9 to fix the architecture.

### CsvScanAdapter Design

```typescript
// src/services/kg/integrations/scanning/adapters/CsvScanAdapter.ts
import type { DataSourceScanAdapter, ScanPage, ScanErrorCategory } from '../DataSourceScanAdapter';
import type { DiscoveredContact } from '../ScanProgress.types';
import { CompanyExtractionService } from '../../CompanyExtractionService';

interface CsvRow {
  email: string;
  name?: string;
  first_name?: string;
  last_name?: string;
}

export class CsvScanAdapter implements DataSourceScanAdapter<CsvRow> {
  readonly source_id = 'csv';
  readonly source_context = 'csv_import';
  private rows: CsvRow[];
  private companyService: CompanyExtractionService;

  constructor(rows: CsvRow[], companyService: CompanyExtractionService) {
    this.rows = rows;
    this.companyService = companyService;
  }

  async isReady(): Promise<boolean> {
    return this.rows.length > 0;
  }

  async getUserIdentifier(): Promise<string | null> {
    return null; // No authenticated user for CSV
  }

  async fetchPage(): Promise<ScanPage<CsvRow>> {
    return { items: this.rows }; // Single page, all rows at once
  }

  extractContacts(items: CsvRow[]): DiscoveredContact[] {
    const now = new Date().toISOString();
    return items
      .filter(row => row.email && typeof row.email === 'string')
      .map(row => {
        const name = row.name || [row.first_name, row.last_name].filter(Boolean).join(' ') || undefined;
        const company = this.companyService.extractCompanyFromEmail(row.email);
        return {
          email: row.email.toLowerCase(),
          name,
          first_seen_at: now,
          last_seen_at: now,
          occurrence_count: 1,
          company: company ? {
            domain: company.domain,
            company_name: company.company_name,
            confidence: company.confidence,
            source: company.source, // 'domain' — matches CompanyExtraction type
          } : undefined,
        };
      });
  }

  classifyError(): ScanErrorCategory {
    return 'fatal'; // No retry for CSV
  }

  async refreshAuth(): Promise<boolean> {
    return false; // No auth
  }

  async getLastScanTimestamp(): Promise<string | null> {
    return null; // No incremental
  }

  async storeLastScanTimestamp(): Promise<void> {
    // No-op
  }
}
```

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend: `snake_case` (source_id, source_context, csv_import)
- Frontend: `camelCase` (sourceId, sourceContext, csvImport)

**Validation Target:**

- `CsvScanAdapter.ts`: ~80 lines
- Config entry in `dataSource.ts`: ~15 lines
- Registration wiring: ~5 lines
- **Total new code: ~100 lines** (validates <500 line goal per new source)

### Two Distinct CSV Import Paths

The codebase has TWO ways to import CSV contacts — do NOT confuse them:

1. **`BulkImportService`** (`src/services/kg/workflows/BulkImportService.ts`) — Direct import into KG entities. Uses `source: 'bulk_import'`. Creates entities immediately without suggestion review.
2. **`CsvScanAdapter`** (this story) — Routes through adapter → orchestrator → suggestion pipeline. Uses `source_context: 'csv_import'`. Creates suggestions for user review before KG creation.

The CsvScanAdapter accepts pre-parsed CSV rows (which MAY come from `BulkImportService`/`CSVParserService` for parsing only) but follows the adapter pipeline, not the bulk import pipeline.

### CompanyExtractionService Constructor

`CompanyExtractionService` (261 lines) may require dependencies for KG company matching (`matched_company_id`). Inject it via constructor rather than instantiating inline. The actual `CompanyExtraction` return type includes: `{ domain, company_name, confidence, source: 'domain', matched_company_id? }`.

### Dependency on Previous Stories

- **Story 5.9**: `DataSourceScanAdapter` interface, `DataSourceScanOrchestrator`, `ScanSkipCache`, `DataSourceConfig` (incl. `data_source_scan_state` table with `source_id TEXT PRIMARY KEY` accepting `'csv'`) must all exist
- **Story 5.10**: Generic IPC handlers, frontend hooks, and `DataSourcePanel` must exist

### Files to Create

```
src/services/kg/integrations/scanning/adapters/CsvScanAdapter.ts
tests/unit/services/integrations/scanning/CsvScanAdapter.test.ts
tests/integration/csv-scan-adapter.test.ts
```

### Files to Modify

```
src/types/dataSource.ts                     # Add 'csv' to DataSourceId + config
src/renderer/src/i18n/locales/en.json       # Add datasource.csv.* keys
src/renderer/src/i18n/locales/fr.json       # Add datasource.csv.* keys
```

### Pre-mortem Risk Analysis

| Risk | Severity | Mitigation |
| --- | --- | --- |
| CSV adapter needs orchestrator changes | High | This means architecture is wrong — fix Story 5.9 |
| CSV adapter needs new IPC handlers | High | This means architecture is wrong — fix Story 5.10 |
| Company extraction fails on CSV emails | Low | Same logic as Gmail — well-tested already |
| Cross-source dedup doesn't work | Medium | Test specifically with Gmail + CSV overlap |
| CSV parsing variations (separators, encodings) | Low | Delegate to BulkImportService or accept pre-parsed data |

### References

- [Source: _bmad-output/implementation-artifacts/5-9-data-source-scan-adapter-backend.md] - Backend adapter
- [Source: _bmad-output/implementation-artifacts/5-10-generic-ipc-and-frontend.md] - Frontend generics
- [Source: src/services/kg/workflows/BulkImportService.ts] - Existing CSV parsing
- [Source: src/services/kg/integrations/CompanyExtractionService.ts] - Company extraction

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

No issues encountered. All tests passed on first run. Architecture validation successful — zero modifications needed to orchestrator, skip cache, IPC handlers, frontend components, hooks, or DB migrations.

### Completion Notes List

- Implemented `CsvScanAdapter` (93 lines) implementing `DataSourceScanAdapter<CsvRow>` interface
- Registered `'csv'` in `DataSourceId` union type with full config (icon: `file-spreadsheet`, auth: `none`)
- Added i18n keys for `datasource.csv.*` in both `en.json` and `fr.json`
- 18 unit tests covering all adapter methods including edge cases (empty emails, various name formats, email lowercasing)
- 9 integration tests covering end-to-end orchestrator flow and cross-source dedup (Gmail pending + KG contact + blocklist)
- Architecture validation: ~108 total new lines, 0 new IPC handlers, 0 new components, 0 new hooks, 0 new migrations
- CompanyExtractionService injected via constructor (not instantiated inline) per Dev Notes guidance

### Change Log

- 2026-02-14: Story 5.11 implemented — CsvScanAdapter validates adapter architecture with ~108 lines total new code

### File List

#### Created
- `src/services/kg/integrations/scanning/adapters/CsvScanAdapter.ts`
- `tests/unit/services/integrations/scanning/CsvScanAdapter.test.ts`
- `tests/integration/csv-scan-adapter.test.ts`

#### Modified
- `src/types/dataSource.ts` — Added `'csv'` to DataSourceId union + CSV config entry
- `src/renderer/src/i18n/locales/en.json` — Added `datasource.csv.*` i18n keys
- `src/renderer/src/i18n/locales/fr.json` — Added `datasource.csv.*` i18n keys
