// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Query IPC Handlers
 * Handles contact queries (relationships, validation, duplicate checking)
 */
import { IPCHandlerFactory } from '../../ipcHandlerFactory';
import type { ContactWorkflowHandlerServices } from '../contact-workflow-services.types';
import { schemas } from '../../../validation/schemas';
import { logger } from '../../../../utils/logger';

/**
 * Helper: Search for duplicates by email
 * Optimized to run searches in parallel instead of sequentially
 */
async function findDuplicatesByEmail(
  searchService: any,
  emails: any[]
): Promise<any[]> {
  const duplicates: any[] = [];

  if (!emails || emails.length === 0) return duplicates;

  // Extract email addresses
  const emailAddresses = emails
    .map((email) => (typeof email === 'string' ? email : email.address))
    .filter((addr) => !!addr);

  if (emailAddresses.length === 0) return duplicates;

  // Run all searches in parallel (much faster than sequential)
  const searchPromises = emailAddresses.map((emailAddress) =>
    searchService.findByEmail(emailAddress)
  );

  const results = await Promise.all(searchPromises);

  // Collect all duplicates from results
  for (const emailResult of results) {
    if (emailResult.success && emailResult.data) {
      for (const dup of emailResult.data) {
        const confidence = 0.95; // High confidence for email match
        duplicates.push({
          ...dup,
          confidence,
          matchReason: 'email',
        });
      }
    }
  }

  return duplicates;
}

/**
 * Helper: Search for duplicates by phone
 * Optimized to run searches in parallel instead of sequentially
 */
async function findDuplicatesByPhone(
  searchService: any,
  phones: any[],
  currentHighestConfidence: number
): Promise<any[]> {
  const duplicates: any[] = [];

  if (!phones || phones.length === 0 || currentHighestConfidence >= 0.9) {
    return duplicates;
  }

  // Extract phone numbers
  const phoneNumbers = phones
    .map((phone) => (typeof phone === 'string' ? phone : phone.number))
    .filter((num) => !!num);

  if (phoneNumbers.length === 0) return duplicates;

  // Run all searches in parallel (much faster than sequential)
  const searchPromises = phoneNumbers.map((phoneNumber) =>
    searchService.findByPhone(phoneNumber)
  );

  const results = await Promise.all(searchPromises);

  // Collect all duplicates from results
  for (const phoneResult of results) {
    if (phoneResult.success && phoneResult.data) {
      for (const dup of phoneResult.data) {
        const confidence = 0.9; // High confidence for phone match
        duplicates.push({
          ...dup,
          confidence,
          matchReason: 'phone',
        });
      }
    }
  }

  return duplicates;
}

/**
 * Helper: Search for duplicates by name
 */

