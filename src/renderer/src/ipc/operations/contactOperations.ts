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
 * Result of bulk delete operation (extends with snapshots for undo).
 * Snapshots are camelCase in the renderer (`deletedAt`); the IPC client's
 * key transform converts to the backend's `deleted_at` when they are sent
 * back through `bulkRestore`.
 */
export interface BulkDeleteResult extends BulkOperationResult {
  snapshots?: Array<{ id: string; deletedAt: string }>;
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
   * Import contacts from file or raw data
   * Channel: contact:import
   */
  import: (params: any) => Promise<ServiceResult<any>>;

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
  deleteNote: (params: { noteId: string }) => Promise<ServiceResult<void>>;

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
    snapshots: Array<{ id: string; deletedAt: string }>;
  }) => Promise<ServiceResult<BulkOperationResult>>;

  // =============================================================================
  // Detail & Notes Operations (Step 4.3)
  // =============================================================================

  /**
   * Get hydrated contact detail with employment and notes
   * Channel: contact:getDetail
   */
  getDetail: (params: {
    id: string;
    includeEmployment?: boolean;
    includeNotes?: boolean;
    includeLastInteraction?: boolean;
  }) => Promise<
    ServiceResult<{
      contact: Contact;
      employment: unknown[];
      notes?: unknown[];
      lastInteraction?: unknown;
    }>
  >;

  /**
   * Get notes for a contact
   * Channel: contact:getNotes
   */
  getNotes: (params: {
    contactId: string;
  }) => Promise<ServiceResult<unknown[]>>;

  /**
   * Get available tags across all contacts
   * Channel: contact:getAvailableTags
   */
  getAvailableTags: (params: {
    search?: string;
    limit?: number;
  }) => Promise<ServiceResult<{ tags: string[]; total?: number }>>;

  /**
   * Update tags on a contact
   * Channel: contact:updateTags
   */
  updateTags: (params: {
    contactId: string;
    tags: string[];
    operation: TagOperation;
  }) => Promise<ServiceResult<{ tags: string[]; contactId?: string }>>;

  /**
   * Update employment relationship
   * Channel: contact:updateEmployment
   */
  updateEmployment: (params: {
    contactId: string;
    relationId: string;
    jobTitle?: string;
    startDate?: string;
    endDate?: string;
    isCurrent?: boolean;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Get contact relationships
   * Channel: contact:getRelationships
   */
  getRelationships: (params: {
    contactId: string;
  }) => Promise<ServiceResult<unknown[]>>;

  /**
   * Check for duplicate contacts before creation
   * Channel: contact:checkDuplicates
   */
  checkDuplicates: (params: Record<string, unknown>) => Promise<
    ServiceResult<{
      hasDuplicates: boolean;
      confidence: number;
      possibleDuplicates: unknown[];
      reasoning?: string;
    }>
  >;

  /**
   * Batch fetch last interactions for a list of contacts
   * Channel: contact:batchLastInteractions
   */
  batchLastInteractions: (params: {
    contactIds: string[];
  }) => Promise<ServiceResult<Record<string, unknown>>>;
}

// =============================================================================
// Streamlined Contact Operations (colon-separated channels)
// =============================================================================

/**
 * Streamlined contact operations.
 * These use channels with colons: contact:streamlined:METHOD
 * Requires createIPCClient('contact:streamlined')
 */
export interface ContactStreamlinedOperations {
  create: (params: {
    streamlinedData: Record<string, unknown>;
    workflowOptions?: Record<string, unknown>;
  }) => Promise<ServiceResult<unknown>>;

  validate: (
    params: Record<string, unknown>
  ) => Promise<
    ServiceResult<{ isValid: boolean; errors: Record<string, string> }>
  >;

  checkDuplicates: (params: Record<string, unknown>) => Promise<
    ServiceResult<{
      hasDuplicates: boolean;
      confidence: number;
      possibleDuplicates: unknown[];
    }>
  >;

  /**
   * Company confirmation workflow after contact creation
   * Channel: contact:streamlined:companyConfirmation
   */
  companyConfirmation: (params: {
    contactData: Record<string, unknown>;
    companyDecision: Record<string, unknown>;
    workflowOptions?: Record<string, unknown>;
  }) => Promise<ServiceResult<unknown>>;
}

/**
 * Quick contact creation operations.
 * Channel: contact:quick:METHOD
 */
export interface ContactQuickOperations {
  create: (params: Record<string, unknown>) => Promise<ServiceResult<unknown>>;
}

/**
 * Batch contact operations.
 * Channel: contact:batch:METHOD
 */
export interface ContactBatchOperations {
  create: (params: {
    contacts: unknown[];
    options?: Record<string, unknown>;
  }) => Promise<ServiceResult<unknown>>;
}

/**
 * Workflow operations used by contact hooks.
 * Channel: kg:workflow:METHOD
 */
export interface WorkflowContactOperations {
  updateContact: (params: {
    contactId: string;
    contactData: Record<string, unknown>;
    addEmails?: unknown[];
    removeEmails?: string[];
    updateEmails?: unknown[];
    addPhones?: unknown[];
    removePhones?: string[];
    updatePhones?: unknown[];
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Create a new contact through the workflow service
   * Channel: kg:workflow:createContact
   */
  createContact: (params: {
    contact_data: Record<string, unknown>;
    create_relations?: boolean;
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Merge multiple entities into a primary entity
   * Channel: kg:workflow:mergeEntities
   */
  mergeEntities: (params: {
    primaryEntityId: string;
    duplicateEntityIds: string[];
  }) => Promise<ServiceResult<unknown>>;

  /**
   * Epic 46: scan connected Gmail + synced calendar metadata for tag links,
   * creating `tagged_with` suggestions in the inbox.
   * Channel: kg:workflow:runEmailTagExtraction
   */
  runEmailTagExtraction: (params?: {
    limit?: number;
    confidenceFloor?: number;
    maxSuggestions?: number;
  }) => Promise<ServiceResult<unknown>>;
}

/**
 * Entity operations used by contact hooks (via window.kg.entity.*).
 */
export interface EntityDirectOperations {
  get: (params: { id: string }) => Promise<ServiceResult<any>>;
  update: (params: {
    id: string;
    updates: Record<string, unknown>;
  }) => Promise<ServiceResult<any>>;
  delete: (params: { id: string }) => Promise<ServiceResult<any>>;
  getCascadeImpact: (params: { id: string }) => Promise<ServiceResult<any>>;
  restore: (params: {
    id: string;
    deletedAt: string;
  }) => Promise<ServiceResult<any>>;
  getByType: (params: {
    type: string;
    lightweight?: boolean;
    filters?: Record<string, any>;
    sort?: Array<{ field: string; direction: 'asc' | 'desc' }>;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<{ entities: any[]; total: number }>>;

  /** Create a new entity of the specified type */
  create: (params: {
    type: string;
    data: Record<string, unknown>;
  }) => Promise<ServiceResult<any>>;

  /** Get navigation (previous/next) for an entity */
  navigation: (params: {
    currentId: string;
    type?: string;
  }) => Promise<ServiceResult<any>>;

  /** Get multiple entities by their IDs */
  getBatch: (params: { ids: string[] }) => Promise<ServiceResult<any[]>>;
}

/**
 * Entity invoke operations (via window.kg.invoke('entity:*')).
 * These are NOT direct API calls — they use the invoke channel pattern.
 */
export interface EntityInvokeOperations {
  /** Update a note entity */
  updateNote: (params: {
    noteId: string;
    content?: string;
    title?: string;
    format?: string;
  }) => Promise<ServiceResult<any>>;
}

/**
 * One `kg:search:contacts` hit (Story 90.4). The client converts keys to
 * camelCase; `properties` is the entity's property bag.
 */
export interface ContactSearchHit {
  entity: {
    id: string;
    type: string;
    name: string;
    properties: Record<string, unknown>;
  };
  score?: number;
}

/**
 * Search operations used by contact hooks.
 * Channel: kg:search:METHOD
 */
export interface SearchOperations {
  fullText: (params: {
    query: string;
    entityTypes?: string[];
    limit?: number;
  }) => Promise<ServiceResult<any[]>>;

  /**
   * Story 90.4: the contacts search box — text ∪ phone (any formatting),
   * deterministic, no model. Channel: kg:search:contacts.
   */
  contacts: (params: {
    query: string;
    entityTypes?: string[];
    limit?: number;
  }) => Promise<ServiceResult<ContactSearchHit[]>>;

  /** Semantic search across entities */
  semantic: (params: {
    query: string;
    entity_types?: string[];
    limit?: number;
    threshold?: number;
    use_embeddings?: boolean;
    include_relations?: boolean;
  }) => Promise<ServiceResult<any[]>>;

  /** Hybrid search (BM25 + vector RRF fusion) across entities */
  hybrid: (params: {
    query: string;
    entity_types?: string[];
    top_k?: number;
    candidate_multiplier?: number;
    rrf_k?: number;
    heading_boost?: number;
    mmr_lambda?: number;
    similarity_threshold?: number;
  }) => Promise<ServiceResult<any[]>>;

  /** Find shortest path between two entities */
  findPath: (params: {
    from_entity_id: string;
    to_entity_id: string;
    max_depth?: number;
  }) => Promise<ServiceResult<any>>;

  /** Find all paths between two entities */
  findAllPaths: (params: {
    from_entity_id: string;
    to_entity_id: string;
    max_depth?: number;
    max_paths?: number;
  }) => Promise<ServiceResult<any>>;

  /** Get connection degree counts for an entity */
  getConnectionDegrees: (params: {
    entity_id: string;
  }) => Promise<ServiceResult<any>>;

  /** Get connections at a specific degree */
  getConnectionsByDegree: (params: {
    entity_id: string;
    degree: 2 | 3;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<any>>;
}

/**
 * System operations.
 * Channel: system:METHOD
 */
export interface SystemOperations {
  openExternal: (params: { url: string }) => Promise<ServiceResult<void>>;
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
   * Story 55.1: mark a contact verified — stamps last_verified_at without
   * changing any field. Uses: window.kg.entity.markVerified
   */
  markVerified: (params: {
    id: string;
  }) => Promise<ServiceResult<{ lastVerifiedAt: string }>>;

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
