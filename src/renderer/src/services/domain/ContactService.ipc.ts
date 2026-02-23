// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Service using IPC Client Factory
 *
 * This is an alternative implementation of ContactService that uses the
 * IPC Client Factory for type-safe IPC calls. It demonstrates how to
 * migrate from manual window.kg calls to the factory pattern.
 *
 * Migration Path:
 * 1. Both implementations coexist during transition
 * 2. New code uses ContactServiceIPC
 * 3. Old code continues using ContactService
 * 4. Eventually replace ContactService with this implementation
 *
 * Benefits:
 * - Type-safe IPC channel names (compile-time checking)
 * - No manual channel string construction
 * - Automatic case transformation (camelCase <-> snake_case)
 * - Consistent error handling built into the factory
 * - Less boilerplate code
 *
 * Usage:
 *   import { ContactServiceIPC } from '@/services/domain/ContactService.ipc';
 *   const result = await ContactServiceIPC.getById('contact-uuid');
 */

import { contactClient } from '../../ipc/clients';
import { createDirectIPCClient } from '../../ipc/createIPCClient';
import type { ServiceResult } from '../../ipc/createIPCClient';
import type {
  Contact,
  CreateContactInput,
  UpdateContactInput,
  ListQueryParams,
  PaginatedResult,
  ExportOptions,
  ExportResult,
  ImportOptions,
  ImportResult,
  EntityId,
} from './types';
import { extractItems, extractTotal } from './utils';
import { logger } from '../../utils/logger';

/**
 * Entity operations interface for direct API access
 */
