/**
 * Enhanced Contact Operations with Knowledge Graph Integration
 * 
 * This example shows how to integrate KnowledgeGraphService with 
 * existing ContactService to add semantic memory capabilities.
 */

import type { Contact } from '../types/database';
import type { ServiceResult } from '../types/services';
import ContactService from '../services/ContactService';
import KnowledgeGraphService from '../services/KnowledgeGraphService';

/**
 * Enhanced contact operations that leverage both traditional CRM
 * and knowledge graph capabilities
 */
export class EnhancedContactOperations {
  constructor(
    private contactService: ContactService,
    private knowledgeGraphService: KnowledgeGraphService
  ) {}

  /**
   * Create a contact with enhanced knowledge graph integration
   */
  async createContactWithKnowledge(contactData: Partial<Contact>): Promise<ServiceResult<{
    contact: Contact;
    entity: any;
    observations: any[];
  }>> {
    try {
      // 1. Create traditional contact
      const contactResult = await this.contactService.create(contactData);
      if (!contactResult || !contactResult.success || !contactResult.data) {
        return { success: false, error: 'Failed to create contact' };
      }

      // 2. Create corresponding knowledge graph entity
      const entityResult = await this.knowledgeGraphService.createPersonFromContact(contactResult.data);
      if (!entityResult || !entityResult.success || !entityResult.data) {
        return { 
          success: false, 
          error: 'Contact created but failed to create knowledge graph entity'
        };
      }

      return {
        success: true,
        data: {
          contact: contactResult.data,
          entity: entityResult.data.entity,
          observations: entityResult.data.observations
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get enriched contact information with knowledge graph insights
   */
  async getEnrichedContact(contactId: string): Promise<ServiceResult<{
    contact: Contact;
    entity?: any;
    observationSummary?: any;
    relationshipNetwork?: any;
    contextualInsights: string[];
  }>> {
    try {
      // 1. Get basic contact info
      const contactResult = await this.contactService.getById(contactId);
      if (!contactResult || !contactResult.success || !contactResult.data) {
        return { success: false, error: 'Contact not found' };
      }

      const contact = contactResult.data;
      let entity, observationSummary, relationshipNetwork;
      const contextualInsights: string[] = [];

      // 2. Try to get knowledge graph entity
      const entityResult = await this.knowledgeGraphService.getEntityByContactId(contactId);
      if (entityResult.success && entityResult.data) {
        entity = entityResult.data;

        // 3. Get observation summary
        const summaryResult = await this.knowledgeGraphService.getObservationSummary(entity.id);
        if (summaryResult.success) {
          observationSummary = summaryResult.data;
          
          // Generate contextual insights
          if (observationSummary.preferences.length > 0) {
            contextualInsights.push(`Has ${observationSummary.preferences.length} known preferences`);
          }
          if (observationSummary.communication_style.length > 0) {
            contextualInsights.push(`Communication style preferences documented`);
          }
        }

        // 4. Get relationship network
        const networkResult = await this.knowledgeGraphService.getEntityNetwork(entity.id, 2);
        if (networkResult.success) {
          relationshipNetwork = networkResult.data;
          
          if (relationshipNetwork.total_nodes > 1) {
            contextualInsights.push(`Connected to ${relationshipNetwork.total_nodes - 1} other entities`);
          }
        }
      }

      return {
        success: true,
        data: {
          contact,
          entity,
          observationSummary,
          relationshipNetwork,
          contextualInsights
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Add contextual observation to a contact
   */
  async addContactInsight(
    contactId: string, 
    insight: string, 
    category: string,
    observationType: 'preference' | 'behavior' | 'goal' | 'skill' | 'fact' = 'fact'
  ): Promise<ServiceResult<any>> {
    try {
      // Get the entity for this contact
      const entityResult = await this.knowledgeGraphService.getEntityByContactId(contactId);
      if (!entityResult.success || !entityResult.data) {
        return { success: false, error: 'No knowledge graph entity found for this contact' };
      }

      // Add the observation
      return await this.knowledgeGraphService.addObservation({
        entity_id: entityResult.data.id,
        content: insight,
        observation_type: observationType,
        category: category,
        confidence_score: 0.8,
        source: 'manual'
      });

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error adding insight'
      };
    }
  }

  /**
   * Find mutual connections between two contacts
   */
  async findMutualConnections(contactId1: string, contactId2: string): Promise<ServiceResult<{
    paths: any[];
    mutualContacts: any[];
    connectionStrength: number;
  }>> {
    try {
      // Get entities for both contacts
      const entity1Result = await this.knowledgeGraphService.getEntityByContactId(contactId1);
      const entity2Result = await this.knowledgeGraphService.getEntityByContactId(contactId2);

      if (!entity1Result.success || !entity2Result.success) {
        return { success: false, error: 'Could not find entities for one or both contacts' };
      }

      // Find relationship paths
      const pathsResult = await this.knowledgeGraphService.findRelationshipPath(
        entity1Result.data!.id,
        entity2Result.data!.id,
        3
      );

      if (!pathsResult.success) {
        return { success: false, error: 'Failed to find relationship paths' };
      }

      // Analyze mutual connections
      const paths = pathsResult.data || [];
      const mutualContacts: any[] = [];
      let totalStrength = 0;

      for (const path of paths) {
        for (const entity of path.entities) {
          if (entity.type === 'person' && 
              entity.id !== entity1Result.data!.id && 
              entity.id !== entity2Result.data!.id) {
            mutualContacts.push(entity);
          }
        }
        totalStrength += path.total_strength;
      }

      const connectionStrength = paths.length > 0 ? totalStrength / paths.length : 0;

      return {
        success: true,
        data: {
          paths,
          mutualContacts: [...new Set(mutualContacts)], // Remove duplicates
          connectionStrength
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error finding mutual connections'
      };
    }
  }

  /**
   * Get contextual preparation for a meeting
   */
  async getMeetingPreparation(contactIds: string[]): Promise<ServiceResult<{
    participants: Array<{
      contact: Contact;
      recentObservations: any[];
      relationshipContext: string[];
      suggestedTopics: string[];
    }>;
    groupDynamics: string[];
    warningsAndTips: string[];
  }>> {
    try {
      const participants: Array<{
        contact: Contact;
        recentObservations: any[];
        relationshipContext: string[];
        suggestedTopics: string[];
      }> = [];
      const groupDynamics: string[] = [];
      const warningsAndTips: string[] = [];

      // Analyze each participant
      for (const contactId of contactIds) {
        const enrichedResult = await this.getEnrichedContact(contactId);
        if (enrichedResult.success && enrichedResult.data) {
          const { contact, observationSummary, relationshipNetwork } = enrichedResult.data;
          
          const recentObservations = observationSummary?.recent_observations?.slice(0, 5) || [];
          const relationshipContext: string[] = [];
          const suggestedTopics: string[] = [];

          // Build relationship context
          if (relationshipNetwork && relationshipNetwork.total_nodes > 1) {
            relationshipContext.push(`Connected to ${relationshipNetwork.total_nodes - 1} entities in your network`);
          }

          // Suggest topics based on observations
          if (observationSummary) {
            if (observationSummary.interests.length > 0) {
              suggestedTopics.push(`Interests: ${observationSummary.interests.map((obs: any) => obs.content).join(', ')}`);
            }
            if (observationSummary.goals.length > 0) {
              suggestedTopics.push(`Goals: ${observationSummary.goals.map((obs: any) => obs.content).join(', ')}`);
            }
          }

          participants.push({
            contact,
            recentObservations,
            relationshipContext,
            suggestedTopics
          });
        }
      }

      // Analyze group dynamics
      if (contactIds.length > 1) {
        for (let i = 0; i < contactIds.length; i++) {
          for (let j = i + 1; j < contactIds.length; j++) {
            const mutualResult = await this.findMutualConnections(contactIds[i], contactIds[j]);
            if (mutualResult.success && mutualResult.data) {
              const { connectionStrength, mutualContacts } = mutualResult.data;
              
              if (connectionStrength > 0.7) {
                groupDynamics.push(`Strong connection between participants ${i + 1} and ${j + 1}`);
              }
              
              if (mutualContacts.length > 0) {
                groupDynamics.push(`${mutualContacts.length} mutual connections between participants`);
              }
            }
          }
        }
      }

      // Generate warnings and tips
      const hasPreferences = participants.some(p => 
        p.recentObservations.some((obs: any) => obs.observation_type === 'preference')
      );
      
      if (hasPreferences) {
        warningsAndTips.push('Some participants have documented meeting preferences - check individual contexts');
      }

      if (participants.length > 3) {
        warningsAndTips.push('Large group meeting - consider agenda and time management');
      }

      return {
        success: true,
        data: {
          participants,
          groupDynamics,
          warningsAndTips
        }
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error preparing meeting context'
      };
    }
  }
}

/**
 * Usage example:
 * 
 * const enhancedOps = new EnhancedContactOperations(contactService, knowledgeGraphService);
 * 
 * // Create contact with automatic knowledge graph integration
 * const result = await enhancedOps.createContactWithKnowledge({
 *   first_name: 'Alice',
 *   last_name: 'Johnson',
 *   email: 'alice@example.com',
 *   job_title: 'Product Manager'
 * });
 * 
 * // Get enriched contact with AI insights
 * const enriched = await enhancedOps.getEnrichedContact(contactId);
 * 
 * // Add contextual insight
 * await enhancedOps.addContactInsight(
 *   contactId, 
 *   'Prefers video calls over phone calls', 
 *   'meeting_preference',
 *   'preference'
 * );
 * 
 * // Prepare for meeting
 * const meetingPrep = await enhancedOps.getMeetingPreparation([contactId1, contactId2]);
 */
