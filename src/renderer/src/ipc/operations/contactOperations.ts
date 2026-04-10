// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact IPC Operations
 *
 * Type definitions for all contact-related IPC operations.
 * These types ensure compile-time safety for IPC calls.
 *
 * Usage with IPC Client Factory:
 *   import { createIPCClient } from '../createIPCClient';
 *   import type { ContactOperations } from './contactOperations';
 *
 *   const contactClient = createIPCClient<ContactOperations>('contact');
 *   const result = await contactClient.getById('uuid');
 */

import type { ServiceResult } from '../createIPCClient';
import type {
  Contact,
  CreateContactInput,
  UpdateContactInput,
  PaginatedResult,
  ListQueryParams,
  ExportOptions,
  ExportResult,
  ImportOptions,
  ImportResult,
} from '../../services/domain/types';

// =============================================================================
// Bulk Operation Types
// =============================================================================

/**
 * Result of a single operation within a bulk action
 */
export interface BulkOperationItemResult {
  id: string;
  success: boolean;
  error?: string;
}

/**
 * Common result structure for bulk operations
 */
export interface BulkOperationResult {
  total: number;
  successful: number;
  failed: number;
  results: BulkOperationItemResult[];
}

/**
 * Result of bulk delete operation (extends with snapshots for undo)
 */
export interface BulkDeleteResult extends BulkOperationResult {
  snapshots?: Array<{ id: string; data: unknown }>;
}

/**
 * Result of bulk export operation
 */
export interface BulkExportResult {
  exportedCount: number;
  requestedCount: number;
  format: 'csv' | 'json' | 'vcard';
  // CSV format
  headers?: string[];
  rows?: string[][];
  // vCard format
  content?: string;
  // JSON format
  contacts?: unknown[];
}

/**
 * Tag operation type for bulk updates
 */
export type TagOperation = 'add' | 'remove' | 'set';

/**
 * Contact operations available through IPC.
 * Each method corresponds to an IPC channel: contact:${methodName}
 */
export interface ContactOperations {
  /**
   * Get a contact by ID
   * Channel: contact:getById
   */
  getById: (id: string) => Promise<ServiceResult<Contact>>;

  /**
   * Get all contacts with optional pagination and filtering
   * Channel: contact:getAll
   */
  getAll: (
    params?: ListQueryParams
  ) => Promise<ServiceResult<PaginatedResult<Contact>>>;

  /**
   * Create a new contact
   * Channel: contact:create
   */
  create: (data: CreateContactInput) => Promise<ServiceResult<Contact>>;

  /**
   * Update an existing contact
   * Channel: contact:update
   */
  update: (params: {
    id: string;
    data: UpdateContactInput;
  }) => Promise<ServiceResult<Contact>>;

  /**
   * Delete a contact (soft delete)
   * Channel: contact:delete
   */
  delete: (id: string) => Promise<ServiceResult<void>>;

  /**
   * Search contacts by text query
   * Channel: contact:search
   */
  search: (params: {
    query: string;
    limit?: number;
  }) => Promise<ServiceResult<Contact[]>>;

  /**
   * Search contacts by email
   * Channel: contact:searchByEmail
   */
  searchByEmail: (email: string) => Promise<ServiceResult<Contact[]>>;

  /**
   * Search contacts by phone
   * Channel: contact:searchByPhone
   */
  searchByPhone: (phone: string) => Promise<ServiceResult<Contact[]>>;

  /**
   * Find duplicate contacts for a given contact
   * Channel: contact:findDuplicates
   */
  findDuplicates: (contactId: string) => Promise<ServiceResult<Contact[]>>;

  /**
   * Export contacts to file
   * Channel: contact:export
   */
  export: (options: ExportOptions) => Promise<ServiceResult<ExportResult>>;

  /**
   * Import contacts from file
   * Channel: contact:import
   */
  import: (params: {
    filePath: string;
    options: ImportOptions;
  }) => Promise<ServiceResult<ImportResult>>;

