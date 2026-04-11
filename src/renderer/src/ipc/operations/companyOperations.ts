// SPDX-License-Identifier: EUPL-1.2
/**
 * Company IPC Operations
 *
 * Type definitions for all company-related IPC operations.
 * These types ensure compile-time safety for IPC calls.
 *
 * Usage with IPC Client Factory:
 *   import { createIPCClient } from '../createIPCClient';
 *   import type { CompanyOperations } from './companyOperations';
 *
 *   const companyClient = createIPCClient<CompanyOperations>('company');
 *   const result = await companyClient.getById('uuid');
 */

import type { ServiceResult } from '../createIPCClient';
import type {
  Company,
  Contact,
  Note,
  CreateCompanyInput,
  UpdateCompanyInput,
  PaginatedResult,
  ListQueryParams,
} from '../../services/domain/types';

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
 * Company extraction suggestion
 */
export interface CompanyExtractionSuggestion {
  name: string;
  domain?: string;
  contactCount: number;
}

/**
 * Company operations available through IPC.
 * Each method corresponds to an IPC channel: company:${methodName}
 */
export interface CompanyOperations {
  /**
   * Get a company by ID
   * Channel: company:getById
   */
  getById: (id: string) => Promise<ServiceResult<Company>>;

  /**
   * Get all companies with optional pagination and filtering
   * Channel: company:getAll
   */
  getAll: (
    params?: ListQueryParams
  ) => Promise<ServiceResult<PaginatedResult<Company>>>;

  /**
   * Get companies for dashboard view
   * Channel: company:getDashboard
   */
  getDashboard: (
    options?: CompanyDashboardOptions
  ) => Promise<ServiceResult<CompanyDashboardItem[]>>;

  /**
   * Create a new company
   * Channel: company:create
   */
  create: (data: CreateCompanyInput) => Promise<ServiceResult<Company>>;

  /**
   * Update an existing company
   * Channel: company:update
   */
  update: (params: {
    id: string;
    data: UpdateCompanyInput;
  }) => Promise<ServiceResult<Company>>;

  /**
   * Delete a company (soft delete)
   * Channel: company:delete
   */
  delete: (id: string) => Promise<ServiceResult<void>>;

  /**
   * Search companies by text query
   * Channel: company:search
   */
  search: (params: {
    query: string;
    limit?: number;
  }) => Promise<
    ServiceResult<{
      companies: Company[];
      hasMore: boolean;
      totalCount: number;
    }>
  >;

  /**
   * Get contacts associated with a company
   * Channel: company:getContacts
   */
  getContacts: (params: {
    companyId: string;
    includeFormer?: boolean;
  }) => Promise<
    ServiceResult<{
      contacts: Contact[];
      totalCurrent: number;
      totalFormer: number;
    }>
  >;

  /**
   * Get notes associated with a company
   * Channel: company:getNotes
   */
  getNotes: (companyId: string) => Promise<ServiceResult<Note[]>>;

  /**
   * Add a note to a company
   * Channel: company:addNote
   */
  addNote: (params: {
    companyId: string;
    content: string;
    title?: string;
  }) => Promise<ServiceResult<Note>>;

  /**
   * Delete a note from a company
   * Channel: company:deleteNote
   */
  deleteNote: (noteId: string) => Promise<ServiceResult<void>>;

  /**
   * Process all contacts to extract/update company associations
   * Channel: company:processAllContacts
   */
  processAllContacts: () => Promise<
    ServiceResult<{
      processed: number;
      updated: number;
      companiesCreated: number;
      employmentsCreated: number;
    }>
  >;

  /**
   * Auto-tag all contacts in a company
   * Channel: company:autoTagContacts
   */
  autoTagContacts: (
    companyId: string
  ) => Promise<ServiceResult<{ tagged: number }>>;

  /**
   * Get company extraction suggestions from contact data
   * Channel: company:extractFromContacts
   */
  extractFromContacts: (params: {
    checkExisting?: boolean;
    limit?: number;
  }) => Promise<ServiceResult<CompanyExtractionSuggestion[]>>;

