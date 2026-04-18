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
import {
  companyClient,
  companyEntityClient,
  relationDirectClient,
  searchDirectClient,
} from '../../ipc/clients';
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
      // Uses entity API — no company:getById handler exists
      return await companyEntityClient.get({ id });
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
      // Uses entity API — no company:getAll handler exists
      const response = await companyEntityClient.getByType({
        type: 'Company',
        filters: params?.filters,
        sort: params?.sort,
        limit: params?.limit ?? 50,
        offset: params?.offset ?? 0,
      });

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
      // Uses search API — no company:getDashboard handler exists
      return await searchDirectClient.companyDashboard({
        search: options?.search,
        industry: options?.industry,
        limit: options?.limit,
        offset: options?.offset,
        orderBy: options?.orderBy,
        orderDirection: options?.orderDirection,
      });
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
      // Uses entity API (window.kg.entity.create) — no company:create handler exists
      return await companyEntityClient.create({ type: 'Company', data });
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
      // Uses entity API (window.kg.entity.update) — no company:update handler exists
      return await companyEntityClient.update({ id, updates: data });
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
      // Uses entity API (window.kg.entity.delete) — no company:delete handler exists
      return await companyEntityClient.delete({ id });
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
  ): Promise<
    ServiceResult<{
      companies: Company[];
      hasMore: boolean;
      totalCount: number;
    }>
  > {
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
  async getContacts(
    companyId: EntityId
  ): Promise<
    ServiceResult<{
      contacts: Contact[];
      totalCurrent: number;
      totalFormer: number;
    }>
  > {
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
      // Uses relation API — no company:getNotes handler exists
      return (await relationDirectClient.traverse(companyId, {
        depth: 1,
        relation_type: 'has_note',
        direction: 'outgoing',
      })) as ServiceResult<Note[]>;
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
      // Uses entity + relation direct API — no company:addNote handler exists
      const noteResult = await (companyEntityClient as any).create({
        type: 'Note',
        data: { content, title: title || '', entity_id: companyId },
      });
      if (!noteResult.success) {
        return {
          success: false,
          error: noteResult.error || 'Failed to create note',
        } as ServiceResult<Note>;
      }
      await (relationDirectClient as any).create({
        source_id: companyId,
        target_id: noteResult.data.id,
        relation_type: 'has_note',
      });
      return noteResult as ServiceResult<Note>;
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
      // Uses entity API — no company:deleteNote handler exists
      return await companyEntityClient.delete({ id: noteId });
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
