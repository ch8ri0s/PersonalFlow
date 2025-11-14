/**
 * Contact Query IPC Handlers
 * Handles contact queries (relationships, validation, duplicate checking)
 *
 * UPDATED: Now uses DeduplicationService for consistent duplicate detection
 * across all contact sources (Gmail, Apple Contacts, CSV, manual entry)
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import { Services } from '../../../../types/serviceManager';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';
import type { Entity } from '../../../../services/kg/EntityService.types';

/**
 * Helper: Check for duplicates using DeduplicationService
 * Replaces legacy email/phone/name search helpers with unified framework
 */
async function checkForDuplicatesWithDeduplicationService(
  deduplicationService: any,
  contactData: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    company?: string;
    emails?: any[];
    phones?: any[];
  }
): Promise<{ hasDuplicates: boolean; duplicates: any[]; highestConfidence: number }> {
  try {
    // Build candidate entity for duplicate checking
    const candidateEntity: Partial<Entity> = {
      id: 'temp-check-' + Date.now(),
      type: 'Contact',
      name: [contactData.firstName, contactData.lastName].filter(Boolean).join(' '),
      properties: {
        first_name: contactData.firstName,
        last_name: contactData.lastName,
        // Use first email/phone from arrays if provided
        email: contactData.email || contactData.emails?.[0]?.address || contactData.emails?.[0],
        phone: contactData.phone || contactData.phones?.[0]?.number || contactData.phones?.[0],
        company: contactData.company,
      },
      confidence: 1.0,
      created_at: new Date(),
    };

    // Use DeduplicationService to find duplicates (80% threshold)
    const dedupeResult = await deduplicationService.findDuplicates({
      entity: candidateEntity as Entity,
      entityType: 'Contact',
      threshold: 0.8,
    });

    if (!dedupeResult.success || !dedupeResult.data.hasDuplicates) {
      return {
        hasDuplicates: false,
        duplicates: [],
        highestConfidence: 0,
      };
    }

    // Extract duplicates from cluster
    const cluster = dedupeResult.data.entityCluster;
    const duplicates: any[] = [];
    let highestConfidence = 0;

    if (cluster && cluster.entities.length > 1) {
      // Filter out the temp candidate entity
      const realDuplicates = cluster.entities.filter(e => e.id !== candidateEntity.id);

      for (const dup of realDuplicates) {
        const confidence = cluster.avgSimilarity || 0;
        duplicates.push({
          ...dup,
          confidence,
          matchReason: 'deduplication_service', // Ensemble of email, phone, name, company
        });
        highestConfidence = Math.max(highestConfidence, confidence);
      }
    }

    logger.debug('Duplicate check via DeduplicationService', {
      candidateName: candidateEntity.name,
      duplicatesFound: duplicates.length,
      highestConfidence,
    });

    return {
      hasDuplicates: duplicates.length > 0,
      duplicates,
      highestConfidence,
    };
  } catch (error) {
    logger.error('Deduplication check failed:', error as Error);
    // Fail open - return no duplicates on error
    return {
      hasDuplicates: false,
      duplicates: [],
      highestConfidence: 0,
    };
  }
}

/**
 * Legacy fallback: Search for duplicates using SearchService
 * Used only when DeduplicationService is unavailable
 * @deprecated Use DeduplicationService instead for better accuracy
 */