async function findDuplicatesByName(
  searchService: any,
  firstName: string,
  lastName: string,
  currentHighestConfidence: number
): Promise<any[]> {
  const duplicates: any[] = [];

  if ((!firstName && !lastName) || currentHighestConfidence >= 0.8) {
    return duplicates;
  }

  const nameQuery = `${firstName || ''} ${lastName || ''}`.trim();
  if (nameQuery) {
    const nameResult = await searchService.searchByName(nameQuery);
    if (nameResult.success && nameResult.data) {
      for (const dup of nameResult.data) {
        // Use a lower confidence for name-only matches
        const confidence = (dup.score || 0.5) * 0.8;
        duplicates.push({
          ...dup,
          confidence,
          matchReason: 'name',
        });
      }
    }
  }

  return duplicates;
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

export function registerContactQueryHandlers(
  factory: IPCHandlerFactory,
  services: ContactWorkflowHandlerServices
): void {
  // ===== GET CONTACT RELATIONSHIPS =====
  factory.register({
    channel: 'contact:getRelationships',
    schema: schemas.workflow.getRelationships,
    rateLimit: { maxRequests: 100, windowMs: 60000 }, // 100 per minute
    handler: async (params: any) => {
      logger.debug('Getting relationships for contact', {
        contact_id: params.contact_id,
      });

      if (!services.kgRelationshipService || !services.kgEntityService) {
        return {
          success: false,
          error: 'Required services not available',
        };
      }

      // Get all relations for this contact using queryRelations
      const relations = await services.kgRelationshipService.queryRelations({
        from_entity_id: params.contact_id,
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
      const entitiesResult =
        await services.kgEntityService.getEntitiesByIds(entityIds);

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
      const data = params.contact_data || params;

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
      logger.debug('Check contact duplicates', params);

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'SERVICE_UNAVAILABLE' as const,
        };
      }

      const data = params.contact_data || params;
      const allDuplicates: any[] = [];
      let highestConfidence = 0;

      // Search by email using shared helper
      const emailDupes = await findDuplicatesByEmail(
        services.kgSearchService,
        data.email ? [data.email] : []
      );
      allDuplicates.push(...emailDupes);
      highestConfidence = Math.max(
        highestConfidence,
        ...emailDupes.map((d) => d.confidence)
      );

      // Search by phone using shared helper (deduplicating by id)
      const phoneDupes = await findDuplicatesByPhone(
        services.kgSearchService,
        data.phone ? [data.phone] : [],
        highestConfidence
      );
      for (const dup of phoneDupes) {
        if (!allDuplicates.find((d) => d.id === dup.id)) {
          allDuplicates.push(dup);
          highestConfidence = Math.max(highestConfidence, dup.confidence);
        }
      }

      // Search by name using shared helper (deduplicating by id)
      const nameDupes = await findDuplicatesByName(
        services.kgSearchService,
        data.first_name || '',
        data.last_name || '',
        highestConfidence
      );
      for (const dup of nameDupes) {
        if (!allDuplicates.find((d) => d.id === dup.id)) {
          allDuplicates.push(dup);
        }
      }

      // Sort by confidence descending
      allDuplicates.sort((a, b) => b.confidence - a.confidence);

      return {
        success: true,
        data: {
          has_duplicates: allDuplicates.length > 0,
          duplicates: allDuplicates.slice(0, 5),
          count: allDuplicates.length,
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
      logger.debug('Check duplicates with decision', {
        hasFormData: !!params.form_data,
        skipDuplicateCheck: params.skip_duplicate_check,
        backgroundMode: params.background_mode,
      });

      if (!services.kgSearchService) {
        return {
          success: false,
          error: 'Search service is not available',
        };
      }

      // If skip duplicate check is enabled, return immediately
      if (params.skip_duplicate_check) {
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

      const formData = params.form_data;
      const allDuplicates: any[] = [];
      let highestConfidence = 0;

      // Search by email using helper
      const emailDupes = await findDuplicatesByEmail(
        services.kgSearchService,
        formData.emails
      );
      allDuplicates.push(...emailDupes);
      highestConfidence = Math.max(
        highestConfidence,
        ...emailDupes.map((d) => d.confidence)
      );

      // Search by phone using helper
      const phoneDupes = await findDuplicatesByPhone(
        services.kgSearchService,
        formData.phones,
        highestConfidence
      );
      // Avoid adding same duplicate twice
      for (const dup of phoneDupes) {
        if (!allDuplicates.find((d) => d.id === dup.id)) {
          allDuplicates.push(dup);
          highestConfidence = Math.max(highestConfidence, dup.confidence);
        }
      }

      // Search by name using helper
      const nameDupes = await findDuplicatesByName(
        services.kgSearchService,
        formData.first_name,
        formData.last_name,
        highestConfidence
      );
      // Avoid adding same duplicate twice
      for (const dup of nameDupes) {
        if (!allDuplicates.find((d) => d.id === dup.id)) {
          allDuplicates.push(dup);
          highestConfidence = Math.max(highestConfidence, dup.confidence);
        }
      }

      // Sort by confidence (highest first)
      allDuplicates.sort((a, b) => b.confidence - a.confidence);

      // Determine recommended action using helper
      const decision = determineRecommendedAction(
        highestConfidence,
        params.background_mode
      );

      return {
        success: true,
        data: {
          hasDuplicates: allDuplicates.length > 0,
          recommendedAction: decision.recommendedAction,
          shouldShowMergeScreen: decision.shouldShowMergeScreen,
          duplicatesForMerge: allDuplicates.slice(0, 5), // Return top 5
          highestConfidence: highestConfidence * 100, // Convert to percentage
          totalFound: allDuplicates.length,
        },
      } as any;
    },
  });

  logger.info('✅ Contact query handlers registered');
}
