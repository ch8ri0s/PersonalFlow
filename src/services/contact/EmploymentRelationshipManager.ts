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
}