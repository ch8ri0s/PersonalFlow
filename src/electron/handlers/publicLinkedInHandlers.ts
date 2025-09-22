/**
 * Public LinkedIn Handlers
 *
 * IPC handlers for the simplified public LinkedIn scraper service
 * Uses only public data sources without authentication
 */

import { ipcMain } from 'electron';
import { z } from 'zod';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { PublicLinkedInScraperService } from '../../services/linkedin/PublicLinkedInScraperService';
import {
  sanitizeContactForLog,
  sanitizeSearchQueryForLog,
} from '../../utils/piiSanitizer';
import {
  validateTextField,
  validateURL,
  ValidationResult,
} from '../../utils/validation';
import { rateLimiterManager } from '../../utils/rateLimiter';
import { withLinkedInEnrichmentRateLimit } from './middlewares/sharedMiddlewares';

// Initialize rate limiters if not already done
if (!rateLimiterManager.getAllStats()['linkedin_enrichment']) {
  rateLimiterManager.initializePredefinedLimiters();
}

// Rate limiting is applied via wrapper

/**
 * Enhanced LinkedIn search query validation
 */
function validateLinkedInSearchQuery(query: string): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!query || typeof query !== 'string') {
    return {
      isValid: false,
      errors: ['Search query is required'],
      warnings: [],
    };
  }

  const trimmedQuery = query.trim();

  // Length validation
  if (trimmedQuery.length === 0) {
    errors.push('Search query cannot be empty');
  }

  if (trimmedQuery.length > 200) {
    errors.push('Search query too long (max 200 characters)');
  }

  // Basic text field validation for XSS protection
  const textValidation = validateTextField(
    trimmedQuery,
    'LinkedIn search query',
    {
      required: true,
      maxLength: 200,
      sanitize: true,
    }
  );

  errors.push(...textValidation.errors);
  warnings.push(...textValidation.warnings);

  // Additional LinkedIn-specific validation
  if (trimmedQuery.length < 3) {
    warnings.push('Search query is very short, results may be limited');
  }

  // Check for potentially problematic characters
  if (/[<>'"&]/.test(trimmedQuery)) {
    warnings.push(
      'Search query contains special characters that may affect results'
    );
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: typeof textValidation.sanitizedValue === 'string'
      ? textValidation.sanitizedValue
      : trimmedQuery,
  };
}

/**
 * Enhanced LinkedIn URL validation
 */
function validateLinkedInURL(url: string): ValidationResult {
  if (!url || typeof url !== 'string') {
    return {
      isValid: false,
      errors: ['LinkedIn URL is required'],
      warnings: [],
    };
  }

  // Use comprehensive URL validation
  const urlValidation = validateURL(url, 'LinkedIn URL');

  if (!urlValidation.isValid) {
    return urlValidation;
  }

  // Additional LinkedIn-specific validation
  const errors: string[] = [];
  const warnings: string[] = [];

  try {
    const urlObj = new URL(url);

    // Check if it's actually a LinkedIn URL
    if (!urlObj.hostname.includes('linkedin.com')) {
      warnings.push('URL does not appear to be from LinkedIn');
    }

    // Check for valid LinkedIn profile path patterns
    const validPatterns = [
      /\/in\/[a-zA-Z0-9-]+\/?$/, // Personal profiles
      /\/company\/[a-zA-Z0-9-]+\/?$/, // Company pages
      /\/school\/[a-zA-Z0-9-]+\/?$/, // School pages
    ];

    const hasValidPattern = validPatterns.some((pattern) =>
      pattern.test(urlObj.pathname)
    );
    if (!hasValidPattern) {
      warnings.push('URL may not be a valid LinkedIn profile or page');
    }
  } catch (_urlError) {
    errors.push('Invalid URL format');
  }

  return {
    isValid: errors.length === 0,
    errors: [...urlValidation.errors, ...errors],
    warnings: [...urlValidation.warnings, ...warnings],
    sanitizedValue: urlValidation.sanitizedValue,
  };
}

/**
 * Public LinkedIn service wrapper for HandlerFactory
 */
export class PublicLinkedInService {
  constructor(
    private publicLinkedInScraperService: PublicLinkedInScraperService
  ) {}

