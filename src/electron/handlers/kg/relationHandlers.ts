import { ipcMain } from 'electron';
import type {
  RelationshipService,
  CreateRelationOptions,
  QueryRelationOptions,
  NetworkQueryOptions,
} from '../../../services/kg/RelationshipService';
import { logger } from '../../../utils/logger';

/**
 * Register all relationship-related IPC handlers
 * Unified handler for all relationship operations in the Knowledge Graph
 */
export function registerRelationHandlers(
  relationshipService: RelationshipService
) {
  logger.info('Registering relation IPC handlers...');

  /**
   * Create a new relationship
   */
  ipcMain.handle(
    'relation:create',
    async (event, options: CreateRelationOptions) => {
      try {
        logger.debug('IPC relation:create called', {
          from: options.from,
          to: options.to,
          type: options.type,
        });

        const result = await relationshipService.createRelation(options);

        if (result.success) {
          logger.debug('Relation created successfully', {
            id: result.data?.id,
            type: options.type,
          });
        } else {
          logger.error('Failed to create relation', {
            error: result.error,
            type: options.type,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:create handler', {
          error: (error as Error).message,
          type: options.type,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Get a relationship by ID
   */
  ipcMain.handle('relation:get', async (event, id: string) => {
    try {
      logger.debug('IPC relation:get called', { id });

      const result = await relationshipService.getRelation(id);

      if (result.success) {
        logger.debug('Relation retrieved successfully', {
          id,
          found: !!result.data,
        });
      } else {
        logger.error('Failed to get relation', { error: result.error, id });
      }

      return result;
    } catch (error) {
      logger.error('Error in relation:get handler', {
        error: (error as Error).message,
        id,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Delete a relationship
   */
  ipcMain.handle(
    'relation:delete',
    async (event, id: string, userId?: string) => {
      try {
        logger.debug('IPC relation:delete called', { id, userId });

        const result = await relationshipService.deleteRelation(id, userId);

        if (result.success) {
          logger.debug('Relation deleted successfully', { id });
        } else {
          logger.error('Failed to delete relation', {
            error: result.error,
            id,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:delete handler', {
          error: (error as Error).message,
          id,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Query relationships with filters
   */
  ipcMain.handle(
    'relation:query',
    async (event, options: QueryRelationOptions) => {
      try {
        logger.debug('IPC relation:query called', {
          fromEntity: options.from_entity_id,
          toEntity: options.to_entity_id,
          type: options.relation_type,
        });

        const result = await relationshipService.queryRelations(options);

        if (result.success) {
          logger.debug('Relations queried successfully', {
            count: result.data?.length || 0,
            type: options.relation_type,
          });
        } else {
          logger.error('Failed to query relations', {
            error: result.error,
            type: options.relation_type,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:query handler', {
          error: (error as Error).message,
          type: options.relation_type,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Get all relationships for an entity
   */
  ipcMain.handle(
    'relation:getEntityRelations',
    async (
      event,
      entityId: string,
      direction: 'incoming' | 'outgoing' | 'both' = 'both'
    ) => {
      try {
        logger.debug('IPC relation:getEntityRelations called', {
          entityId,
          direction,
        });

        const result = await relationshipService.getEntityRelations(
          entityId,
          direction
        );

        if (result.success) {
          logger.debug('Entity relations retrieved', {
            entityId,
            direction,
            count: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to get entity relations', {
            error: result.error,
            entityId,
            direction,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:getEntityRelations handler', {
          error: (error as Error).message,
          entityId,
          direction,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Find path between two entities
   */
  ipcMain.handle(
    'relation:findPath',
    async (
      event,
      fromEntityId: string,
      toEntityId: string,
      maxDepth: number = 3
    ) => {
      try {
        logger.debug('IPC relation:findPath called', {
          fromEntityId,
          toEntityId,
          maxDepth,
        });

        const result = await relationshipService.findPath(
          fromEntityId,
          toEntityId,
          maxDepth
        );

        if (result.success) {
          logger.debug('Path finding completed', {
            fromEntityId,
            toEntityId,
            pathsFound: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to find path', {
            error: result.error,
            fromEntityId,
            toEntityId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:findPath handler', {
          error: (error as Error).message,
          fromEntityId,
          toEntityId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Get network around an entity
   */
  ipcMain.handle(
    'relation:getNetwork',
    async (event, options: NetworkQueryOptions) => {
      try {
        logger.debug('IPC relation:getNetwork called', {
          entityId: options.entity_id,
          depth: options.depth,
          direction: options.direction,
        });

        const result = await relationshipService.getNetwork(options);

        if (result.success) {
          logger.debug('Network retrieved successfully', {
            entityId: options.entity_id,
            entitiesCount: result.data?.entities.size || 0,
            relationsCount: result.data?.relations.length || 0,
          });
        } else {
          logger.error('Failed to get network', {
            error: result.error,
            entityId: options.entity_id,
          });
        }

        // Convert Set to Array for JSON serialization
        const networkData = result.data
          ? {
              entities: Array.from(result.data.entities),
              relations: result.data.relations,
            }
          : null;

        return {
          ...result,
          data: networkData,
        };
      } catch (error) {
        logger.error('Error in relation:getNetwork handler', {
          error: (error as Error).message,
          entityId: options.entity_id,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  // Convenience methods for common relationships

  /**
   * Add email to contact
   */
  ipcMain.handle(
    'relation:addEmailToContact',
    async (
      event,
      contactId: string,
      emailId: string,
      isPrimary: boolean = false
    ) => {
      try {
        logger.debug('IPC relation:addEmailToContact called', {
          contactId,
          emailId,
          isPrimary,
        });

        const result = await relationshipService.addEmailToContact(
          contactId,
          emailId,
          isPrimary
        );

        if (result.success) {
          logger.debug('Email relation created', {
            contactId,
            emailId,
            isPrimary,
          });
        } else {
          logger.error('Failed to add email to contact', {
            error: result.error,
            contactId,
            emailId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:addEmailToContact handler', {
          error: (error as Error).message,
          contactId,
          emailId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Add phone to contact
   */
  ipcMain.handle(
    'relation:addPhoneToContact',
    async (
      event,
      contactId: string,
      phoneId: string,
      phoneType: string = 'mobile'
    ) => {
      try {
        logger.debug('IPC relation:addPhoneToContact called', {
          contactId,
          phoneId,
          phoneType,
        });

        const result = await relationshipService.addPhoneToContact(
          contactId,
          phoneId,
          phoneType
        );

        if (result.success) {
          logger.debug('Phone relation created', {
            contactId,
            phoneId,
            phoneType,
          });
        } else {
          logger.error('Failed to add phone to contact', {
            error: result.error,
            contactId,
            phoneId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:addPhoneToContact handler', {
          error: (error as Error).message,
          contactId,
          phoneId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Link contact to company
   */
  ipcMain.handle(
    'relation:linkContactToCompany',
    async (event, contactId: string, companyId: string, role?: string) => {
      try {
        logger.debug('IPC relation:linkContactToCompany called', {
          contactId,
          companyId,
          role,
        });

        const result = await relationshipService.linkContactToCompany(
          contactId,
          companyId,
          role
        );

        if (result.success) {
          logger.debug('Contact-company relation created', {
            contactId,
            companyId,
            role,
          });
        } else {
          logger.error('Failed to link contact to company', {
            error: result.error,
            contactId,
            companyId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:linkContactToCompany handler', {
          error: (error as Error).message,
          contactId,
          companyId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Add participant to meeting
   */
  ipcMain.handle(
    'relation:addParticipantToMeeting',
    async (event, meetingId: string, contactId: string) => {
      try {
        logger.debug('IPC relation:addParticipantToMeeting called', {
          meetingId,
          contactId,
        });

        const result = await relationshipService.addParticipantToMeeting(
          meetingId,
          contactId
        );

        if (result.success) {
          logger.debug('Meeting participant relation created', {
            meetingId,
            contactId,
          });
        } else {
          logger.error('Failed to add participant to meeting', {
            error: result.error,
            meetingId,
            contactId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:addParticipantToMeeting handler', {
          error: (error as Error).message,
          meetingId,
          contactId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Tag an entity
   */
  ipcMain.handle(
    'relation:tagEntity',
    async (event, entityId: string, tagId: string) => {
      try {
        logger.debug('IPC relation:tagEntity called', { entityId, tagId });

        const result = await relationshipService.tagEntity(entityId, tagId);

        if (result.success) {
          logger.debug('Tag relation created', { entityId, tagId });
        } else {
          logger.error('Failed to tag entity', {
            error: result.error,
            entityId,
            tagId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in relation:tagEntity handler', {
          error: (error as Error).message,
          entityId,
          tagId,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Check if relationship exists
   */
  ipcMain.handle(
    'relation:exists',
    async (event, from: string, to: string, type: string) => {
      try {
        logger.debug('IPC relation:exists called', { from, to, type });

        const result = await relationshipService.relationExists(from, to, type);

        logger.debug('Relation existence check completed', {
          from,
          to,
          type,
          exists: result.data,
        });

        return result;
      } catch (error) {
        logger.error('Error in relation:exists handler', {
          error: (error as Error).message,
          from,
          to,
          type,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: false,
        };
      }
    }
  );

  logger.info('Relation IPC handlers registered successfully');
}
