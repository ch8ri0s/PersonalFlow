// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared Company Types
 *
 * These types are used across both frontend and backend to ensure
 * consistent data structures for company-related operations.
 */

/**
 * Company option for autocomplete and selection
 * Used in CompanyAutocomplete component and company:search IPC handler
 */
export interface CompanyOption {
  id: string;
  name: string;
  domain?: string;
  employeeCount?: number;
  isNew?: boolean;
}

/**
 * Request format for company search IPC handler
 */
export interface CompanySearchRequest {
  query: string;
  limit?: number;
}

/**
 * Response format for company search IPC handler
 */
export interface CompanySearchResult {
  companies: CompanyOption[];
  hasMore: boolean;
  totalCount: number;
  error?: string; // Error message if search failed
}

/**
 * Employment details for company relationships
 */
export interface EmploymentDetails {
  jobTitle?: string;
  startDate?: Date | string;
  endDate?: Date | string;
  isCurrent?: boolean;
}

/**
 * Company data from Step 3 of contact creation workflow
 */
export interface CompanyStepData {
  company?: {
    name: string;
    id?: string; // ID if existing company selected
  };
  employment?: EmploymentDetails;
}

/**
 * Company extraction result from intelligence service
 */
export interface CompanyExtractionResult {
  name: string;
  source: 'linkedin' | 'email' | 'job_title' | 'bio' | 'manual';
  confidence: number;
  domain?: string;
  existingId?: string; // ID if company already exists in database
}
