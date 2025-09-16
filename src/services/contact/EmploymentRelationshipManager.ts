import { ServiceResult } from '../../types/services';
import { logger } from '../../utils/logger';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import KnowledgeGraphService from '../KnowledgeGraphService';

export interface EmploymentRelationshipResult {
  relationshipId: string;
  previousRelationshipsUpdated: number;
}

/**
 * Manages employment relationships for contacts, including:
 * - Creating new employment relationships
 * - Converting current employment to previous when updating
 * - Maintaining employment history
 */
export class EmploymentRelationshipManager {
  constructor(private knowledgeGraphService: KnowledgeGraphService) {}

  /**
   * Manages employment relationships by converting existing ones to "previous" 
   * and creating a new current employment relationship
   */
  async manageEmploymentRelationships(
    contactId: string,
    newCompanyId: string,
    jobTitle: string
  ): Promise<ServiceResult<EmploymentRelationshipResult>> {
    try {
      let previousRelationshipsUpdated = 0;

      // Step 1: Find existing current employment relationships
      const existingRelationsResult = await this.knowledgeGraphService.getRelations({
        from_entity_id: contactId,
        relation_type: 'EMPLOYMENT'
      });

      if (existingRelationsResult.success && existingRelationsResult.data?.length) {
        // Step 2: Update existing employment relationships to "previous"
        for (const relation of existingRelationsResult.data) {
          const updateResult = await this.knowledgeGraphService.updateRelation(relation.id, {
            relation_type: 'PREVIOUS_EMPLOYMENT',
            metadata: {
              ...relation.metadata,
              endDate: new Date().toISOString(),
              status: 'previous'
            }
          });

          if (updateResult.success) {
            previousRelationshipsUpdated++;
            logger.info('EmploymentRelationshipManager: Updated employment to previous', {
              contactId,
              relationshipId: relation.id,
              previousCompanyId: relation.to_entity_id
            });
          }
        }
      }

      // Step 3: Create new current employment relationship
      const result = await this.knowledgeGraphService.createRelation({
        from_entity_id: contactId,
        to_entity_id: newCompanyId,
        relation_type: 'EMPLOYMENT',
        is_bidirectional: false,
        confidence_score: 95,
        metadata: { 
          title: jobTitle,
          startDate: new Date().toISOString(),
          status: 'current'
        }
      });

      if (result.success && result.data?.id) {
        logger.info('EmploymentRelationshipManager: Created new employment relationship', {
          contactId,
          newCompanyId,
          relationshipId: result.data.id,
          previousRelationshipsUpdated
        });

        return ServiceResultBuilder.success({ 
          relationshipId: result.data.id,
          previousRelationshipsUpdated
        });
      }

      return ServiceResultBuilder.error('Failed to create new employment relationship');

    } catch (error: any) {
      logger.error('EmploymentRelationshipManager: Employment relationship management failed', { error });
      return ServiceResultBuilder.error(`Employment relationship management failed: ${error.message}`);
    }
  }

  /**
   * Creates a simple employment relationship (for new contacts with no history)
   */
  async createEmploymentRelationship(
    contactId: string,
    companyId: string,
    jobTitle: string
  ): Promise<ServiceResult<{ relationshipId: string }>> {
    const result = await this.manageEmploymentRelationships(contactId, companyId, jobTitle);

    if (result.success) {
      return ServiceResultBuilder.success({ relationshipId: result.data?.relationshipId || '' });
    }

    return ServiceResultBuilder.error(result.error || 'Failed to create employment relationship');
  }