async function checkForDuplicatesLegacy(
  searchService: any,
  contactData: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    emails?: any[];
    phones?: any[];
  }
): Promise<{ hasDuplicates: boolean; duplicates: any[]; highestConfidence: number }> {
  const duplicates: any[] = [];
  let highestConfidence = 0;

  // Extract first email/phone from arrays
  const email = contactData.email || contactData.emails?.[0]?.address || contactData.emails?.[0];
  const phone = contactData.phone || contactData.phones?.[0]?.number || contactData.phones?.[0];

  // Search by email if provided
  if (email) {
    const emailResult = await searchService.findByEmail(email);
    if (emailResult.success && emailResult.data) {
      for (const dup of emailResult.data) {
        const confidence = 0.95; // High confidence for email match
        duplicates.push({
          ...dup,
          confidence,
          matchReason: 'email',
        });
        highestConfidence = Math.max(highestConfidence, confidence);
      }
    }
  }

  // Search by phone if provided and no high-confidence duplicates yet
  if (phone && highestConfidence < 0.9) {
    const phoneResult = await searchService.findByPhone(phone);
    if (phoneResult.success && phoneResult.data) {
      for (const dup of phoneResult.data) {
        if (!duplicates.find(d => d.id === dup.id)) {
          const confidence = 0.9; // High confidence for phone match
          duplicates.push({
            ...dup,
            confidence,
            matchReason: 'phone',
          });
          highestConfidence = Math.max(highestConfidence, confidence);
        }
      }
    }
  }

  // Search by name if no high-confidence duplicates yet
  if ((contactData.firstName || contactData.lastName) && highestConfidence < 0.8) {
    const nameQuery = `${contactData.firstName || ''} ${contactData.lastName || ''}`.trim();
    if (nameQuery) {
      const nameResult = await searchService.searchByName(nameQuery);
      if (nameResult.success && nameResult.data) {
        for (const dup of nameResult.data) {
          if (!duplicates.find(d => d.id === dup.id)) {
            const confidence = (dup.score || 0.5) * 0.8;
            duplicates.push({
              ...dup,
              confidence,
              matchReason: 'name',
            });
            highestConfidence = Math.max(highestConfidence, confidence);
          }
        }
      }
    }
  }

  return {
    hasDuplicates: duplicates.length > 0,
    duplicates,
    highestConfidence,
  };
}

/**
 * Helper: Determine recommended action based on confidence
 */
function determineRecommendedAction(
  highestConfidence: number,
  backgroundMode: boolean
): {
  recommendedAction: string;
  shouldShowMergeScreen: boolean;
} {
  if (highestConfidence >= 0.9) {
    // Very high confidence - recommend merge
    return {
      recommendedAction: 'merge',
      shouldShowMergeScreen: !backgroundMode,
    };
  } else if (highestConfidence >= 0.7) {
    // Medium confidence - show warning but allow create
    return {
      recommendedAction: 'review',
      shouldShowMergeScreen: !backgroundMode,
    };
  } else {
    // Low confidence - just warn but don't block
    return {
      recommendedAction: 'create',
      shouldShowMergeScreen: false,
    };
  }
}

/**
 * Register all contact query operation handlers
 */
