// SPDX-License-Identifier: EUPL-1.2
/**
 * Domain Service Layer - Index
 *
 * Central export for all domain services and types.
 * This module provides a clean abstraction over window.kg IPC calls.
 *
 * Architecture:
 * - Services: Singleton objects that wrap window.kg calls with proper typing
 * - Types: Shared interfaces for entities, results, and parameters
 * - Utils: Common utilities for error handling and data transformation
 *
 * Usage:
 *   import { ContactService, CompanyService, TagService } from '@/services/domain';
 *   import type { Contact, Company, ServiceResult } from '@/services/domain';
 *
 *   const result = await ContactService.getById('contact-uuid');
 *   if (result.success) {
 *     console.log(result.data);
 *   }
 */

// Services
export { ContactService } from './ContactService';
export { CompanyService } from './CompanyService';
export { TagService } from './TagService';

// IPC Factory-based Services (for gradual migration)
export { ContactServiceIPC } from './ContactService.ipc';

// Additional service types
export type {
  CompanyDashboardItem,
  CompanyDashboardOptions,
} from './CompanyService';

export type { TagCluster, TagRecommendation } from './TagService';

// Types
export type {
  // Core types
  ServiceResult,
  EntityId,
  BaseEntity,

  // Entity types
  Contact,
  ContactEmail,
  ContactPhone,
  Company,
  Tag,
  Note,

  // Input types
  CreateContactInput,
  UpdateContactInput,
  CreateCompanyInput,
  UpdateCompanyInput,
  CreateTagInput,
  UpdateTagInput,

  // Query types
  PaginationParams,
  SortParams,
  ListQueryParams,
  PaginatedResult,

  // Import/Export types
  ExportFormat,
  ExportOptions,
  ExportResult,
  ImportOptions,
  ImportResult,
} from './types';

// Utilities (for advanced use cases)
export {
  extractErrorMessage,
  handleApiResponse,
  withErrorHandling,
  snakeToCamel,
  camelToSnake,
  transformKeysToCamel,
  transformKeysToSnake,
  deepTransformKeysToCamel,
  deepTransformKeysToSnake,
  ensureKgApiAvailable,
  apiUnavailableResult,
  serviceError,
  extractItems,
  extractTotal,
} from './utils';
