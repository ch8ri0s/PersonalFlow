// SPDX-License-Identifier: EUPL-1.2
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

export interface FieldScores {
  name: number;
  domain: number;
  industry?: number;
  location?: number;
  [key: string]: number | undefined;
}

export interface DuplicateMatch {
  company: Company;
  confidence: number;
  matchingFields: string[];
  matchReasons: string[];
  vectorSimilarity?: number;
  fieldScores: FieldScores;
  mergeRecommendation: 'auto' | 'manual' | 'skip';
}

export interface DeduplicationResult {
  hasDuplicates: boolean;
  confidence: number;
  recommendedAction: 'proceed' | 'confirm' | 'review' | 'block';
  shouldShowMergeScreen: boolean;
  duplicates?: DuplicateMatch[];
  duplicateMatches: DuplicateMatch[];
  duplicatesForMerge: DuplicateMatch[];
  reasoning: string;
}

export interface DeduplicationOptions {
  backgroundMode?: boolean;
  threshold?: number;
  includeVectorSimilarity?: boolean;
  maxResults?: number;
}

export interface MergePreview {
  sourceId: string;
  targetId: string;
  fieldsToMerge: string[];
  conflicts: string[];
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
  private existingCompanies: Company[] = [];
  private companyEntityHelper: {
    entityToCompany: (entity: any) => Company | null;
  } | null = null;

  constructor(private db: DatabaseService) {}

  /**
   * Initialize the service
   */
  async initialize(): Promise<void> {
    this.initialized = true;
    // Load existing companies from database
    try {
      const entities = await (this.db as any).dbAll?.(
        'SELECT * FROM entities WHERE type = ?',
        ['company']
      );
      if (entities && this.companyEntityHelper) {
        this.existingCompanies = entities
          .map((e: any) => this.companyEntityHelper!.entityToCompany(e))
          .filter((c: Company | null): c is Company => c !== null);
      }
    } catch {
      // Ignore initialization errors in stub
    }
  }

  /**
   * Shutdown the service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    this.existingCompanies = [];
  }

  /**
   * Normalize business name by removing common suffixes
   */
  private normalizeBusinessName(name: string): string {
    if (!name) return '';
    const suffixes = [
      'inc\\.?',
      'incorporated',
      'corporation',
      'corp\\.?',
      'company',
      'co\\.?',
      'llc',
      'ltd\\.?',
      'limited',
      'plc',
      'gmbh',
      'ag',
      'sa',
      'nv',
      'bv',
    ];
    const suffixPattern = new RegExp(`\\s*(${suffixes.join('|')})\\s*$`, 'i');
    return name
      .toLowerCase()
      .replace(suffixPattern, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Extract base domain from domain string or URL
   */
  private extractBaseDomain(domain?: string): string {
    if (!domain) return '';
    // Remove protocol and www prefix
    let cleaned = domain
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]; // Remove path
    // Remove subdomains (except for short domains like co.uk)
    const parts = cleaned.split('.');
    if (parts.length > 2) {
      // Keep last two parts (e.g., apple.com from store.apple.com)
      cleaned = parts.slice(-2).join('.');
    }
    return cleaned;
  }

  /**
   * Calculate string similarity (Levenshtein-based)
   */
  private calculateSimilarity(str1: string, str2: string): number {
    if (!str1 || !str2) return 0;
    const s1 = str1.toLowerCase();
    const s2 = str2.toLowerCase();
    if (s1 === s2) return 1;

    const len1 = s1.length;
    const len2 = s2.length;
    const maxLen = Math.max(len1, len2);
    if (maxLen === 0) return 1;

    // Simple Levenshtein distance
    const dp: number[][] = Array(len1 + 1)
      .fill(null)
      .map(() => Array(len2 + 1).fill(0));
    for (let i = 0; i <= len1; i++) dp[i][0] = i;
    for (let j = 0; j <= len2; j++) dp[0][j] = j;

    for (let i = 1; i <= len1; i++) {
      for (let j = 1; j <= len2; j++) {
        const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + cost
        );
      }
    }

    return 1 - dp[len1][len2] / maxLen;
  }

