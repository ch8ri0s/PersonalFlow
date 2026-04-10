// SPDX-License-Identifier: EUPL-1.2
/**
 * Company Service
 *
 * Domain service for company operations. Delegates to the typed IPC client
 * for compile-time channel safety and automatic case transformation.
 *
 * Usage:
 *   import { CompanyService } from '@/services/domain';
 *   const result = await CompanyService.getById('company-uuid');
 */

import type {
  ServiceResult,
  Company,
  Contact,
  Note,
  CreateCompanyInput,
  UpdateCompanyInput,
  ListQueryParams,
  PaginatedResult,
  EntityId,
} from './types';
import { companyClient } from '../../ipc/clients';
import { extractErrorMessage, extractItems, extractTotal } from './utils';
import { logger } from '../../utils/logger';

/**
 * Company dashboard item from search API
 */
export interface CompanyDashboardItem {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;
  contactCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Company dashboard query options
 */
export interface CompanyDashboardOptions {
  search?: string;
  industry?: string;
  limit?: number;
  offset?: number;
  orderBy?: 'name' | 'contact_count' | 'created_at';
  orderDirection?: 'ASC' | 'DESC';
}

/**
 * Company Service - Singleton
 *
 * Provides all company-related operations through a centralized service layer.
 * All methods return ServiceResult<T> for consistent error handling.
 */
export const CompanyService = {
  /**
   * Get a company by ID
   */
  async getById(id: EntityId): Promise<ServiceResult<Company>> {
    try {
      return await companyClient.getById(id);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.getById failed', { id, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Get all companies with optional filtering and pagination
   */
  async getAll(
    params?: ListQueryParams
  ): Promise<ServiceResult<PaginatedResult<Company>>> {
    try {
      const response = await companyClient.getAll(params);

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch companies',
        };
      }

      const items = extractItems<Company>(response.data);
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
      logger.error('CompanyService.getAll failed', { params, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Get companies for dashboard view with search and filtering
   */
  async getDashboard(
    options?: CompanyDashboardOptions
  ): Promise<ServiceResult<CompanyDashboardItem[]>> {
    try {
      return await companyClient.getDashboard(options);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.getDashboard failed', {
        options,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Create a new company
   */
  async create(data: CreateCompanyInput): Promise<ServiceResult<Company>> {
    try {
      // companyClient handles camelCase → snake_case transformation automatically
      return await companyClient.create(data);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.create failed', { data, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Update an existing company
   */
  async update(
    id: EntityId,
    data: UpdateCompanyInput
  ): Promise<ServiceResult<Company>> {
    try {
      // companyClient handles camelCase → snake_case transformation automatically
      return await companyClient.update({ id, data });
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.update failed', {
        id,
        data,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Delete a company (soft delete)
   */
  async delete(id: EntityId): Promise<ServiceResult<void>> {
    try {
      return await companyClient.delete(id);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.delete failed', { id, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Search companies by text query
   */
  async search(
    query: string,
    limit?: number
  ): Promise<ServiceResult<{ companies: Company[]; hasMore: boolean; totalCount: number }>> {
    try {
      return await companyClient.search({ query, limit });
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.search failed', { query, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Get contacts associated with a company
   */
  async getContacts(companyId: EntityId): Promise<ServiceResult<{ contacts: Contact[]; totalCurrent: number; totalFormer: number }>> {
    try {
      return await companyClient.getContacts({ companyId });
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.getContacts failed', {
        companyId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Get notes associated with a company
   */
  async getNotes(companyId: EntityId): Promise<ServiceResult<Note[]>> {
    try {
      return await companyClient.getNotes(companyId);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.getNotes failed', {
        companyId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Add a note to a company
   */
  async addNote(
    companyId: EntityId,
    content: string,
    title?: string
  ): Promise<ServiceResult<Note>> {
    try {
      return await companyClient.addNote({ companyId, content, title });
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.addNote failed', {
        companyId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Delete a note from a company
   */
  async deleteNote(noteId: EntityId): Promise<ServiceResult<void>> {
    try {
      return await companyClient.deleteNote(noteId);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.deleteNote failed', {
        noteId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Process all contacts to extract/update company associations
   */
  async processAllContacts(): Promise<
    ServiceResult<{ processed: number; updated: number }>
  > {
    try {
      return await companyClient.processAllContacts();
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.processAllContacts failed', {
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Auto-tag all contacts in a company
   */
  async autoTagContacts(
    companyId: EntityId
  ): Promise<ServiceResult<{ tagged: number }>> {
    try {
      return await companyClient.autoTagContacts(companyId);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.autoTagContacts failed', {
        companyId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Get company extraction suggestions from contact data
   */
  async extractFromContacts(params: {
    checkExisting?: boolean;
    limit?: number;
  }): Promise<
    ServiceResult<
      Array<{ name: string; domain?: string; contactCount: number }>
    >
  > {
    try {
      return await companyClient.extractFromContacts(params);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.extractFromContacts failed', {
        params,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Create companies from extraction suggestions
   */
  async createFromSuggestions(
    suggestions: Array<{ name: string; domain?: string }>
  ): Promise<ServiceResult<{ created: number; skipped: number }>> {
    try {
      return await companyClient.createFromSuggestions(suggestions);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.createFromSuggestions failed', {
        error: message,
      });
      return { success: false, error: message };
    }
  },
};

export default CompanyService;