  async searchLinkedInProfile(
    query: string
  ): Promise<{ success: boolean; data?: any; message?: string }> {
    try {
      // Apply rate limiting for LinkedIn search
      const rateLimitResult = rateLimiterManager.checkLimit(
        'linkedin_enrichment',
        { userId: 'default' }
      );

      if (!rateLimitResult.allowed) {
        return {
          success: false,
          message: `LinkedIn search rate limit exceeded. Please wait ${Math.ceil((rateLimitResult.retryAfter || 1800) / 60)} minutes before searching again.`,
        };
      }

      // Validate search query
      const queryValidation = validateLinkedInSearchQuery(query);

      if (!queryValidation.isValid) {
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );
        return {
          success: false,
          message: `Search query validation failed: ${queryValidation.errors.join('; ')}`,
        };
      }

      const sanitizedQuery = sanitizeSearchQueryForLog(query);
      logger.debug('Searching LinkedIn profile', {
        query: sanitizedQuery,
        remainingRequests: rateLimitResult.remainingRequests,
      });

      if (!this.publicLinkedInScraperService) {
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );
        return {
          success: false,
          message: 'Public LinkedIn scraper service not available',
        };
      }

      try {
        const sanitizedQuery = typeof queryValidation.sanitizedValue === 'string'
          ? queryValidation.sanitizedValue
          : query;

        const result =
          await this.publicLinkedInScraperService.searchLinkedInProfile(
            sanitizedQuery
          );

        // Record rate limit usage
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          result.success
        );

        logger.info('LinkedIn profile search completed:', {
          success: result.success,
          query: sanitizedQuery,
          hasData: !!result.data,
        });