  /**
   * Fixes primary employment violations where a contact has multiple primary employments
   */
  async fixPrimaryEmploymentViolations(contactId: string): Promise<ServiceResult<{
    violationsFound: number;
    violationsFixed: number;
    primaryEmploymentId?: string;
  }>> {
    try {
      // Step 1: Find all current employment relationships for the contact
      const relationsResult = await this.knowledgeGraphService.getRelations({
        from_entity_id: contactId,
        relation_type: 'EMPLOYMENT'
      });

      if (!relationsResult.success || !relationsResult.data?.length) {
        return ServiceResultBuilder.success({
          violationsFound: 0,
          violationsFixed: 0
        });
      }

      // Step 2: Identify primary employment relations
      const primaryEmployments = relationsResult.data.filter(
        relation => relation.metadata?.status === 'current' && relation.metadata?.isPrimary
      );

      if (primaryEmployments.length <= 1) {
        return ServiceResultBuilder.success({
          violationsFound: 0,
          violationsFixed: 0,
          primaryEmploymentId: primaryEmployments[0]?.id
        });
      }

      // Step 3: Fix violations by keeping the most recent as primary
      const sortedByDate = primaryEmployments.sort((a, b) =>
        new Date(b.metadata?.startDate || b.created_at).getTime() -
        new Date(a.metadata?.startDate || a.created_at).getTime()
      );

      const mostRecentPrimary = sortedByDate[0];
      const violationsToFix = sortedByDate.slice(1);

      let violationsFixed = 0;

      // Update all except the most recent to non-primary
      for (const relation of violationsToFix) {
        const updateResult = await this.knowledgeGraphService.updateRelation(relation.id, {
          metadata: {
            ...relation.metadata,
            isPrimary: false
          }
        });

        if (updateResult.success) {
          violationsFixed++;
          logger.info('EmploymentRelationshipManager: Fixed primary employment violation', {
            contactId,
            relationshipId: relation.id,
            companyId: relation.to_entity_id
          });
        }
      }

      return ServiceResultBuilder.success({
        violationsFound: primaryEmployments.length - 1,
        violationsFixed,
        primaryEmploymentId: mostRecentPrimary.id
      });

    } catch (error: any) {
      logger.error('EmploymentRelationshipManager: Failed to fix primary employment violations', {
        contactId,
        error
      });
      return ServiceResultBuilder.error(`Failed to fix primary employment violations: ${error.message}`);
    }
  }

  /**
   * Updates employment history for a contact, ensuring proper chronological order
   */
  async updateEmploymentHistory(contactId: string): Promise<ServiceResult<{
    totalEmployments: number;
    currentEmployments: number;
    previousEmployments: number;
    historyUpdated: boolean;
  }>> {
    try {
      // Step 1: Get all employment relationships for the contact
      const relationsResult = await this.knowledgeGraphService.getRelations({
        from_entity_id: contactId
      });

      if (!relationsResult.success || !relationsResult.data?.length) {
        return ServiceResultBuilder.success({
          totalEmployments: 0,
          currentEmployments: 0,
          previousEmployments: 0,
          historyUpdated: false
        });
      }

      // Filter employment relationships
      const employmentRelations = relationsResult.data.filter(
        relation => relation.relation_type === 'EMPLOYMENT' || relation.relation_type === 'PREVIOUS_EMPLOYMENT'
      );

      if (employmentRelations.length === 0) {
        return ServiceResultBuilder.success({
          totalEmployments: 0,
          currentEmployments: 0,
          previousEmployments: 0,
          historyUpdated: false
        });
      }

      // Step 2: Sort by start date to establish chronological order
      const sortedEmployments = employmentRelations.sort((a, b) => {
        const aDate = new Date(a.metadata?.startDate || a.created_at).getTime();
        const bDate = new Date(b.metadata?.startDate || b.created_at).getTime();
        return aDate - bDate; // Ascending order (oldest first)
      });

      let historyUpdated = false;
      let currentEmployments = 0;
      let previousEmployments = 0;

      // Step 3: Update employment history with proper chronological metadata
      for (let i = 0; i < sortedEmployments.length; i++) {
        const employment = sortedEmployments[i];
        const isLatest = i === sortedEmployments.length - 1;
        const shouldBeCurrent = isLatest && !employment.metadata?.endDate;

        const newMetadata = {
          ...employment.metadata,
          chronologicalOrder: i + 1,
          isCurrent: shouldBeCurrent,
          status: shouldBeCurrent ? 'current' : 'previous'
        };

        // Update if metadata has changed
        if (JSON.stringify(newMetadata) !== JSON.stringify(employment.metadata)) {
          const updateResult = await this.knowledgeGraphService.updateRelation(employment.id, {
            relation_type: shouldBeCurrent ? 'EMPLOYMENT' : 'PREVIOUS_EMPLOYMENT',
            metadata: newMetadata
          });

          if (updateResult.success) {
            historyUpdated = true;
            logger.info('EmploymentRelationshipManager: Updated employment history entry', {
              contactId,
              relationshipId: employment.id,
              chronologicalOrder: i + 1,
              status: newMetadata.status
            });
          }
        }

        if (shouldBeCurrent) {
          currentEmployments++;
        } else {
          previousEmployments++;
        }
      }

      return ServiceResultBuilder.success({
        totalEmployments: employmentRelations.length,
        currentEmployments,
        previousEmployments,
        historyUpdated
      });

    } catch (error: any) {
      logger.error('EmploymentRelationshipManager: Failed to update employment history', {
        contactId,
        error
      });
      return ServiceResultBuilder.error(`Failed to update employment history: ${error.message}`);
    }
  }
}