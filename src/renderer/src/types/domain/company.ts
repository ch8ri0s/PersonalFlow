// SPDX-License-Identifier: EUPL-1.2
/**
 * Company Domain Types
 *
 * Canonical type definitions for Company entities.
 * All frontend types use camelCase naming convention.
 */

import type { TrackedEntity, EntityId } from './base';

// =============================================================================
// Company Entity Types
// =============================================================================

/**
 * Full Company entity type (camelCase frontend format)
 */
export interface Company extends TrackedEntity {
  name: string;
  industry?: string;
  sector?: string;
  website?: string;
  domain?: string;
  location?: string;
  size?: string;
  founded?: string;
  description?: string;
  specialties?: string[];
  linkedinUrl?: string;
  contactCount?: number;
  revenue?: string;
  employees?: number;
  type?: string;
  logoUrl?: string;
  ceo?: string;
  branches?: string;
}

/**
 * Minimal Company type for lists and summaries
 */
export interface CompanySummary {
  id: EntityId;
  name: string;
  industry?: string;
  website?: string;
  location?: string;
  logoUrl?: string;
  contactCount?: number;
}

/**
 * Organization type (alias for Company, used in some contexts)
 */
export interface Organization extends Company {
  [key: string]: unknown;
}

// =============================================================================
// Company Input Types
// =============================================================================

/**
 * Input data for creating a company
 */
export interface CreateCompanyInput {
  name: string;
  industry?: string;
  website?: string;
  domain?: string;
  location?: string;
  size?: string;
  description?: string;
  linkedinUrl?: string;
  tags?: string[];
}

/**
 * Input data for updating a company
 */
export interface UpdateCompanyInput {
  name?: string;
  industry?: string;
  website?: string;
  domain?: string;
  location?: string;
  size?: string;
  description?: string;
  linkedinUrl?: string;
  tags?: string[];
  ceo?: string;
  branches?: string;
}

// =============================================================================
// Company Response Types
// =============================================================================

/**
 * Response type for company operations
 */
export interface CompanyResponse {
  success: boolean;
  data?: Company;
  error?: string;
}

// =============================================================================
// Employment Types (Contact-Company relationship)
// =============================================================================

/**
 * Employment details linking a contact to a company
 */
export interface EmploymentDetails {
  jobTitle?: string;
  startDate?: string;
  endDate?: string | null;
  isCurrent?: boolean;
}