  /**
   * Get contacts for a specific company
   * Channel: contact:getByCompany
   */
  getByCompany: (companyId: string) => Promise<ServiceResult<Contact[]>>;

  /**
   * Get navigation (previous/next) for a contact
   * Channel: contact:getNavigation
   */
  getNavigation: (contactId: string) => Promise<
    ServiceResult<{
      previousId?: string;
      nextId?: string;
    }>
  >;

  /**
   * Get deduplication configuration
   * Channel: contact:getDeduplicationConfig
   */
  getDeduplicationConfig: () => Promise<ServiceResult<Record<string, unknown>>>;

  /**
   * Auto-tag a contact based on AI analysis
   * Channel: contact:autoTag
   */
  autoTag: (contactId: string) => Promise<ServiceResult<string[]>>;

  /**
   * Change company for a contact — closes previous employment
   * Channel: contact:changeCompany
   */
  changeCompany: (params: {
    contactId: string;
    companyId?: string;
    companyName?: string;
    jobTitle?: string;
  }) => Promise<ServiceResult<{ relationId: string; companyId: string }>>;

  /**
   * Add a note to a contact or entity
   * Channel: contact:addNote
   */
  addNote: (params: {
    contactId: string;
    content: string;
    title?: string;
    format?: string;
  }) => Promise<ServiceResult<{ id: string; content: string; title?: string }>>;

  /**
   * Delete a note
   * Channel: contact:deleteNote
   */
  deleteNote: (params: {
    noteId: string;
  }) => Promise<ServiceResult<void>>;

  // =============================================================================
  // Bulk Operations (Story 1.13)
  // =============================================================================

  /**
   * Bulk delete multiple contacts
   * Channel: contact:bulkDelete
   */
  bulkDelete: (params: {
    contactIds: string[];
  }) => Promise<ServiceResult<BulkDeleteResult>>;

  /**
   * Bulk update tags on multiple contacts
   * Channel: contact:bulkUpdateTags
   */
  bulkUpdateTags: (params: {
    contactIds: string[];
    tags: string[];
    operation: TagOperation;
  }) => Promise<ServiceResult<BulkOperationResult>>;

  /**
   * Bulk export contacts to a specified format
   * Channel: contact:bulkExport
   */
  bulkExport: (params: {
    contactIds: string[];
    format?: 'csv' | 'json' | 'vcard';
  }) => Promise<ServiceResult<BulkExportResult>>;

  /**
   * Bulk restore contacts from snapshots (undo bulk delete)
   * Channel: contact:bulkRestore
   */
  bulkRestore: (params: {
    snapshots: Array<{ id: string; data: unknown }>;
  }) => Promise<ServiceResult<BulkOperationResult>>;
}

/**
 * Extended contact operations that use the entity API directly
 * These map to window.kg.entity.* methods
 */
export interface ContactEntityOperations {
  /**
   * Get a contact entity by ID
   * Uses: window.kg.entity.get
   */
  get: (params: { id: string }) => Promise<ServiceResult<Contact>>;

  /**
   * Create a contact entity
   * Uses: window.kg.entity.create
   */
  create: (params: {
    type: 'Contact';
    data: CreateContactInput;
  }) => Promise<ServiceResult<Contact>>;

  /**
   * Update a contact entity
   * Uses: window.kg.entity.update
   */
  update: (params: {
    id: string;
    updates: UpdateContactInput;
  }) => Promise<ServiceResult<Contact>>;

  /**
   * Delete a contact entity
   * Uses: window.kg.entity.delete
   */
  delete: (params: { id: string }) => Promise<ServiceResult<void>>;

  /**
   * Get contacts by type with filtering
   * Uses: window.kg.entity.getByType
   */
  getByType: (params: {
    type: 'Contact';
    filters?: Record<string, unknown>;
    sort?: { field: string; direction: 'asc' | 'desc' }[];
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<{ entities: Contact[]; total: number }>>;
}
