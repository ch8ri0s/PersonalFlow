// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the Bulk Import IPC handler factory functions.
 *
 * Replaces the previous dependency on the deprecated `Services` aggregate
 * (30+ `any | null` fields from src/types/serviceManager.ts) with a typed
 * interface containing only the six fields the bulk-import handlers actually
 * consume. Missing-field bugs are caught at compile time instead of failing
 * at runtime, and the dependency surface of this handler is explicit.
 *
 * Mirrors the per-handler-domain narrow-interface pattern established by
 * PR #253 for the Apple Contacts plugin
 * (src/plugins/apple-contacts/handlers/handler-services.types.ts) and the
 * Phase 3.1 pilots (system, search, entity handlers) plus subsequent
 * batches (merge, network, contact-workflow, duplicate, etc.).
 *
 * Field names match the corresponding `Services` properties exactly so the
 * wide aggregate is structurally assignable to this narrow interface — the
 * call site in src/electron/handlers/registerHandlers.ts needs no change.
 *
 * Phase 3.1 wider — batch 7. NOTE: bulkImportHandlers.ts is currently the
 * largest remaining handler file (794 LOC); the file split itself is
 * tracked separately for Phase 2 god-class splitting and is intentionally
 * out of scope here.
 */

import type { CSVParserService } from '../../../services/kg/workflows/CSVParserService';

export interface BulkImportHandlerServices {
  /**
   * BulkImportService — orchestrates the CSV bulk import lifecycle.
   * Backs `bulk-import:upload-csv` (createImportSession),
   * `bulk-import:configure-mapping` (saveColumnMappings),
   * `bulk-import:validate` (saveValidationResult),
   * `bulk-import:execute` (bulkImport with abort_signal), and
   * `bulk-import:get-history` (getImportHistory).
   *
   * Kept as `any | null` (matching the legacy `Services` field): tightening
   * to the concrete class surfaces pre-existing call-site shape drift —
   * the IPC schema for `mappings` omits `csv_column_index`, the handler
   * passes a plain `Record<string, any>` to `saveValidationResult`, and
   * `BulkImportItem.entity_type` is the literal `EntityType` enum where
   * the handler hard-codes the string `'Contact'`. Fixing those is a
   * separate schema-vs-service-shape reconciliation.
   */
  bulkImportService: any | null;

  /**
   * CSVParserService — parses CSV files / content into preview rows.
   * Backs `bulk-import:upload-csv` (parseCSVFile / parseCSVContent),
   * `bulk-import:get-preview` (generatePreview), and the re-parse step
   * inside `bulk-import:validate` and `bulk-import:execute`.
   */
  csvParserService: CSVParserService | null;

  /**
   * ColumnMappingService — auto-detects and validates CSV column-to-field
   * mappings. Backs `bulk-import:auto-detect-mappings` (autoDetectMappings)
   * and `bulk-import:configure-mapping` (validateMappings).
   *
   * Kept as `any | null`: the IPC `configureMapping` schema omits
   * `csv_column_index` which the concrete `ColumnMapping` type requires.
   * Reconciling the schema with the service-layer `ColumnMapping` shape is
   * tracked separately.
   */
  columnMappingService: any | null;

  /**
   * ValidationService — validates transformed contact rows and produces
   * downloadable error reports. Backs `bulk-import:validate`
   * (validateBatchContacts) and `bulk-import:generate-error-report`
   * (generateErrorReport).
   *
   * Kept as `any | null`: the IPC `generateErrorReport` schema types
   * `validation_result` as `Record<string, any>` while the service
   * requires the concrete `ValidationResult` shape (session_id,
   * valid_count, error_count, duplicate_count, ...). Reconciling the
   * schema is tracked separately.
   */
  validationService: any | null;

  /**
   * Workflow-flavoured DuplicateDetectionService — backs the
   * `bulk-import:detect-duplicates` channel via batchDetectDuplicates().
   *
   * Typed as `any | null` (matching the legacy `Services.duplicateDetectionService`
   * field) rather than the concrete class. The workflows-flavoured
   * `DuplicateDetectionService` (src/services/kg/workflows/DuplicateDetectionService.ts)
   * is distinct from the Story 4.1 `DuplicateDetectionServiceInterface` used
   * by `kgDuplicateDetectionService` and exposes a different surface; pulling
   * in the concrete class would also drag `BaseService` plumbing this handler
   * does not need. Tightening it is a separate cleanup tracked under the
   * workflow-services typing thread.
   */
  duplicateDetectionService: any | null;

  /**
   * EntityService facade alias (`Services.entityService`, distinct from
   * `kgEntityService`). Used by `bulk-import:validate`,
   * `bulk-import:execute`, `bulk-import:get-progress`, and
   * `bulk-import:get-session` to fetch the session entity (`getEntity`).
   *
   * Typed as `any | null` (matching the legacy `Services` field and the
   * narrow interface in entity-services.types.ts) because the published
   * `EntityService` interface in EntityService.types.ts omits methods that
   * other handlers consume; tightening it is the same service-layer
   * cleanup tracked under the entity-services narrowing thread.
   */
  entityService: any | null;
}
