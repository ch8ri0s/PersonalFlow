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
   * Merge duplicate contacts
   * Channel: contact:mergeDuplicate
   */
  mergeDuplicate: (params: {
    duplicateId: string;
    customMerge?: Partial<CreateContactInput>;
  }) => Promise<ServiceResult<Contact>>;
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
