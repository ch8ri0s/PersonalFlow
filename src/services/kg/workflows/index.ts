// SPDX-License-Identifier: EUPL-1.2
/**
 * Workflow Services Module
 * Exports all workflow-related services following Single Responsibility Principle
 */

// Contact workflow service
export { ContactWorkflowService } from './ContactWorkflowService';
export type {
  ContactCreationWorkflowOptions,
  ContactCreationResult,
} from './ContactWorkflowService';

// Contact relation service
export { ContactRelationService } from './ContactRelationService';

// Entity merge service
export { EntityMergeService } from './EntityMergeService';
export type {
  EntityMergeOptions,
  EntityMergeResult,
} from './EntityMergeService';

// Bulk import service
export { BulkImportService } from './BulkImportService';
export type {
  BulkImportOptions,
  BulkImportResult,
  BulkImportItem,
  BulkImportProgress,
} from './BulkImportService';

// Workflow execution service
export { WorkflowExecutionService } from './WorkflowExecutionService';
export type {
  WorkflowOptions,
  WorkflowStep,
  WorkflowCondition,
  WorkflowExecution,
  WorkflowExecutionResult,
} from './WorkflowExecutionService';
