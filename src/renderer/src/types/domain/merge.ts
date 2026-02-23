// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge/Deduplication Domain Types
 *
 * Canonical type definitions for merge and deduplication operations.
 * All frontend types use camelCase naming convention.
 */

import type { EntityId } from './base';
import type { ContactFormData, EmailEntry, PhoneEntry } from './contact';

// =============================================================================
// Duplicate Detection Types
// =============================================================================

/**
 * A potential duplicate contact found during detection
 */
export interface DuplicateContact {
  id: EntityId;
  name: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  company?: string;
  companyName?: string;
  jobTitle?: string;
  notes?: string;
  linkedin?: string;
  confidence: number;
  matchScore?: number;
  matchReasons?: string[];
  matchingFields?: string[];
  // Multi-value fields
  emails?: Array<EmailEntry | { email: string; isPrimary?: boolean }>;
  phones?: Array<
    PhoneEntry | { phone: string; isPrimary?: boolean; type?: string }
  >;
}

/**
 * Analysis details from duplicate detection
 */
export interface DuplicateAnalysisDetails {
  emailMatches: number;
  nameMatches: number;
  phoneMatches: number;
  overallScore: number;
}

/**
 * Result of a duplicate check operation
 */
export interface DuplicateCheckResult {
  hasDuplicates: boolean;
  confidence: number;
  possibleDuplicates: DuplicateContact[];
  reasoning?: string;
  analysisDetails?: DuplicateAnalysisDetails;
}

// =============================================================================
// Merge Selection Types
// =============================================================================

/**
 * Field selection for merge operation (which source to use)
 */
export type FieldSource = 'existing' | 'new' | 'primary' | 'duplicate';

/**
 * Merge field selections
 */
export interface MergeSelections {
  firstName: FieldSource;
  lastName: FieldSource;
  phone: FieldSource;
  company: FieldSource;
  jobTitle: FieldSource;
  [key: string]: FieldSource;
}

/**
 * Generic field selections for merge operations
 */
export interface FieldSelections {
  [fieldName: string]: {
    sourceEntityId: EntityId;
    value: unknown;
  };
}

// =============================================================================
// Merge Workflow Types
// =============================================================================

/**
 * Merge action types
 */
export type MergeAction = 'merge' | 'create_new' | 'update' | 'skip';

/**
 * Merge strategy options
 */
export type MergeStrategy =
  | 'keep_primary'
  | 'keep_newest'
  | 'keep_oldest'
  | 'manual';

/**
 * Relationship handling during merge
 */
export interface RelationshipHandling {
  emails: 'merge' | 'replace' | 'keep_primary';
  phones: 'merge' | 'replace' | 'keep_primary';
  addresses: 'merge' | 'replace' | 'keep_primary';
  companies: 'merge' | 'replace' | 'keep_primary';
  notes: 'merge' | 'replace' | 'keep_primary';
}

/**
 * Workflow options for contact operations
 */
export interface WorkflowOptions {
  skipDuplicateCheck: boolean;
  skipCompanyExtraction: boolean;
  skipEnrichment: boolean;
  autoConfirm: boolean;
  enableNotifications: boolean;
  backgroundMode?: boolean;
  createMissingCompanies?: boolean;
}

/**
 * Confirmation data for duplicate resolution
 */
export interface ConfirmationData {
  title: string;
  message: string;
  contact: Partial<ContactFormData>;
  recommendations: string[];
}

// =============================================================================
// Merge Preview Types
// =============================================================================

/**
 * Field comparison for merge preview
 */
export interface FieldComparison {
  fieldName: string;
  values: Array<{
    entityId: EntityId;
    value: unknown;
    source: 'primary' | 'duplicate';
  }>;
  recommendedSource: string;
  confidence: number;
}

/**
 * Relationship summary for merge preview
 */
export interface RelationshipSummary {
  emails: number;
  phones: number;
  companies: number;
  addresses: number;
  socialProfiles: number;
  total: number;
}

/**
 * Merge preview result
 */
export interface MergePreview {
  primaryEntity: unknown;
  duplicateEntities: unknown[];
  fieldComparisons: FieldComparison[];
  relationshipSummary: RelationshipSummary;
  warnings: string[];
}

// =============================================================================
// Merge Result Types
// =============================================================================

/**
 * Result of a merge execution
 */
export interface MergeResult {
  mergedEntity: unknown;
  mergeHistoryId: EntityId;
  snapshotIds: EntityId[];
  deletedEntityIds: EntityId[];
  relationshipsTransferred: number;
}

/**
 * Validation result for merge operation
 */
export interface MergeValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  fieldIssues: Array<{
    fieldName: string;
    issue: string;
    severity: 'error' | 'warning';
  }>;
}

// =============================================================================
// Merge History Types
// =============================================================================

/**
 * Snapshot of a contact before merge
 */
export interface ContactSnapshot {
  id: EntityId;
  entityId: EntityId;
  entityType: string;
  snapshotData: unknown;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

/**
 * Merge history record
 */
export interface MergeHistory {
  id: EntityId;
  mergedEntityId: EntityId;
  sourceEntityIds: EntityId[];
  fieldSelections: FieldSelections;
  relationshipHandling?: RelationshipHandling;
  mergeStrategy: MergeStrategy;
  createdAt: string;
  undoAvailableUntil?: string;
  isUndone: boolean;
}

/**
 * Merge history list with pagination
 */
export interface MergeHistoryList {
  history: MergeHistory[];
  totalCount: number;
  hasMore: boolean;
}

// =============================================================================
// Undo Types
// =============================================================================

/**
 * Result of checking if undo is available
 */
export interface CanUndoResult {
  canUndo: boolean;
  reason?: string;
  expiresAt?: string;
}

/**
 * Result of an undo operation
 */
export interface UndoResult {
  restoredEntities: unknown[];
  deletedMergedEntityId: EntityId;
  relationshipsRestored: number;
}

// =============================================================================
// Deduplication Service Types
// =============================================================================

/**
 * Configuration for deduplication service
 */
export interface DeduplicationServiceConfig {
  enabled: boolean;
  threshold: number;
  prompt: string;
  checkFields: string[];
}
