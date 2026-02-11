/**
 * Types for CompanyExtractionService
 * Story 5.3: Extract Companies from Gmail Data
 *
 * All backend types use snake_case per PersonalFlow conventions.
 */

/** Result of extracting a company from an email domain */
export interface CompanyExtraction {
  domain: string;
  company_name: string;
  confidence: number; // 0.0-1.0
  source: 'domain';
  matched_company_id?: string; // If matched to existing KG entity
}

/** Options for company extraction */
export interface CompanyExtractionOptions {
  /** Skip public email provider filtering (for testing) */
  skip_public_filter?: boolean;
}
