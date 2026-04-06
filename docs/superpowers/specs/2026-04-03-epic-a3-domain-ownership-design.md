# Epic A3: Domain Ownership and Capability Simplification — Design Spec

**Date**: 2026-04-03
**Epic**: Architecture Epic A3
**Status**: Approved

## Decisions

### D1: Duplicate Detection — DeduplicationService is canonical

**Problem**: 5 services overlap on "find duplicates" — DeduplicationService, DuplicateSearchService, DuplicateDetectionService, DuplicateReviewService, DuplicateScanService.

**Decision**:
- **DeduplicationService** is the canonical duplicate-finding API (5-stage pipeline: preprocessing → blocking → comparison → matching → clustering)
- **DuplicateReviewService** stays as UI-facing review/group management layer — it already wraps DeduplicationService
- **DuplicateSearchService** is deprecated — callers (EntityMergeService) should use DeduplicationService instead
- **DuplicateDetectionService** is deprecated — CSV-specific logic folds into BulkImportService or uses DeduplicationService
- **DuplicateScanService** (used by DuplicateDetectionService) is deprecated along with it

**Migration**: Add `@deprecated` to DuplicateSearchService and DuplicateDetectionService. Update EntityMergeService to use DeduplicationService for candidate finding. Update BulkImportService to use DeduplicationService. Do NOT delete deprecated services yet — just mark them and update primary callers.

### D2: Contact CRUD — ContactWorkflowService is the single entry point

**Problem**: Both ContactWorkflowService.createContact() and EntityServiceFacade.createEntity() can create contacts, but only ContactWorkflowService does dedup/validation.

**Decision**:
- **ContactWorkflowService** is the single entry point for contact creation/update
- **EntityServiceFacade** stays for non-contact entities (Tag, Company, Email, Phone, Meeting, etc.)
- **BulkImportService** should route contact creation through ContactWorkflowService's validation path

**Migration**: Update BulkImportService to use ContactWorkflowService for contact entities. EntityServiceFacade remains unchanged for generic entity CRUD.

### D3: WorkflowService → AIWorkflowService

**Problem**: WorkflowService.mergeEntities() and .bulkImport() duplicate EntityMergeService and BulkImportService.

**Decision**:
- Rename **WorkflowService → AIWorkflowService**
- Remove duplicate `mergeEntities()` and `bulkImport()` methods
- Keep `executeWorkflow()` (generic engine) and `extractAndCreateEntities()` (AI extraction)
- Update all references: types, imports, composition root, IPC handlers

### D4: Persistence Hygiene (A3.3)

- Move `embeddings_errors` table creation from EmbeddingService runtime to a database migration
- Move `connector_analytics` table creation from ConnectorAnalyticsService runtime to a database migration

## Implementation Scope

This spec covers 4 independent work items that can be done in parallel or sequence:

1. **Deprecate duplicate services + update callers** (D1)
2. **Route BulkImportService contact creation through ContactWorkflowService** (D2)
3. **Rename WorkflowService → AIWorkflowService** (D3)
4. **Migration files for embeddings_errors and connector_analytics** (D4)

## Success Criteria

1. Only DeduplicationService is called for duplicate finding in active code paths
2. DuplicateSearchService and DuplicateDetectionService marked @deprecated
3. BulkImportService routes contact creation through ContactWorkflowService
4. WorkflowService renamed to AIWorkflowService with duplicate methods removed
5. All runtime CREATE TABLE calls moved to migration files
6. All 13,700+ tests pass
