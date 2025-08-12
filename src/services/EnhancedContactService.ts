/**
 * Enhanced ContactService with Knowledge Graph Integration
 *
 * This extends the existing ContactService to automatically create
 * knowledge graph entities when contacts are created or updated.
 */

import { logger } from '../utils/logger';
import type {
  ServiceResult,
  ContactFilter,
  ContactService as ContactServiceType,
} from '../types/services';
import type { Contact } from '../types/database';
import type { CreateObservationRequest } from '../types/knowledgeGraph';
import ContactService from './ContactService';
import KnowledgeGraphService from './KnowledgeGraphService';

/**
 * Enhanced contact operations with automatic knowledge graph integration
 * Implements the full ContactService interface for drop-in replacement
 */
export class EnhancedContactService implements ContactServiceType {
  private coreContactService: ContactService;
  private knowledgeGraphService: KnowledgeGraphService | null;
  private autoCreateEntities: boolean = true;

  constructor(
    contactService: ContactService,
    knowledgeGraphService?: KnowledgeGraphService | null,
    options: { autoCreateEntities?: boolean } = {}
  ) {
    this.coreContactService = contactService;
    this.knowledgeGraphService = knowledgeGraphService ?? null;
    this.autoCreateEntities = options.autoCreateEntities ?? true;
  }

  /**
   * Initialize service
   */
  async initialize(): Promise<void> {
    await this.coreContactService.initialize();
    logger.info(
      'EnhancedContactService initialized with knowledge graph integration'
    );
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    await this.coreContactService.shutdown();
    logger.info('EnhancedContactService shutdown');
  }

