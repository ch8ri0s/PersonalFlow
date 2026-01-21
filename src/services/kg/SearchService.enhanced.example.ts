/**
 * SearchService with Metrics and Structured Logging Integration
 *
 * This file demonstrates how to integrate metrics and structured logging
 * into SearchService. Copy these patterns into the actual SearchService.ts
 *
 * Key Integration Points:
 * 1. Track search operations with type (semantic, keyword, duplicate)
 * 2. Log search queries and results
 * 3. Measure search performance
 * 4. Track search result counts
 */

import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import { RequestContext } from '../../types/RequestContext';

// Import metrics and logging
import { TrackMetrics, trackSearchOperation } from '../../utils/metrics';
import { logService, structuredLogger } from '../../utils/logging';

export interface SearchResult {
  id: string;
  type: string;
  name: string;
  relevance: number;
  [key: string]: any;
}

/**
 * Example: Enhanced SearchService with observability
 */
export class SearchServiceEnhanced extends BaseService {
  constructor(db: DatabaseService) {
    super('SearchService', db);
  }

  protected async initializeService(): Promise<void> {
    logService.info(
      'SearchService initialized',
      this.createDefaultContext('initialize'),
      {
        service: 'SearchService',
        operation: 'initialize',
        metadata: {
          supportsSemanticSearch: true,
          supportsKeywordSearch: true,
          supportsDuplicateDetection: true,
        },
      }
    );
  }

