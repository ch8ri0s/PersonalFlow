// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Service
 *
 * Domain service for contact operations. Centralizes all window.kg calls
 * related to contacts, providing type-safe methods with consistent error handling.
 *
 * Usage:
 *   import { ContactService } from '@/services/domain';
 *   const result = await ContactService.getById('contact-uuid');
 */

import type {
  ServiceResult,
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
import {
  ensureKgApiAvailable,
  apiUnavailableResult,
  extractErrorMessage,
  deepTransformKeysToSnake,
  extractItems,
  extractTotal,
} from './utils';
import { logger } from '../../utils/logger';

/**
 * Contact Service - Singleton
 *
 * Provides all contact-related operations through a centralized service layer.
 * All methods return ServiceResult<T> for consistent error handling.
 */
export const ContactService = {
  /**
   * Get a contact by ID
   */
  async getById(id: EntityId): Promise<ServiceResult<Contact>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Contact>();
    }

    try {
      const response = await window.kg.entity.get({ id });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch contact',
        };
      }

      return {
        success: true,
        data: response.data as Contact,
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.getById failed', { id, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Get all contacts with optional filtering and pagination
   */
  async getAll(
    params?: ListQueryParams
  ): Promise<ServiceResult<PaginatedResult<Contact>>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<PaginatedResult<Contact>>();
    }

    try {
      const response = await window.kg.entity.getByType({
        type: 'Contact',
        filters: params?.filters,
        sort: params?.sort,
        limit: params?.limit ?? 50,
        offset: params?.offset ?? 0,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch contacts',
        };
      }

      const items = extractItems<Contact>(response.data);
      const total = extractTotal(response.data, items);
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
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.getAll failed', { params, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Create a new contact
   */
  async create(data: CreateContactInput): Promise<ServiceResult<Contact>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Contact>();
    }

    try {
      // Transform camelCase to snake_case for backend
      const backendData = deepTransformKeysToSnake(data);

      const response = await window.kg.entity.create({
        type: 'Contact',
        data: backendData,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to create contact',
        };
      }

      return {
        success: true,
        data: response.data as Contact,
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.create failed', { data, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Update an existing contact
   */
  async update(
    id: EntityId,
    data: UpdateContactInput
  ): Promise<ServiceResult<Contact>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Contact>();
    }

    try {
      // Transform camelCase to snake_case for backend
      const backendData = deepTransformKeysToSnake(data);

      const response = await window.kg.entity.update({
        id,
        updates: backendData,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to update contact',
        };
      }

      return {
        success: true,
        data: response.data as Contact,
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.update failed', {
        id,
        data,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Delete a contact (soft delete)
   */
  async delete(id: EntityId): Promise<ServiceResult<void>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<void>();
    }

    try {
      const response = await window.kg.entity.delete({ id });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to delete contact',
        };
      }

      return { success: true };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.delete failed', { id, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Search contacts by text query
   */
  async search(
    query: string,
    limit?: number
  ): Promise<ServiceResult<Contact[]>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Contact[]>();
    }

    try {
      const response = await window.kg.search.fullText(query, ['Contact']);

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Search failed',
        };
      }

      let results = response.data as Contact[];
      if (limit && results.length > limit) {
        results = results.slice(0, limit);
      }

      return {
        success: true,
        data: results,
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.search failed', { query, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Search contacts by email
   */
  async searchByEmail(email: string): Promise<ServiceResult<Contact[]>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Contact[]>();
    }

    try {
      const response = await window.kg.search.byEmail(email);

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Email search failed',
        };
      }

      return {
        success: true,
        data: response.data as Contact[],
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.searchByEmail failed', {
        email,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Search contacts by phone
   */
  async searchByPhone(phone: string): Promise<ServiceResult<Contact[]>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Contact[]>();
    }

    try {
      const response = await window.kg.search.byPhone(phone);

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Phone search failed',
        };
      }

      return {
        success: true,
        data: response.data as Contact[],
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.searchByPhone failed', {
        phone,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Find duplicate contacts for a given contact
   */
  async findDuplicates(contactId: EntityId): Promise<ServiceResult<Contact[]>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Contact[]>();
    }

    try {
      const response = await window.kg.search.duplicates(contactId);

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Duplicate search failed',
        };
      }

      return {
        success: true,
        data: response.data as Contact[],
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.findDuplicates failed', {
        contactId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Export contacts to file
   */
  async export(options: ExportOptions): Promise<ServiceResult<ExportResult>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<ExportResult>();
    }

    try {
      const response = await window.kg.invoke('contact:export', {
        format: options.format,
        include_relations: options.includeRelations ?? false,
        contact_ids: options.contactIds,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Export failed',
        };
      }

      return {
        success: true,
        data: {
          filePath: response.data?.filePath || response.filePath,
          count: response.data?.count || response.count || 0,
          format: options.format,
        },
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.export failed', { options, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Import contacts from file
   */
  async import(
    filePath: string,
    options: ImportOptions
  ): Promise<ServiceResult<ImportResult>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<ImportResult>();
    }

    try {
      const response = await window.kg.invoke('contact:import', {
        file_path: filePath,
        format: options.format,
        skip_duplicates: options.skipDuplicates ?? true,
        merge_existing: options.mergeExisting ?? false,
      });

      if (!response.success) {
        return { success: false, error: response.error || 'Import failed' };
      }

      const data = response.data ?? response;
      return {
        success: true,
        data: {
          imported: data.imported ?? 0,
          skipped: data.skipped ?? 0,
          errors: data.errors ?? [],
        },
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.import failed', {
        filePath,
        options,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Get contacts for a specific company
   */
  async getByCompany(companyId: EntityId): Promise<ServiceResult<Contact[]>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Contact[]>();
    }

    try {
      // Use relationship traversal to find contacts that work at this company
      const response = await window.kg.relation.traverse(companyId, {
        depth: 1,
        relation_type: 'works_at',
        direction: 'incoming',
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch company contacts',
        };
      }

      return {
        success: true,
        data: response.data as Contact[],
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.getByCompany failed', {
        companyId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Get navigation (previous/next) for a contact
   */
  async getNavigation(
    contactId: EntityId
  ): Promise<ServiceResult<{ previousId?: string; nextId?: string }>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<{ previousId?: string; nextId?: string }>();
    }

    try {
      const response = await window.kg.entity.navigation({
        currentId: contactId,
        type: 'Contact',
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to get navigation',
        };
      }

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.getNavigation failed', {
        contactId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Get deduplication configuration
   */
  async getDeduplicationConfig(): Promise<
    ServiceResult<Record<string, unknown>>
  > {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Record<string, unknown>>();
    }

    try {
      const response = await window.kg.invoke('contact:getDeduplicationConfig');

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to get deduplication config',
        };
      }

      return {
        success: true,
        data: response.data || response,
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.getDeduplicationConfig failed', {
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Auto-tag a contact based on AI analysis
   */
  async autoTag(contactId: EntityId): Promise<ServiceResult<string[]>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<string[]>();
    }

    try {
      const response = await window.kg.invoke('contact:autoTag', {
        contact_id: contactId,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Auto-tagging failed',
        };
      }

      return {
        success: true,
        data: response.data?.tags || response.tags || [],
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('ContactService.autoTag failed', {
        contactId,
        error: message,
      });
      return { success: false, error: message };
    }
  },
};

export default ContactService;
