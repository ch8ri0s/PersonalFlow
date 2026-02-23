// SPDX-License-Identifier: EUPL-1.2
/**
 * Domain Service Layer - Shared Types
 *
 * This file re-exports types from the canonical source in types/domain/.
 * Kept for backward compatibility with existing imports.
 *
 * New code should import directly from '@/types/domain'.
 */

// =============================================================================
// Re-export from canonical types
// =============================================================================

// Base types
export type {
  EntityId,
  BaseEntity,
  ServiceResult,
  PaginationParams,
  SortParams,
  ListQueryParams,
  PaginatedResult,
} from '../../types/domain/base';

// Contact types
export type {
  Contact,
  ContactEmail,
  ContactPhone,
  CreateContactInput,
  UpdateContactInput,
} from '../../types/domain/contact';

// Company types
export type {
  Company,
  CreateCompanyInput,
  UpdateCompanyInput,
} from '../../types/domain/company';

// Tag types
export type {
  Tag,
  CreateTagInput,
  UpdateTagInput,
} from '../../types/domain/tag';

// Note types
export type { Note } from '../../types/domain/note';

// API types
export type {
  ExportFormat,
  ExportOptions,
  ExportResult,
  ImportOptions,
  ImportResult,
} from '../../types/api';
