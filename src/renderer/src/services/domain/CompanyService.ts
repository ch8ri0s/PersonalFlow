// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines */
/**
 * Company Service
 *
 * Domain service for company operations. Centralizes all window.kg calls
 * related to companies, providing type-safe methods with consistent error handling.
 *
 * Note: This file exceeds max-lines but is kept as a single cohesive service
 * to maintain the domain service pattern. All company operations are logically grouped.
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
  ensureKgApiAvailable,
  apiUnavailableResult,
  extractErrorMessage,
  deepTransformKeysToSnake,
  extractItems,
  extractTotal,
} from './utils';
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Company>();
    }

    try {
      const response = await window.kg.entity.get({ id });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch company',
        };
      }

      return {
        success: true,
        data: response.data as Company,
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<PaginatedResult<Company>>();
    }

    try {
      const response = await window.kg.entity.getByType({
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<CompanyDashboardItem[]>();
    }

    try {
      const response = await window.kg.search.companyDashboard({
        search: options?.search,
        industry: options?.industry,
        limit: options?.limit,
        offset: options?.offset,
        orderBy: options?.orderBy,
        orderDirection: options?.orderDirection,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch company dashboard',
        };
      }

      // Transform snake_case response to camelCase
      const rawData = response.data || [];
      const transformedData: CompanyDashboardItem[] = (
        rawData as unknown[]
      ).map((item: unknown) => {
        const raw = item as Record<string, unknown>;
        return {
          id: raw.id as string,
          name: raw.name as string,
          domain: raw.domain as string | undefined,
          industry: raw.industry as string | undefined,
          sector: raw.sector as string | undefined,
          website: raw.website as string | undefined,
          location: raw.location as string | undefined,
          contactCount: (raw.contact_count ?? raw.contactCount ?? 0) as number,
          createdAt: (raw.created_at ?? raw.createdAt ?? '') as string,
          updatedAt: (raw.updated_at ?? raw.updatedAt ?? '') as string,
        };
      });

      return {
        success: true,
        data: transformedData,
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Company>();
    }

    try {
      // Transform camelCase to snake_case for backend
      const backendData = deepTransformKeysToSnake(data);

      const response = await window.kg.entity.create({
        type: 'Company',
        data: backendData,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to create company',
        };
      }

      return {
        success: true,
        data: response.data as Company,
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Company>();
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
          error: response.error || 'Failed to update company',
        };
      }

      return {
        success: true,
        data: response.data as Company,
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<void>();
    }

    try {
      const response = await window.kg.entity.delete({ id });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to delete company',
        };
      }

      return { success: true };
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
  ): Promise<ServiceResult<Company[]>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Company[]>();
    }

    try {
      const response = await window.kg.search.fullText(query, ['Company']);

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Search failed',
        };
      }

      let results = response.data as Company[];
      if (limit && results.length > limit) {
        results = results.slice(0, limit);
      }

      return {
        success: true,
        data: results,
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('CompanyService.search failed', { query, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Get contacts associated with a company
   */
  async getContacts(companyId: EntityId): Promise<ServiceResult<Contact[]>> {
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Contact[]>();
    }

    try {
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Note[]>();
    }

    try {
      const response = await window.kg.relation.traverse(companyId, {
        depth: 1,
        relation_type: 'has_note',
        direction: 'outgoing',
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch company notes',
        };
      }

      return {
        success: true,
        data: response.data as Note[],
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Note>();
    }

    try {
      // Create the note entity
      const noteResult = await window.kg.entity.create({
        type: 'Note',
        data: {
          content,
          title: title || '',
          entity_id: companyId,
          entity_type: 'Company',
        },
      });

      if (!noteResult.success) {
        return {
          success: false,
          error: noteResult.error || 'Failed to create note',
        };
      }

      const note = noteResult.data as Note;

      // Create the relationship
      await window.kg.relation.create({
        from: companyId,
        to: note.id,
        type: 'has_note',
      });

      return {
        success: true,
        data: note,
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<void>();
    }

    try {
      const response = await window.kg.entity.delete({ id: noteId });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to delete note',
        };
      }

      return { success: true };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<{ processed: number; updated: number }>();
    }

    try {
      const response = await window.kg.invoke('company:processAllContacts');

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to process contacts',
        };
      }

      return {
        success: true,
        data: {
          processed: response.data?.processed || response.processed || 0,
          updated: response.data?.updated || response.updated || 0,
        },
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<{ tagged: number }>();
    }

    try {
      const response = await window.kg.invoke('company:autoTagContacts', {
        company_id: companyId,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Auto-tagging failed',
        };
      }

      return {
        success: true,
        data: {
          tagged: response.data?.tagged || response.tagged || 0,
        },
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<
        Array<{ name: string; domain?: string; contactCount: number }>
      >();
    }

    try {
      const response = await window.kg.invoke('company:extractFromContacts', {
        check_existing: params.checkExisting ?? true,
        limit: params.limit ?? 100,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Extraction failed',
        };
      }

      return {
        success: true,
        data: response.data || [],
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<{ created: number; skipped: number }>();
    }

    try {
      const response = await window.kg.invoke('company:createFromSuggestions', {
        suggestions,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Creation failed',
        };
      }

      return {
        success: true,
        data: {
          created: response.data?.created || response.created || 0,
          skipped: response.data?.skipped || response.skipped || 0,
        },
      };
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