  /**
   * Create contact with automatic knowledge graph entity creation
   * Implements ContactService.create interface
   */
  async create(
    contactData: Partial<Contact> = {}
  ): Promise<ServiceResult<Contact>> {
    try {
      // 1. Create the base contact first
      const contactResult = await this.coreContactService.create(contactData);

      if (!contactResult.success || !contactResult.data) {
        return contactResult;
      }

      const contact = contactResult.data;

      // 2. Optionally create knowledge graph entity
      if (this.autoCreateEntities && this.knowledgeGraphService) {
        try {
          const entityResult =
            await this.knowledgeGraphService.createPersonFromContact(contact);

          if (entityResult.success && entityResult.data) {
            logger.info(
              `Created knowledge graph entity for contact: ${contact.first_name} ${contact.last_name}`
            );
          } else {
            logger.warn(
              `Failed to create knowledge graph entity for contact ${contact.id}: ${entityResult.error}`
            );
          }
        } catch (error) {
          logger.warn('Knowledge graph entity creation failed, continuing:', {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      return contactResult;
    } catch (error) {
      logger.error('Enhanced contact creation failed:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Update contact with knowledge graph synchronization
   * Implements ContactService.update interface
   */
  async update(
    contactId: string,
    updates: Partial<Contact>
  ): Promise<ServiceResult<Contact>> {
    try {
      // 1. Update the base contact
      const contactResult = await this.coreContactService.update(
        contactId,
        updates
      );

      if (!contactResult.success || !contactResult.data) {
        return contactResult;
      }

      // 2. Try to update corresponding knowledge graph entity
      if (this.autoCreateEntities && this.knowledgeGraphService) {
        try {
          const entityResult =
            await this.knowledgeGraphService.getEntityByContactId(contactId);

          if (entityResult.success && entityResult.data) {
            // Update entity name if names changed
            if (updates.first_name || updates.last_name) {
              const fullName =
                `${contactResult.data.first_name} ${contactResult.data.last_name || ''}`.trim();

              await this.knowledgeGraphService.updateEntity(
                entityResult.data.id,
                { name: fullName } as any
              );
            }

            // Add new observations for changed fields
            const newObservations: CreateObservationRequest[] = [];

            if (updates.email && updates.email !== contactResult.data.email) {
              newObservations.push({
                entity_id: entityResult.data.id,
                content: updates.email,
                observation_type: 'identity',
                category: 'email',
                source: 'manual',
              });
            }

            if (
              updates.job_title &&
              updates.job_title !== contactResult.data.job_title
            ) {
              newObservations.push({
                entity_id: entityResult.data.id,
                content: updates.job_title,
                observation_type: 'identity',
                category: 'job_title',
                source: 'manual',
              });
            }

            // Add the new observations
            for (const obs of newObservations) {
              await this.knowledgeGraphService.addObservation(obs);
            }
          } else if (contactResult.data) {
            // No entity exists, create one if auto-creation is enabled
            const entityCreationResult =
              await this.knowledgeGraphService.createPersonFromContact(
                contactResult.data
              );
            if (entityCreationResult.success) {
              logger.info(
                `Created knowledge graph entity for existing contact: ${contactId}`
              );
            }
          }
        } catch (error) {
          logger.warn('Knowledge graph entity update failed, continuing:', {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      return contactResult;
    } catch (error) {
      logger.error('Enhanced contact update failed:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Delete contact and associated knowledge graph entity
   * Implements ContactService.delete interface
   */
  async delete(contactId: string): Promise<ServiceResult<boolean>> {
    try {
      // Delete knowledge graph entity first if it exists
      if (this.autoCreateEntities && this.knowledgeGraphService) {
        try {
          const entityResult =
            await this.knowledgeGraphService.getEntityByContactId(contactId);
          if (entityResult.success && entityResult.data) {
            await this.knowledgeGraphService.deleteEntity(
              entityResult.data.id as string
            );
            logger.info(
              `Deleted knowledge graph entity for contact ${contactId}`
            );
          }
        } catch (error) {
          logger.warn(
            'Failed to delete knowledge graph entity, continuing with contact deletion:',
            { error: error instanceof Error ? error.message : String(error) }
          );
        }
      }

      return await this.coreContactService.delete(contactId);
    } catch (error) {
      logger.error('Enhanced contact deletion failed:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  // Delegate all other ContactService interface methods to the underlying service
  async getById(id: string): Promise<Contact | null> {
    return this.coreContactService.getById(id);
  }

  async getAll(filters?: ContactFilter): Promise<Contact[]> {
    return this.coreContactService.getAll(filters);
  }

  async getByUser(userId: string): Promise<Contact[]> {
    return this.coreContactService.getByUser(userId);
  }

  async getByOrg(orgId: string): Promise<Contact[]> {
    return this.coreContactService.getByOrg(orgId);
  }

  async search(query: string): Promise<Contact[]> {
    return this.coreContactService.search(query);
  }

  async addTag(
    contactId: string,
    tagName: string
  ): Promise<ServiceResult<boolean>> {
    return this.coreContactService.addTag(contactId, tagName);
  }

  async removeTag(
    contactId: string,
    tagName: string
  ): Promise<ServiceResult<boolean>> {
    return this.coreContactService.removeTag(contactId, tagName);
  }

  async getTags(contactId: string): Promise<string[]> {
    return this.coreContactService.getTags(contactId);
  }

  async updateTags(
    contactId: string,
    tags: string[]
  ): Promise<ServiceResult<boolean>> {
    return this.coreContactService.updateTags(contactId, tags);
  }

  async getContactTags(contactId: string): Promise<string[]> {
    return this.coreContactService.getContactTags(contactId);
  }

  async updateLastContacted(
    contactId: string,
    date?: string
  ): Promise<ServiceResult<boolean>> {
    return this.coreContactService.updateLastContacted(contactId, date);
  }

  // Compatibility methods
  async createContact(data: Partial<Contact> = {}): Promise<Contact | null> {
    const result = await this.create(data);
    return result.success ? result.data || null : null;
  }

  async getContactById(id: string): Promise<Contact | null> {
    return this.getById(id);
  }

  async getContacts(
    filters: ContactFilter = {}
  ): Promise<{ success: boolean; contacts: Contact[] }> {
    try {
      const contacts = await this.getAll(filters);
      return { success: true, contacts };
    } catch (error) {
      const err = error as Error;
      logger.error('Error in getContacts:', {
        message: err.message,
        stack: err.stack,
      });
      return { success: false, contacts: [] };
    }
  }

  async getContactsByUser(userId: string): Promise<Contact[]> {
    return this.getByUser(userId);
  }

  async getContactsByOrg(orgId: string): Promise<Contact[]> {
    return this.getByOrg(orgId);
  }

  async updateContact(
    id: string,
    data: Partial<Contact>
  ): Promise<Contact | null> {
    const result = await this.update(id, data);
    return result.success ? result.data || null : null;
  }

  async deleteContact(id: string): Promise<boolean> {
    const result = await this.delete(id);
    return result.success && result.data === true;
  }

  async searchContacts(query: string): Promise<Contact[]> {
    return this.search(query);
  }

  // Export methods
  async exportContacts(filePath: string, format: string): Promise<void> {
    return this.coreContactService.exportContacts(filePath, format);
  }

  async exportContactDetails(
    contactId: string,
    filePath: string,
    format: string
  ): Promise<void> {
    return this.coreContactService.exportContactDetails(
      contactId,
      filePath,
      format
    );
  }

  // Contact method operations
  async addContactMethod(
    contactId: string,
    method: any
  ): Promise<ServiceResult<string>> {
    return this.coreContactService.addContactMethod(contactId, method);
  }

  async getContactMethods(
    contactId: string,
    methodType?: string
  ): Promise<ServiceResult<any[]>> {
    return this.coreContactService.getContactMethods(contactId, methodType);
  }

  async updateContactMethod(
    methodId: string,
    updates: any
  ): Promise<ServiceResult<boolean>> {
    return this.coreContactService.updateContactMethod(methodId, updates);
  }

  async removeContactMethod(methodId: string): Promise<ServiceResult<boolean>> {
    return this.coreContactService.removeContactMethod(methodId);
  }

  // Enhanced methods for accessing knowledge graph features

  /**
   * Get contact with enriched knowledge graph data
   */
  async getContactWithKnowledgeGraph(contactId: string): Promise<
    ServiceResult<{
      contact: Contact;
      entity?: any;
      observationSummary?: any;
      relationshipInsights?: string[];
    }>
  > {
    try {
      // 1. Get basic contact
      const contact = await this.getById(contactId);

      if (!contact) {
        return {
          success: false,
          error: 'Contact not found',
        };
      }

      let entity, observationSummary;
      const relationshipInsights: string[] = [];

      // If no KG service, return base contact without enrichment
      if (!this.knowledgeGraphService) {
        return {
          success: true,
          data: { contact, entity, observationSummary, relationshipInsights },
        };
      }

      // 2. Get knowledge graph enhancements
      try {
        const entityResult =
          await this.knowledgeGraphService.getEntityByContactId(contactId);

        if (entityResult.success && entityResult.data) {
          entity = entityResult.data;

          // Get observation summary
          const summaryResult =
            await this.knowledgeGraphService.getObservationSummary(entity.id);
          if (summaryResult.success && summaryResult.data) {
            observationSummary = summaryResult.data;

            // Generate insights
            if (observationSummary.preferences.length > 0) {
              relationshipInsights.push(
                `Has ${observationSummary.preferences.length} documented preferences`
              );
            }

            if (observationSummary.skills.length > 0) {
              relationshipInsights.push(
                `${observationSummary.skills.length} skills identified`
              );
            }

            // Check for recent interactions
            const recentObservations =
              observationSummary.recent_observations || [];
            if (recentObservations.length > 0) {
              const lastObservation = recentObservations[0];
              const daysSince = Math.floor(
                (Date.now() - new Date(lastObservation.created_at).getTime()) /
                  (1000 * 60 * 60 * 24)
              );

              if (daysSince > 30) {
                relationshipInsights.push(`Last update ${daysSince} days ago`);
              }
            }
          }

          // Check network connections
          const networkResult =
            await this.knowledgeGraphService.getEntityNetwork(entity.id, 1);
          if (networkResult.success && networkResult.data) {
            const network = networkResult.data;
            if (network.total_nodes > 1) {
              relationshipInsights.push(
                `Connected to ${network.total_nodes - 1} entities in your network`
              );
            }
          }
        }
      } catch (error) {
        logger.warn('Failed to load knowledge graph enhancements:', {
          error: error instanceof Error ? error.message : String(error),
        });
      }

      return {
        success: true,
        data: {
          contact,
          entity,
          observationSummary,
          relationshipInsights,
        },
      };
    } catch (error) {
      logger.error('Enhanced contact retrieval failed:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Add contextual insight to a contact
   */
  async addContactInsight(
    contactId: string,
    insight: string,
    category: string,
    type: 'preference' | 'behavior' | 'goal' | 'skill' | 'fact' = 'fact'
  ): Promise<ServiceResult<any>> {
    try {
      if (!this.knowledgeGraphService) {
        return { success: false, error: 'Knowledge Graph not available' };
      }
      const entityResult =
        await this.knowledgeGraphService.getEntityByContactId(contactId);

      if (!entityResult.success || !entityResult.data) {
        return {
          success: false,
          error: 'No knowledge graph entity found for this contact',
        };
      }

      const observationResult = await this.knowledgeGraphService.addObservation(
        {
          entity_id: entityResult.data.id,
          content: insight,
          observation_type: type,
          category: category,
          confidence_score: 0.8,
          source: 'manual',
        }
      );

      return observationResult;
    } catch (error) {
      logger.error('Failed to add contact insight:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Enable or disable automatic entity creation
   */
  setAutoCreateEntities(enabled: boolean): void {
    this.autoCreateEntities = enabled;
    logger.info(`Auto-create entities ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Batch migrate existing contacts to knowledge graph
   */
  async migrateExistingContacts(limit?: number): Promise<
    ServiceResult<{
      processed: number;
      successful: number;
      failed: number;
    }>
  > {
    try {
      if (!this.knowledgeGraphService) {
        return {
          success: false,
          error: 'Knowledge Graph not available',
        } as any;
      }
      logger.info(
        'Starting batch migration of existing contacts to knowledge graph'
      );

      // Get all contacts without entities
      const contacts = await this.getAll();
      let contactsToProcess = contacts;

      if (limit) {
        contactsToProcess = contacts.slice(0, limit);
      }

      let processed = 0;
      let successful = 0;
      let failed = 0;

      for (const contact of contactsToProcess) {
        try {
          processed++;

          // Check if entity already exists
          const existingEntity =
            await this.knowledgeGraphService.getEntityByContactId(contact.id);

          if (existingEntity.success) {
            logger.debug(
              `Entity already exists for contact ${contact.id}, skipping`
            );
            successful++;
            continue;
          }

          // Create entity
          const entityResult =
            await this.knowledgeGraphService.createPersonFromContact(contact);

          if (entityResult.success) {
            successful++;
            logger.debug(
              `Created entity for contact: ${contact.first_name} ${contact.last_name}`
            );
          } else {
            failed++;
            logger.warn(
              `Failed to create entity for contact ${contact.id}: ${entityResult.error}`
            );
          }
        } catch (error) {
          failed++;
          logger.error(`Error processing contact ${contact.id}:`, {
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }

      logger.info(
        `Migration complete: ${processed} processed, ${successful} successful, ${failed} failed`
      );

      return {
        success: true,
        data: {
          processed,
          successful,
          failed,
        },
      };
    } catch (error) {
      logger.error('Batch migration failed:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  // Intentionally not exposing underlying ContactService to encourage use of enhanced API only

  /**
   * Get access to the KnowledgeGraphService for advanced operations
   */
  getKnowledgeGraphService(): KnowledgeGraphService | null {
    return this.knowledgeGraphService;
  }
}
