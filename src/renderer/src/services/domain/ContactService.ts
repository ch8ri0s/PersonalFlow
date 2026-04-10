// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Service
 *
 * Domain service for contact operations. Delegates to the typed IPC client
 * for compile-time channel safety and automatic case transformation.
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
import { contactClient } from '../../ipc/clients';
import { extractErrorMessage, extractItems, extractTotal } from './utils';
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
    try {
      return await contactClient.getById(id);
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
    try {
      const response = await contactClient.getAll(params);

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
    try {
      // contactClient handles camelCase → snake_case transformation automatically
      return await contactClient.create(data);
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
    try {
      // contactClient handles camelCase → snake_case transformation automatically
      return await contactClient.update({ id, data });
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
    try {
      return await contactClient.delete(id);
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
    try {
      return await contactClient.search({ query, limit });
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
    try {
      return await contactClient.searchByEmail(email);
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
    try {
      return await contactClient.searchByPhone(phone);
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
    try {
      return await contactClient.findDuplicates(contactId);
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
    try {
      return await contactClient.export(options);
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
    try {
      return await contactClient.import({ filePath, options });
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
    try {
      return await contactClient.getByCompany(companyId);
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
    try {
      return await contactClient.getNavigation(contactId);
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
    try {
      return await contactClient.getDeduplicationConfig();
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
    try {
      return await contactClient.autoTag(contactId);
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
