/**
 * CompanyDeduplicationService - LEGACY STUB FOR TEST COMPATIBILITY
 *
 * WARNING: This is a stub implementation to support legacy tests.
 * The actual PersonalFlow architecture uses Knowledge Graph entities,
 * not standalone company services.
 *
 * For production code, use:
 * - DeduplicationService with CompanyDeduplicationStrategy
 * - DeduplicationOrchestrator for orchestration
 *
 * DO NOT use this service in production code.
 */

import type DatabaseService from '../database';

export interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  website?: string;
  [key: string]: any;
}

export interface DuplicateMatch {
  company: Company;
  confidence: number;
  matchingFields: string[];
}

export interface DeduplicationResult {
  hasDuplicates: boolean;
  confidence: number;
  recommendedAction: 'proceed' | 'review' | 'block';
  shouldShowMergeScreen: boolean;
  duplicates?: DuplicateMatch[];
}

export interface DeduplicationOptions {
  backgroundMode?: boolean;
  threshold?: number;
}

export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Stub implementation for legacy test compatibility
 */
export class CompanyDeduplicationService {
  private initialized = false;

  constructor(private db: DatabaseService) {}

  /**
   * Initialize the service
   */
  async initialize(): Promise<void> {
    this.initialized = true;
  }

  /**
   * Shutdown the service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
  }

  /**
   * Find duplicates for a company and provide a decision
   * @deprecated Use DeduplicationService instead
   */
  async findDuplicatesWithDecision(
    company: Company,
    _options?: DeduplicationOptions
  ): Promise<ServiceResult<DeduplicationResult>> {
    if (!this.initialized) {
      return {
        success: false,
        error: 'Service not initialized',
      };
    }

    if (!company || !company.name) {
      return {
        success: false,
        error: 'Invalid company data',
      };
    }

    try {
      // Stub implementation - always returns no duplicates
      // In production, this would use DeduplicationService
      const result: DeduplicationResult = {
        hasDuplicates: false,
        confidence: 0,
        recommendedAction: 'proceed',
        shouldShowMergeScreen: false,
        duplicates: [],
      };

      return {
        success: true,
        data: result,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Check if service is initialized, throw if not
   * @private
   */
  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('Service not initialized');
    }
  }

  /**
   * Find exact duplicates
   * @deprecated Use DeduplicationService instead
   */
  async findExactDuplicates(_company: Company): Promise<Company[]> {
    this.ensureInitialized();
    return [];
  }

  /**
   * Find similar companies
   * @deprecated Use DeduplicationService instead
   */
  async findSimilarCompanies(
    _company: Company,
    _threshold: number = 0.8
  ): Promise<DuplicateMatch[]> {
    // Check initialization and return empty array
    if (!this.initialized) {
      throw new Error('Service not initialized');
    }
    return [];
  }
}