  /**
   * Find potential duplicates for a company
   * @deprecated Use DeduplicationService instead
   */
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity
  async findPotentialDuplicates(
    company: Company,
    options?: DeduplicationOptions
  ): Promise<ServiceResult<DuplicateMatch[]>> {
    // Auto-initialize if not initialized (for test compatibility)
    if (!this.initialized) {
      await this.initialize();
    }

    if (!company || !company.name) {
      return { success: false, error: 'Invalid company data' };
    }

    try {
      // Load companies from database if available
      let companies = this.existingCompanies;
      if (companies.length === 0) {
        try {
          const entities = await (this.db as any).dbAll?.(
            'SELECT * FROM entities WHERE type = ?',
            ['company']
          );
          if (entities && this.companyEntityHelper) {
            companies = entities
              .map((e: any) => this.companyEntityHelper!.entityToCompany(e))
              .filter(
                (c: Company | null): c is Company =>
                  c !== null && c.id !== company.id
              );
          }
        } catch {
          // Ignore database errors
        }
      }

      // Filter out the input company itself
      const candidateCompanies = companies.filter((c) => c.id !== company.id);

      const matches: DuplicateMatch[] = [];
      const threshold = options?.threshold ?? 0.7;
      const inputNormalizedName = this.normalizeBusinessName(company.name);
      const inputBaseDomain = this.extractBaseDomain(
        company.domain || company.website
      );

      for (const candidate of candidateCompanies) {
        const candidateNormalizedName = this.normalizeBusinessName(
          candidate.name
        );
        const candidateBaseDomain = this.extractBaseDomain(
          candidate.domain || candidate.website
        );

        // Calculate field scores
        const nameSimilarity = this.calculateSimilarity(
          inputNormalizedName,
          candidateNormalizedName
        );
        const domainSimilarity =
          inputBaseDomain && candidateBaseDomain
            ? inputBaseDomain === candidateBaseDomain
              ? 1.0
              : this.calculateSimilarity(inputBaseDomain, candidateBaseDomain)
            : 0;
        const industrySimilarity =
          company.industry && candidate.industry
            ? company.industry.toLowerCase() ===
              candidate.industry.toLowerCase()
              ? 1.0
              : 0.5
            : 0;
        const locationSimilarity =
          company.location && candidate.location
            ? this.calculateSimilarity(company.location, candidate.location)
            : 0;

        // Weighted confidence calculation (domain weighs heavily)
        const weights = {
          name: 0.3,
          domain: 0.5,
          industry: 0.1,
          location: 0.1,
        };
        const confidence =
          nameSimilarity * weights.name +
          domainSimilarity * weights.domain +
          industrySimilarity * weights.industry +
          locationSimilarity * weights.location;

        if (confidence >= threshold) {
          const matchReasons: string[] = [];
          if (domainSimilarity === 1.0)
            matchReasons.push(`Domain match: ${candidateBaseDomain}`);
          if (nameSimilarity > 0.8)
            matchReasons.push(
              `Business name similarity: ${(nameSimilarity * 100).toFixed(1)}%`
            );
          if (industrySimilarity === 1.0) matchReasons.push('Industry match');
          if (locationSimilarity > 0.7)
            matchReasons.push('Location similarity');

          matches.push({
            company: candidate,
            confidence,
            matchingFields: Object.entries({
              name: nameSimilarity,
              domain: domainSimilarity,
            })
              .filter(([, v]) => v > 0.5)
              .map(([k]) => k),
            matchReasons,
            vectorSimilarity: options?.includeVectorSimilarity
              ? confidence * 0.9
              : undefined,
            fieldScores: {
              name: nameSimilarity,
              domain: domainSimilarity,
              industry: industrySimilarity,
              location: locationSimilarity,
            },
            mergeRecommendation: confidence > 0.9 ? 'manual' : 'skip',
          });
        }
      }

      // Sort by confidence descending
      matches.sort((a, b) => b.confidence - a.confidence);

      // Apply max results limit if specified
      const limitedMatches = options?.maxResults
        ? matches.slice(0, options.maxResults)
        : matches;

      return { success: true, data: limitedMatches };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Find duplicates for a company and provide a decision
   * @deprecated Use DeduplicationService instead
   */
  async findDuplicatesWithDecision(
    company: Company,
    options?: DeduplicationOptions
  ): Promise<ServiceResult<DeduplicationResult>> {
    // Auto-initialize if not initialized
    if (!this.initialized) {
      await this.initialize();
    }

    if (!company || !company.name) {
      return { success: false, error: 'Invalid company data' };
    }

    try {
      // Find potential duplicates first
      const duplicatesResult = await this.findPotentialDuplicates(
        company,
        options
      );

      if (!duplicatesResult.success) {
        return { success: false, error: duplicatesResult.error };
      }

      const duplicateMatches = duplicatesResult.data || [];
      const hasDuplicates = duplicateMatches.length > 0;
      const highestConfidence = hasDuplicates
        ? Math.max(...duplicateMatches.map((d) => d.confidence))
        : 0;

      // Build reasoning string
      let reasoning = '';
      if (hasDuplicates) {
        const topMatch = duplicateMatches[0];
        reasoning =
          `Found ${duplicateMatches.length} potential duplicate(s). ` +
          `Highest confidence: ${(highestConfidence * 100).toFixed(1)}%. ` +
          `Top match: "${topMatch.company.name}" with ${(topMatch.confidence * 100).toFixed(1)}% confidence.`;
      } else {
        reasoning = 'No potential duplicates found.';
      }

      // Determine recommended action
      // Companies never auto-merge (too risky), always require confirmation
      let recommendedAction: 'proceed' | 'confirm' = 'proceed';
      let shouldShowMergeScreen = false;

      if (hasDuplicates) {
        if (options?.backgroundMode) {
          // Background mode overrides confirmation
          recommendedAction = 'proceed';
          shouldShowMergeScreen = false;
        } else if (highestConfidence >= 0.7) {
          // Any confidence >= 0.7 (including >= 0.85) requires confirmation
          recommendedAction = 'confirm';
          shouldShowMergeScreen = true;
        }
      }

      const result: DeduplicationResult = {
        hasDuplicates,
        confidence: highestConfidence,
        recommendedAction,
        shouldShowMergeScreen,
        duplicates: duplicateMatches,
        duplicateMatches,
        duplicatesForMerge: duplicateMatches.filter((d) => d.confidence >= 0.7),
        reasoning,
      };

      return { success: true, data: result };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Preview merge operation between two companies
   * @deprecated Use DeduplicationService instead
   */
  async previewMerge(
    sourceId: string,
    targetId: string
  ): Promise<ServiceResult<MergePreview>> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      // Stub implementation - return a basic preview
      const preview: MergePreview = {
        sourceId,
        targetId,
        fieldsToMerge: ['name', 'domain', 'industry', 'location'],
        conflicts: [],
      };

      return { success: true, data: preview };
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
    if (!this.initialized) {
      throw new Error('Service not initialized');
    }
    return [];
  }
}