        return result;
      } catch (searchError) {
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );

        const errorMessage =
          searchError instanceof Error
            ? searchError.message
            : 'Unknown search error';
        logger.error('LinkedIn search error:', {
          query: sanitizedQuery,
          error: errorMessage,
        });

        return {
          success: false,
          message: `Search failed: ${errorMessage}`,
        };
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      logger.error('LinkedIn search service error:', {
        error: errorMessage,
      });

      return {
        success: false,
        message: `Service error: ${errorMessage}`,
      };
    }
  }

  async searchWikipedia(
    query: string
  ): Promise<{ success: boolean; data?: any; message?: string }> {
    try {
      // Apply rate limiting for search operations (less strict for Wikipedia)
      const rateLimitResult = rateLimiterManager.checkLimit(
        'search_operations',
        { userId: 'default' }
      );

      if (!rateLimitResult.allowed) {
        return {
          success: false,
          message: `Search rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds before searching again.`,
        };
      }

      // Validate search query
      const queryValidation = validateLinkedInSearchQuery(query); // Reuse validation logic

      if (!queryValidation.isValid) {
        rateLimiterManager.recordResult(
          'search_operations',
          { userId: 'default' },
          false
        );
        return {
          success: false,
          message: `Search query validation failed: ${queryValidation.errors.join('; ')}`,
        };
      }

      const sanitizedQuery = sanitizeSearchQueryForLog(query);
      logger.debug('Searching Wikipedia', {
        query: sanitizedQuery,
        remainingRequests: rateLimitResult.remainingRequests,
      });

      if (!this.publicLinkedInScraperService) {
        rateLimiterManager.recordResult(
          'search_operations',
          { userId: 'default' },
          false
        );
        return {
          success: false,
          message: 'Search service not available',
        };
      }

      try {
        const sanitizedQuery = typeof queryValidation.sanitizedValue === 'string'
          ? queryValidation.sanitizedValue
          : query;

        const result = await this.publicLinkedInScraperService.searchWikipedia(
          sanitizedQuery
        );

        // Record rate limit usage
        rateLimiterManager.recordResult(
          'search_operations',
          { userId: 'default' },
          result.success
        );

        logger.info('Wikipedia search completed:', {
          success: result.success,
          query: sanitizedQuery,
          hasData: !!result.data,
        });

        return result;
      } catch (searchError) {
        rateLimiterManager.recordResult(
          'search_operations',
          { userId: 'default' },
          false
        );

        const errorMessage =
          searchError instanceof Error
            ? searchError.message
            : 'Unknown search error';
        logger.error('Wikipedia search error:', {
          query: sanitizedQuery,
          error: errorMessage,
        });

        return {
          success: false,
          message: `Wikipedia search failed: ${errorMessage}`,
        };
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      logger.error('Wikipedia search service error:', {
        error: errorMessage,
      });

      return {
        success: false,
        message: `Service error: ${errorMessage}`,
      };
    }
  }

  async enhanceContact(
    contact: any
  ): Promise<{ success: boolean; data?: any; message?: string }> {
    try {
      // Apply rate limiting for LinkedIn enrichment
      const rateLimitResult = rateLimiterManager.checkLimit(
        'linkedin_enrichment',
        { userId: 'default' }
      );

      if (!rateLimitResult.allowed) {
        logger.warn('LinkedIn enrichment rate limit exceeded:', {
          remainingRequests: rateLimitResult.remainingRequests,
          resetTime: rateLimitResult.resetTime,
          retryAfter: rateLimitResult.retryAfter,
        });

        return {
          success: false,
          message: `LinkedIn enrichment rate limit exceeded. Please wait ${Math.ceil((rateLimitResult.retryAfter || 1800) / 60)} minutes before trying again.`,
        };
      }

      const sanitizedContact = sanitizeContactForLog(contact);
      logger.debug('Enhancing contact with PublicLinkedInScraperService', {
        contact: sanitizedContact,
        remainingRequests: rateLimitResult.remainingRequests,
      });

      if (!contact || !contact.id) {
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );
        return {
          success: false,
          message: 'Contact must have an ID for enrichment',
        };
      }

      if (!contact.first_name && !contact.last_name) {
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );
        return {
          success: false,
          message:
            'Contact must have at least first name or last name for LinkedIn enrichment',
        };
      }

      // Validate contact data before processing
      const contactName =
        `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
      const queryValidation = validateLinkedInSearchQuery(contactName);

      if (!queryValidation.isValid) {
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );
        return {
          success: false,
          message: `Contact name validation failed: ${queryValidation.errors.join('; ')}`,
        };
      }

      if (queryValidation.warnings && queryValidation.warnings.length > 0) {
        logger.warn('LinkedIn search query warnings:', {
          contact: sanitizedContact,
          warnings: queryValidation.warnings,
        });
      }

      // Use ContactEnhancementService if available for full enrichment with logging
      const services = getServices();
      if (services.contactEnhancementService && contact.id) {
        logger.info(
          'Using ContactEnhancementService for full enrichment with history logging'
        );

        try {
          const enhancementResult =
            await services.contactEnhancementService.enhanceContact(contact.id);

          if (enhancementResult.success && enhancementResult.data) {
            rateLimiterManager.recordResult(
              'linkedin_enrichment',
              { userId: 'default' },
              true
            );

            // Return the enriched data in the expected format for the UI
            const _enrichedContact = enhancementResult.data;
            const publicData =
              await this.publicLinkedInScraperService.enhanceContact(contact);

            return {
              success: true,
              data: {
                ...publicData.data,
                enrichmentHistory: enhancementResult.data || {},
                relationships: enhancementResult.data || {},
              },
            };
          } else {
            // Fallback to direct service call if enhancement service fails
            logger.warn(
              'ContactEnhancementService failed, falling back to direct enrichment'
            );
          }
        } catch (error) {
          logger.warn(
            'Error using ContactEnhancementService, falling back to direct enrichment:',
            { error: String(error) }
          );
        }
      }

      try {
        const result =
          await this.publicLinkedInScraperService.enhanceContact(contact);

        // Record successful rate limit usage
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          result.success
        );

        logger.info('LinkedIn contact enhancement completed:', {
          success: result.success,
          contact: sanitizedContact,
          hasData: !!result.data,
        });

        return result;
      } catch (enhancementError) {
        // Record failed rate limit usage
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );

        const errorMessage =
          enhancementError instanceof Error
            ? enhancementError.message
            : 'Unknown enhancement error';
        logger.error('LinkedIn enhancement error:', {
          contact: sanitizedContact,
          error: errorMessage,
        });

        return {
          success: false,
          message: `Enhancement failed: ${errorMessage}`,
        };
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      logger.error('LinkedIn enhancement service error:', {
        error: errorMessage,
      });

      return {
        success: false,
        message: `Service error: ${errorMessage}`,
      };
    }
  }

  async getLinkedInProfileFromURL(
    url: string
  ): Promise<{ success: boolean; data?: any; message?: string }> {
    try {
      // Apply rate limiting for LinkedIn URL fetching
      const rateLimitResult = rateLimiterManager.checkLimit(
        'linkedin_enrichment',
        { userId: 'default' }
      );

      if (!rateLimitResult.allowed) {
        return {
          success: false,
          message: `LinkedIn URL fetch rate limit exceeded. Please wait ${Math.ceil((rateLimitResult.retryAfter || 1800) / 60)} minutes before trying again.`,
        };
      }

      // Validate LinkedIn URL
      const urlValidation = validateLinkedInURL(url);

      if (!urlValidation.isValid) {
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );
        return {
          success: false,
          message: `LinkedIn URL validation failed: ${urlValidation.errors.join('; ')}`,
        };
      }

      if (urlValidation.warnings && urlValidation.warnings.length > 0) {
        logger.warn('LinkedIn URL warnings:', {
          url: url,
          warnings: urlValidation.warnings,
        });
      }

      logger.debug('Fetching LinkedIn profile from URL', {
        url: url,
        remainingRequests: rateLimitResult.remainingRequests,
      });

      if (!this.publicLinkedInScraperService) {
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );
        return {
          success: false,
          message: 'LinkedIn scraper service not available',
        };
      }

      try {
        const services = getServices();
        const result =
          await services.publicLinkedInScraperService!.getLinkedInProfileFromURL(
            urlValidation.sanitizedValue || url
          );

        // Record rate limit usage
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          result.success
        );

        logger.info('LinkedIn profile fetch completed:', {
          success: result.success,
          url: url,
          hasData: !!result.data,
        });

        return result;
      } catch (fetchError) {
        rateLimiterManager.recordResult(
          'linkedin_enrichment',
          { userId: 'default' },
          false
        );

        const errorMessage =
          fetchError instanceof Error
            ? fetchError.message
            : 'Unknown fetch error';
        logger.error('LinkedIn profile fetch error:', {
          url: url,
          error: errorMessage,
        });

        return {
          success: false,
          message: `Profile fetch failed: ${errorMessage}`,
        };
      }
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      logger.error('LinkedIn URL fetch service error:', {
        error: errorMessage,
      });

      return {
        success: false,
        message: `Service error: ${errorMessage}`,
      };
    }
  }
}

/**
 * Register all public LinkedIn IPC handlers using HandlerFactory pattern
 */
export function registerPublicLinkedInHandlers(): string[] {
  logger.info('Starting registration of public LinkedIn IPC handlers');
  const registeredEvents: string[] = [];

  try {
    // Check if service is available first
    const services = getServices();
    if (!services.publicLinkedInScraperService) {
      logger.warn(
        'Public LinkedIn scraper service not initialized, skipping handler registration'
      );
      return [];
    }

    logger.info('Creating PublicLinkedInServiceWrapper...');
    const wrapper = new PublicLinkedInService(
      services.publicLinkedInScraperService
    );

    // Zod schemas
    const searchQuerySchema = z.string().trim().min(1).max(200);
    const enhanceContactSchema = z
      .object({
        id: z.string().optional(),
        first_name: z.string().optional(),
        last_name: z.string().optional(),
      })
      .refine((d) => !!(d.first_name || d.last_name), {
        message: 'first_name or last_name required',
      });

    // Search for LinkedIn profile using public data
    const searchProfileEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'public-linkedin:search-profile',
      withLinkedInEnrichmentRateLimit((query: string) =>
        wrapper.searchLinkedInProfile(query)
      ),
      {
        context: 'Public LinkedIn Handler',
        operation: 'Search LinkedIn Profile',
        requiredParams: ['query'],
        schema: searchQuerySchema,
      }
    );
    registeredEvents.push(searchProfileEvent);

    // Search Wikipedia for person information
    const searchWikipediaEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'public-linkedin:search-wikipedia',
      withLinkedInEnrichmentRateLimit((query: string) =>
        wrapper.searchWikipedia(query)
      ),
      {
        context: 'Public LinkedIn Handler',
        operation: 'Search Wikipedia',
        requiredParams: ['query'],
        schema: searchQuerySchema,
      }
    );
    registeredEvents.push(searchWikipediaEvent);

    // Enhanced contact search using public data sources
    const enhanceContactEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'public-linkedin:enhance-contact',
      (contactData: any) => wrapper.enhanceContact(contactData),
      {
        context: 'Public LinkedIn Handler',
        operation: 'Enhance Contact',
        schema: enhanceContactSchema,
      }
    );
    registeredEvents.push(enhanceContactEvent);

    logger.info(
      'Public LinkedIn handlers registered successfully using HandlerFactory:',
      {
        events: registeredEvents,
      }
    );

    return registeredEvents;
  } catch (error) {
    logger.warn(
      'Public LinkedIn scraper service not available, skipping handlers registration:',
      {
        error: error instanceof Error ? error.message : String(error),
      }
    );
    return [];
  }
}