// eslint-disable-next-line max-lines-per-function
export function registerContactQueryHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  // ===== GET CONTACT RELATIONSHIPS =====
  factory.register({
    channel: 'contact:getRelationships',
    schema: schemas.workflow.getRelationships,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: any) => {
      logger.debug('Getting relationships for contact', {
        contactId: params.contactId,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      // Get all relations for this contact using queryRelations
      const relations = await services.kgRelationshipService.queryRelations({
        from_entity_id: params.contactId,
      });

      if (!relations.success || !relations.data) {
        return { success: true, data: [] };
      }

      // Fetch the related entities using batch fetch (eliminates N+1)
      const entityIds = relations.data.map((rel) => rel.to_entity_id);

      if (entityIds.length === 0) {
        return { success: true, data: [] };
      }

      // Use batch fetch - single query instead of N queries
      const entitiesResult = await services.kgEntityService.getEntitiesByIds(entityIds);

      if (!entitiesResult.success || !entitiesResult.data) {
        return { success: true, data: [] };
      }

      // Create a map for O(1) lookup
      const entityMap = new Map(
        entitiesResult.data.map((entity) => [entity.id, entity])
      );

      // Build relationships array
      const relationships = relations.data
        .map((relation) => {
          const entity = entityMap.get(relation.to_entity_id);
          return entity ? { relation, entity } : null;
        })
        .filter((rel) => rel !== null);

      return { success: true, data: relationships };
    },
  });

  // ===== VALIDATE CONTACT DATA =====
  factory.register({
    channel: 'contact:streamlined:validate',
    schema: schemas.workflow.validateContact,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: any) => {
      logger.debug('Validate contact data', params);

      // Basic validation logic
      const errors: string[] = [];
      const data = params.contactData || params;

      // Require at least one identifier
      if (!data.first_name && !data.last_name && !data.email && !data.phone) {
        errors.push('Contact must have at least a name, email, or phone');
      }

      // Validate email format if provided
      if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
        errors.push('Invalid email format');
      }

      // Validate phone format if provided
      if (data.phone && !/^[\d\s\-+()]+$/.test(data.phone)) {
        errors.push('Invalid phone format');
      }

      const isValid = errors.length === 0;

      return {
        success: true,
        data: {
          valid: isValid,
          errors,
          warnings: [],
        },
      };
    },
  });

  // ===== CHECK DUPLICATES (Simple) =====
  factory.register({
    channel: 'contact:streamlined:checkDuplicates',
    schema: schemas.workflow.checkDuplicates,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: any) => {
      logger.debug('Check contact duplicates (DeduplicationService)', params);

      const data = params.contactData || params;

      // Try DeduplicationService first (preferred)
      if (services.deduplicationService) {
        const contactData = {
          firstName: data.first_name || data.firstName,
          lastName: data.last_name || data.lastName,
          email: data.email,
          phone: data.phone,
          company: data.company,
        };

        const result = await checkForDuplicatesWithDeduplicationService(
          services.deduplicationService,
          contactData
        );

        return {
          success: true,
          data: {
            has_duplicates: result.hasDuplicates,
            duplicates: result.duplicates.slice(0, 5), // Return max 5 duplicates
            count: result.duplicates.length,
          },
        };
      }

      // Fallback to legacy SearchService if DeduplicationService unavailable
      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Deduplication and search services not available',
        };
      }

      logger.warn('DeduplicationService unavailable, using legacy fallback');

      const contactData = {
        firstName: data.first_name || data.firstName,
        lastName: data.last_name || data.lastName,
        email: data.email,
        phone: data.phone,
      };

      const result = await checkForDuplicatesLegacy(
        services.kgSearchService,
        contactData
      );

      return {
        success: true,
        data: {
          has_duplicates: result.hasDuplicates,
          duplicates: result.duplicates.slice(0, 5), // Return max 5 duplicates
          count: result.duplicates.length,
        },
      };
    },
  });

  // ===== CHECK DUPLICATES WITH DECISION =====
  factory.register({
    channel: 'contact:checkDuplicatesWithDecision',
    schema: schemas.workflow.checkDuplicatesWithDecision,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: any) => {
      logger.debug('Check duplicates with decision (DeduplicationService)', {
        hasFormData: !!params.formData,
        skipDuplicateCheck: params.skipDuplicateCheck,
        backgroundMode: params.backgroundMode,
      });

      // If skip duplicate check is enabled, return immediately
      if (params.skipDuplicateCheck) {
        return {
          success: true,
          data: {
            hasDuplicates: false,
            recommendedAction: 'create',
            shouldShowMergeScreen: false,
            duplicatesForMerge: [],
          },
        };
      }

      const formData = params.formData;
      let result: { hasDuplicates: boolean; duplicates: any[]; highestConfidence: number };

      // Try DeduplicationService first (preferred for Gmail suggestions)
      if (services.deduplicationService) {
        logger.debug('Using DeduplicationService for Gmail contact suggestion');

        const contactData = {
          firstName: formData.firstName,
          lastName: formData.lastName,
          email: formData.email,
          phone: formData.phone,
          company: formData.company,
          emails: formData.emails,
          phones: formData.phones,
        };

        result = await checkForDuplicatesWithDeduplicationService(
          services.deduplicationService,
          contactData
        );
      } else {
        // Fallback to legacy SearchService
        if (!services.kgSearchService) {
          return {
            success: false,
            error: 'Deduplication and search services not available',
          };
        }

        logger.warn('DeduplicationService unavailable, using legacy fallback for Gmail suggestion');

        const contactData = {
          firstName: formData.firstName,
          lastName: formData.lastName,
          email: formData.email,
          phone: formData.phone,
          emails: formData.emails,
          phones: formData.phones,
        };

        result = await checkForDuplicatesLegacy(
          services.kgSearchService,
          contactData
        );
      }

      // Sort duplicates by confidence (highest first)
      result.duplicates.sort((a, b) => b.confidence - a.confidence);

      // Determine recommended action based on confidence
      const decision = determineRecommendedAction(
        result.highestConfidence,
        params.backgroundMode
      );

      return {
        success: true,
        data: {
          hasDuplicates: result.hasDuplicates,
          recommendedAction: decision.recommendedAction,
          shouldShowMergeScreen: decision.shouldShowMergeScreen,
          duplicatesForMerge: result.duplicates.slice(0, 5), // Return top 5
          highestConfidence: result.highestConfidence * 100, // Convert to percentage
          totalFound: result.duplicates.length,
        },
      } as any;
    },
  });

  logger.info('✅ Contact query handlers registered');
}