  /**
   * Create companies from extraction suggestions
   * Channel: company:createFromSuggestions
   */
  createFromSuggestions: (
    suggestions: Array<{ name: string; domain?: string }>
  ) => Promise<ServiceResult<{ created: number; skipped: number }>>;

  /**
   * Delete orphan companies (no active relationships)
   * Channel: company:deleteOrphans
   */
  deleteOrphans: (params: {
    dryRun: boolean;
  }) => Promise<
    ServiceResult<{
      count: number;
      deleted?: number;
      companies?: Array<{ id: string; name: string }>;
    }>
  >;

  /**
   * Start bulk company enrichment
   * Channel: company:bulkEnrichment
   */
  bulkEnrichment: (
    selectedCompanyIds: string[]
  ) => Promise<ServiceResult<unknown>>;

  /**
   * Extract companies for review
   * Channel: company:extractCompaniesForReview
   */
  extractCompaniesForReview: () => Promise<
    ServiceResult<{
      extractedCompanies: Array<{ id: string; name: string; domain?: string }>;
      summary: Record<string, unknown>;
    }>
  >;

  /**
   * Batch create companies from extraction results
   * Channel: company:batchCreateCompanies
   */
  batchCreateCompanies: (
    companies: Array<{ id: string; name: string; domain?: string }>
  ) => Promise<
    ServiceResult<{
      created: number;
      errors: string[];
      createdCompanies: unknown[];
    }>
  >;

  /**
   * Get progress of an async company job
   * Channel: company:getJobProgress
   */
  getJobProgress: (params: { jobId: string }) => Promise<
    ServiceResult<{
      jobId: string;
      status: string;
      percentage?: number;
      errors?: string[];
    }>
  >;

  /**
   * Enqueue bulk enrichment job
   * Channel: company:enqueueBulkEnrichment
   */
  enqueueBulkEnrichment: (params: {
    companyIds: string[];
    options?: Record<string, unknown>;
  }) => Promise<ServiceResult<string>>;

  /**
   * Enhance a single company with AI
   * Channel: company:enhanceWithAI
   */
  enhanceWithAI: (companyId: string) => Promise<ServiceResult<unknown>>;

  /**
   * Enqueue deduplication scan
   * Channel: company:enqueueDeduplicationScan
   */
  enqueueDeduplicationScan: (params: {
    options?: Record<string, unknown>;
  }) => Promise<ServiceResult<string>>;

  /**
   * Enqueue company extraction from contacts
   * Channel: company:enqueueCompanyExtraction
   */
  enqueueCompanyExtraction: (params: {
    contactIds: string[];
    options?: Record<string, unknown>;
  }) => Promise<ServiceResult<string>>;
}

/**
 * Extended company operations that use the entity API directly
 * These map to window.kg.entity.* methods
 */
export interface CompanyEntityOperations {
  /**
   * Get a company entity by ID
   * Uses: window.kg.entity.get
   */
  get: (params: { id: string }) => Promise<ServiceResult<Company>>;

  /**
   * Create a company entity
   * Uses: window.kg.entity.create
   */
  create: (params: {
    type: 'Company';
    data: CreateCompanyInput;
  }) => Promise<ServiceResult<Company>>;

  /**
   * Update a company entity
   * Uses: window.kg.entity.update
   */
  update: (params: {
    id: string;
    updates: UpdateCompanyInput;
  }) => Promise<ServiceResult<Company>>;

  /**
   * Delete a company entity
   * Uses: window.kg.entity.delete
   */
  delete: (params: { id: string }) => Promise<ServiceResult<void>>;

  /**
   * Get companies by type with filtering
   * Uses: window.kg.entity.getByType
   */
  getByType: (params: {
    type: 'Company';
    filters?: Record<string, unknown>;
    sort?: { field: string; direction: 'asc' | 'desc' }[];
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<{ entities: Company[]; total: number }>>;
}