interface EntityOperations {
  get: (params: { id: string }) => Promise<ServiceResult<Contact>>;
  create: (params: {
    type: string;
    data: unknown;
  }) => Promise<ServiceResult<Contact>>;
  update: (params: {
    id: string;
    updates: unknown;
  }) => Promise<ServiceResult<Contact>>;
  delete: (params: { id: string }) => Promise<ServiceResult<void>>;
  getByType: (params: {
    type: string;
    filters?: unknown;
    sort?: unknown;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<{ entities: Contact[]; total: number }>>;
  navigation: (params: {
    currentId: string;
    type?: string;
  }) => Promise<ServiceResult<{ previousId?: string; nextId?: string }>>;
}

/**
 * Search operations interface for direct API access
 */
interface SearchOperations {
  fullText: (params: {
    query: string;
    entityTypes?: string[];
  }) => Promise<ServiceResult<Contact[]>>;
  byEmail: (params: { email: string }) => Promise<ServiceResult<Contact[]>>;
  byPhone: (params: { phone: string }) => Promise<ServiceResult<Contact[]>>;
  duplicates: (params: {
    entityId: string;
  }) => Promise<ServiceResult<Contact[]>>;
}

/**
 * Relation operations interface for direct API access
 */
interface RelationOperations {
  traverse: (params: {
    entityId: string;
    depth?: number;
    relation_type?: string;
    direction?: string;
  }) => Promise<ServiceResult<Contact[]>>;
}

// Create direct API clients for entity, search, and relation operations
// These provide type-safe access to window.kg.entity.*, window.kg.search.*, etc.
const entityClient = createDirectIPCClient<EntityOperations>('entity', {
  transformToSnakeCase: true,
  transformToCamelCase: true,
});

const searchClient = createDirectIPCClient<SearchOperations>('search', {
  transformToCamelCase: true,
});

const relationClient = createDirectIPCClient<RelationOperations>('relation', {
  transformToSnakeCase: true,
  transformToCamelCase: true,
});

/**
 * Contact Service using IPC Client Factory
 *
 * Type-safe contact operations using the factory pattern.
 * All methods return ServiceResult<T> for consistent error handling.
 */
export const ContactServiceIPC = {
  /**
   * Get a contact by ID
   * Uses: entityClient.get (window.kg.entity.get)
   */
  async getById(id: EntityId): Promise<ServiceResult<Contact>> {
    const result = await entityClient.get({ id });

    if (!result.success) {
      logger.error('ContactServiceIPC.getById failed', {
        id,
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Get all contacts with optional filtering and pagination
   * Uses: entityClient.getByType (window.kg.entity.getByType)
   */
  async getAll(
    params?: ListQueryParams
  ): Promise<ServiceResult<PaginatedResult<Contact>>> {
    const result = await entityClient.getByType({
      type: 'Contact',
      filters: params?.filters,
      sort: params?.sort,
      limit: params?.limit ?? 50,
      offset: params?.offset ?? 0,
    });

    if (!result.success) {
      logger.error('ContactServiceIPC.getAll failed', {
        params,
        error: result.error,
      });
      return {
        success: false,
        error: result.error || 'Failed to fetch contacts',
      };
    }

    // Transform response to PaginatedResult
    const items = extractItems<Contact>(result.data);
    const total = extractTotal(result.data, items);
    const limit = params?.limit ?? 50;
    const offset = params?.offset ?? 0;

    return {
      success: true,
      data: {
        items,
        total,
        hasMore: offset + items.length < total,
        limit,
        offset,
      },
    };
  },

  /**
   * Create a new contact
   * Uses: entityClient.create (window.kg.entity.create)
   *
   * Note: The factory automatically transforms camelCase to snake_case
   */
  async create(data: CreateContactInput): Promise<ServiceResult<Contact>> {
    const result = await entityClient.create({
      type: 'Contact',
      data,
    });

    if (!result.success) {
      logger.error('ContactServiceIPC.create failed', {
        data,
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Update an existing contact
   * Uses: entityClient.update (window.kg.entity.update)
   */
  async update(
    id: EntityId,
    data: UpdateContactInput
  ): Promise<ServiceResult<Contact>> {
    const result = await entityClient.update({
      id,
      updates: data,
    });

    if (!result.success) {
      logger.error('ContactServiceIPC.update failed', {
        id,
        data,
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Delete a contact (soft delete)
   * Uses: entityClient.delete (window.kg.entity.delete)
   */
  async delete(id: EntityId): Promise<ServiceResult<void>> {
    const result = await entityClient.delete({ id });

    if (!result.success) {
      logger.error('ContactServiceIPC.delete failed', {
        id,
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Search contacts by text query
   * Uses: searchClient.fullText (window.kg.search.fullText)
   */
  async search(
    query: string,
    limit?: number
  ): Promise<ServiceResult<Contact[]>> {
    const result = await searchClient.fullText({
      query,
      entityTypes: ['Contact'],
    });

    if (!result.success) {
      logger.error('ContactServiceIPC.search failed', {
        query,
        error: result.error,
      });
      return result;
    }

    // Apply limit if specified
    let contacts = result.data || [];
    if (limit && contacts.length > limit) {
      contacts = contacts.slice(0, limit);
    }

    return { success: true, data: contacts };
  },

  /**
   * Search contacts by email
   * Uses: searchClient.byEmail (window.kg.search.byEmail)
   */
  async searchByEmail(email: string): Promise<ServiceResult<Contact[]>> {
    const result = await searchClient.byEmail({ email });

    if (!result.success) {
      logger.error('ContactServiceIPC.searchByEmail failed', {
        email,
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Search contacts by phone
   * Uses: searchClient.byPhone (window.kg.search.byPhone)
   */
  async searchByPhone(phone: string): Promise<ServiceResult<Contact[]>> {
    const result = await searchClient.byPhone({ phone });

    if (!result.success) {
      logger.error('ContactServiceIPC.searchByPhone failed', {
        phone,
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Find duplicate contacts for a given contact
   * Uses: searchClient.duplicates (window.kg.search.duplicates)
   */
  async findDuplicates(contactId: EntityId): Promise<ServiceResult<Contact[]>> {
    const result = await searchClient.duplicates({ entityId: contactId });

    if (!result.success) {
      logger.error('ContactServiceIPC.findDuplicates failed', {
        contactId,
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Export contacts to file
   * Uses: contactClient.export (IPC channel: contact:export)
   */
  async export(options: ExportOptions): Promise<ServiceResult<ExportResult>> {
    const result = await contactClient.export(options);

    if (!result.success) {
      logger.error('ContactServiceIPC.export failed', {
        options,
        error: result.error,
      });
      return result;
    }

    // Normalize response
    const data = result.data as unknown as Record<string, unknown> | undefined;
    return {
      success: true,
      data: {
        filePath: (data?.filePath as string) || '',
        count: (data?.count as number) || 0,
        format: options.format,
      },
    };
  },

  /**
   * Import contacts from file
   * Uses: contactClient.import (IPC channel: contact:import)
   */
  async import(
    filePath: string,
    options: ImportOptions
  ): Promise<ServiceResult<ImportResult>> {
    const result = await contactClient.import({ filePath, options });

    if (!result.success) {
      logger.error('ContactServiceIPC.import failed', {
        filePath,
        options,
        error: result.error,
      });
      return result;
    }

    // Normalize response
    const data = result.data as unknown as Record<string, unknown> | undefined;
    return {
      success: true,
      data: {
        imported: (data?.imported as number) || 0,
        skipped: (data?.skipped as number) || 0,
        errors: (data?.errors as string[]) || [],
      },
    };
  },

  /**
   * Get contacts for a specific company
   * Uses: relationClient.traverse (window.kg.relation.traverse)
   */
  async getByCompany(companyId: EntityId): Promise<ServiceResult<Contact[]>> {
    const result = await relationClient.traverse({
      entityId: companyId,
      depth: 1,
      relation_type: 'works_at',
      direction: 'incoming',
    });

    if (!result.success) {
      logger.error('ContactServiceIPC.getByCompany failed', {
        companyId,
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Get navigation (previous/next) for a contact
   * Uses: entityClient.navigation (window.kg.entity.navigation)
   */
  async getNavigation(
    contactId: EntityId
  ): Promise<ServiceResult<{ previousId?: string; nextId?: string }>> {
    const result = await entityClient.navigation({
      currentId: contactId,
      type: 'Contact',
    });

    if (!result.success) {
      logger.error('ContactServiceIPC.getNavigation failed', {
        contactId,
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Get deduplication configuration
   * Uses: contactClient.getDeduplicationConfig (IPC channel: contact:getDeduplicationConfig)
   */
  async getDeduplicationConfig(): Promise<
    ServiceResult<Record<string, unknown>>
  > {
    const result = await contactClient.getDeduplicationConfig();

    if (!result.success) {
      logger.error('ContactServiceIPC.getDeduplicationConfig failed', {
        error: result.error,
      });
    }

    return result;
  },

  /**
   * Auto-tag a contact based on AI analysis
   * Uses: contactClient.autoTag (IPC channel: contact:autoTag)
   */
  async autoTag(contactId: EntityId): Promise<ServiceResult<string[]>> {
    const result = await contactClient.autoTag(contactId);

    if (!result.success) {
      logger.error('ContactServiceIPC.autoTag failed', {
        contactId,
        error: result.error,
      });
    }

    return result;
  },
};

export default ContactServiceIPC;