  /**
   * Semantic search using embeddings
   *
   * Integration Pattern:
   * - Track search type='semantic'
   * - Log query and result count
   * - Measure performance
   */
  @TrackMetrics({
    service: 'SearchService',
    operation: 'semanticSearch',
    trackDuration: true,
    trackRequests: true,
  })
  async semanticSearch(
    query: string,
    options: {
      type?: string;
      limit?: number;
      threshold?: number;
    } = {},
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('semanticSearch');

    logService.debug('Performing semantic search', reqContext, {
      service: 'SearchService',
      operation: 'semanticSearch',
      metadata: {
        queryLength: query.length,
        entityType: options.type,
        limit: options.limit || 10,
        threshold: options.threshold || 0.7,
      },
    });

    const startTime = performance.now();

    try {
      // Generate embedding for query
      // Search using vector similarity
      // const results = await this.vectorSearch(...)

      const results: SearchResult[] = []; // Placeholder

      const duration = performance.now() - startTime;

      // Track search operation
      trackSearchOperation('semantic', results.length, duration);

      logService.info('Semantic search completed', reqContext, {
        service: 'SearchService',
        operation: 'semanticSearch',
        performance: { duration },
        metadata: {
          queryLength: query.length,
          resultCount: results.length,
          avgRelevance:
            results.length > 0
              ? results.reduce((sum, r) => sum + r.relevance, 0) /
                results.length
              : 0,
        },
      });

      return {
        success: true,
        data: results,
      };
    } catch (error) {
      const duration = performance.now() - startTime;

      structuredLogger.error('Semantic search failed', reqContext, {
        error: error as Error,
        service: 'SearchService',
        operation: 'semanticSearch',
        context: {
          queryLength: query.length,
          duration,
        },
      });

      return {
        success: false,
        error: `Semantic search failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Keyword search
   *
   * Integration Pattern:
   * - Track search type='keyword'
   * - Log search terms
   * - Measure performance
   */
  @TrackMetrics({
    service: 'SearchService',
    operation: 'keywordSearch',
    trackDuration: true,
    trackRequests: true,
  })
  async keywordSearch(
    keywords: string[],
    options: {
      type?: string;
      limit?: number;
    } = {},
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('keywordSearch');

    logService.debug('Performing keyword search', reqContext, {
      service: 'SearchService',
      operation: 'keywordSearch',
      metadata: {
        keywordCount: keywords.length,
        keywords: keywords.slice(0, 5), // Log first 5 keywords only
        entityType: options.type,
        limit: options.limit || 10,
      },
    });

    const startTime = performance.now();

    try {
      // Perform keyword search
      // const results = await this.searchByKeywords(...)

      const results: SearchResult[] = []; // Placeholder

      const duration = performance.now() - startTime;

      // Track search operation
      trackSearchOperation('keyword', results.length, duration);

      logService.info('Keyword search completed', reqContext, {
        service: 'SearchService',
        operation: 'keywordSearch',
        performance: { duration },
        metadata: {
          keywordCount: keywords.length,
          resultCount: results.length,
        },
      });

      return {
        success: true,
        data: results,
      };
    } catch (error) {
      structuredLogger.error('Keyword search failed', reqContext, {
        error: error as Error,
        service: 'SearchService',
        operation: 'keywordSearch',
        context: {
          keywordCount: keywords.length,
        },
      });

      return {
        success: false,
        error: `Keyword search failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Find duplicate entities
   *
   * Integration Pattern:
   * - Track search type='duplicate'
   * - Log duplicate detection
   * - Track duplicate count
   */
  @TrackMetrics({
    service: 'SearchService',
    operation: 'findDuplicates',
    trackDuration: true,
    trackRequests: true,
  })
  async findDuplicates(
    entity: {
      type: string;
      name?: string;
      properties?: Record<string, any>;
    },
    options: {
      threshold?: number;
    } = {},
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('findDuplicates');

    logService.debug('Finding duplicate entities', reqContext, {
      service: 'SearchService',
      operation: 'findDuplicates',
      metadata: {
        entityType: entity.type,
        hasName: !!entity.name,
        threshold: options.threshold || 0.9,
      },
    });

    const startTime = performance.now();

    try {
      // Find duplicates using similarity
      // const results = await this.detectDuplicates(...)

      const results: SearchResult[] = []; // Placeholder

      const duration = performance.now() - startTime;

      // Track search operation
      trackSearchOperation('duplicate', results.length, duration);

      // Log with appropriate level based on results
      const logLevel = results.length > 0 ? 'warn' : 'debug';
      const logMethod =
        logLevel === 'warn' ? logService.warn : logService.debug;

      logMethod('Duplicate detection completed', reqContext, {
        service: 'SearchService',
        operation: 'findDuplicates',
        performance: { duration },
        metadata: {
          entityType: entity.type,
          duplicatesFound: results.length,
          requiresReview: results.length > 0,
        },
      });

      return {
        success: true,
        data: results,
      };
    } catch (error) {
      structuredLogger.error('Duplicate detection failed', reqContext, {
        error: error as Error,
        service: 'SearchService',
        operation: 'findDuplicates',
        context: {
          entityType: entity.type,
        },
      });

      return {
        success: false,
        error: `Duplicate detection failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Search by name
   *
   * Integration Pattern:
   * - Track keyword search
   * - Log search term
   * - Measure performance
   */
  @TrackMetrics({
    service: 'SearchService',
    trackDuration: true,
  })
  async searchByName(
    name: string,
    options: {
      type?: string;
      limit?: number;
      fuzzy?: boolean;
    } = {},
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('searchByName');

    logService.debug('Searching by name', reqContext, {
      service: 'SearchService',
      operation: 'searchByName',
      metadata: {
        nameLength: name.length,
        entityType: options.type,
        fuzzy: options.fuzzy || false,
        limit: options.limit || 10,
      },
    });

    const startTime = performance.now();

    try {
      // Perform name search
      // const results = await this.nameSearch(...)

      const results: SearchResult[] = []; // Placeholder

      const duration = performance.now() - startTime;

      // Track as keyword search
      trackSearchOperation('keyword', results.length, duration);

      logService.debug('Name search completed', reqContext, {
        service: 'SearchService',
        operation: 'searchByName',
        performance: { duration },
        metadata: {
          resultCount: results.length,
        },
      });

      return {
        success: true,
        data: results,
      };
    } catch (error) {
      structuredLogger.error('Name search failed', reqContext, {
        error: error as Error,
        service: 'SearchService',
        operation: 'searchByName',
        context: {
          nameLength: name.length,
        },
      });

      return {
        success: false,
        error: `Name search failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Search by email
   *
   * Integration Pattern:
   * - Track keyword search
   * - Log search (sanitize email for privacy)
   * - Exact match should be fast
   */
  @TrackMetrics({
    service: 'SearchService',
    trackDuration: true,
  })
  async searchByEmail(
    email: string,
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('searchByEmail');

    // Sanitize email for logging (show domain only)
    const sanitizedEmail = email.split('@')[1] || 'unknown';

    logService.debug('Searching by email', reqContext, {
      service: 'SearchService',
      operation: 'searchByEmail',
      metadata: {
        domain: sanitizedEmail, // Privacy: don't log full email
      },
    });

    const startTime = performance.now();

    try {
      // Perform email search
      // const results = await this.emailSearch(...)

      const results: SearchResult[] = []; // Placeholder

      const duration = performance.now() - startTime;

      // Track as keyword search
      trackSearchOperation('keyword', results.length, duration);

      logService.debug('Email search completed', reqContext, {
        service: 'SearchService',
        operation: 'searchByEmail',
        performance: { duration },
        metadata: {
          resultCount: results.length,
          exactMatch: results.length === 1,
        },
      });

      return {
        success: true,
        data: results,
      };
    } catch (error) {
      structuredLogger.error('Email search failed', reqContext, {
        error: error as Error,
        service: 'SearchService',
        operation: 'searchByEmail',
        context: {
          domain: sanitizedEmail,
        },
      });

      return {
        success: false,
        error: `Email search failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Advanced search with filters
   *
   * Integration Pattern:
   * - Track complex searches
   * - Log filter criteria
   * - Measure performance impact of filters
   */
  @TrackMetrics({
    service: 'SearchService',
    trackDuration: true,
    trackRequests: true,
  })
  async advancedSearch(
    filters: {
      type?: string;
      tags?: string[];
      dateRange?: { from: Date; to: Date };
      properties?: Record<string, any>;
    },
    context?: RequestContext
  ): Promise<ServiceResult<SearchResult[]>> {
    const reqContext = context || this.createDefaultContext('advancedSearch');

    logService.debug('Performing advanced search', reqContext, {
      service: 'SearchService',
      operation: 'advancedSearch',
      metadata: {
        entityType: filters.type,
        hasTagsFilter: !!filters.tags,
        tagCount: filters.tags?.length || 0,
        hasDateFilter: !!filters.dateRange,
        hasPropertiesFilter: !!filters.properties,
        filterCount: Object.keys(filters).length,
      },
    });

    const startTime = performance.now();

    try {
      // Perform advanced search
      // const results = await this.complexSearch(...)

      const results: SearchResult[] = []; // Placeholder

      const duration = performance.now() - startTime;

      // Track as keyword search
      trackSearchOperation('keyword', results.length, duration);

      logService.info('Advanced search completed', reqContext, {
        service: 'SearchService',
        operation: 'advancedSearch',
        performance: { duration },
        metadata: {
          filterCount: Object.keys(filters).length,
          resultCount: results.length,
          avgDurationPerFilter: duration / Object.keys(filters).length,
        },
      });

      return {
        success: true,
        data: results,
      };
    } catch (error) {
      structuredLogger.error('Advanced search failed', reqContext, {
        error: error as Error,
        service: 'SearchService',
        operation: 'advancedSearch',
        context: {
          filterCount: Object.keys(filters).length,
        },
      });

      return {
        success: false,
        error: `Advanced search failed: ${(error as Error).message}`,
      };
    }
  }
}

/**
 * Integration Checklist for SearchService.ts:
 *
 * 1. Add imports:
 *    import { TrackMetrics, trackSearchOperation } from '../../utils/metrics';
 *    import { logService, structuredLogger } from '../../utils/logging';
 *
 * 2. Add @TrackMetrics decorator to these methods:
 *    - semanticSearch
 *    - keywordSearch
 *    - findDuplicates
 *    - searchByName
 *    - searchByEmail
 *    - advancedSearch
 *
 * 3. Add structured logging:
 *    - logService.debug() for search operations
 *    - logService.info() for completed searches with results
 *    - logService.warn() when duplicates are found
 *    - structuredLogger.error() for failures
 *
 * 4. Track search operations:
 *    - trackSearchOperation('semantic', resultCount, duration) for semantic
 *    - trackSearchOperation('keyword', resultCount, duration) for keyword
 *    - trackSearchOperation('duplicate', resultCount, duration) for duplicates
 *
 * 5. Privacy considerations:
 *    - Sanitize emails in logs (show domain only)
 *    - Don't log full search queries if they contain PII
 *    - Log query length instead of full content
 *
 * 6. Performance logging:
 *    - Always include duration in metadata
 *    - Log result count
 *    - Log filter complexity for advanced searches
 *
 * 7. Result quality metrics:
 *    - Log average relevance for semantic search
 *    - Log exact match vs fuzzy match
 *    - Log duplicate confidence scores
 */
