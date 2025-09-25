import { ipcMain } from 'electron';
import type {
  WorkflowService,
  WorkflowOptions,
  ContactCreationWorkflowOptions,
  EntityMergeOptions,
  BulkImportOptions,
} from '../../../services/kg/WorkflowService';
import type { EntityType } from '../../../services/kg/EntityService';
import { logger } from '../../../utils/logger';

/**
 * Register all workflow-related IPC handlers
 * Unified handler for all business workflow operations in the Knowledge Graph
 */
export function registerWorkflowHandlers(workflowService: WorkflowService) {
  logger.info('Registering workflow IPC handlers...');

  /**
   * Create a complete contact with automatic processing
   */
  ipcMain.handle(
    'workflow:createContact',
    async (event, options: ContactCreationWorkflowOptions) => {
      try {
        logger.debug('IPC workflow:createContact called', {
          hasContactData: !!options.contact_data,
          autoDeduplicate: options.auto_deduplicate,
          autoMerge: options.auto_merge,
          createRelations: options.create_relations,
        });

        const result = await workflowService.createContact(options);

        if (result.success) {
          logger.debug('Contact creation workflow completed', {
            contactId: result.data?.contact.id,
            wasMerged: result.data?.was_merged,
            relationsCreated: result.data?.created_relations.length || 0,
            duplicatesFound: result.data?.duplicates_found.length || 0,
          });
        } else {
          logger.error('Failed contact creation workflow', {
            error: result.error,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in workflow:createContact handler', {
          error: (error as Error).message,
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
   * Merge multiple entities into one
   */
  ipcMain.handle(
    'workflow:mergeEntities',
    async (event, options: EntityMergeOptions) => {
      try {
        logger.debug('IPC workflow:mergeEntities called', {
          primaryEntityId: options.primary_entity_id,
          duplicateCount: options.duplicate_entity_ids.length,
          mergeStrategy: options.merge_strategy,
          mergeRelations: options.merge_relations,
        });

        const result = await workflowService.mergeEntities(options);

        if (result.success) {
          logger.debug('Entity merge workflow completed', {
            mergedEntityId: result.data?.merged_entity.id,
            mergedRelationsCount: result.data?.merged_relations.length || 0,
            archivedEntitiesCount: result.data?.archived_entities.length || 0,
            conflictsResolved: result.data?.conflicts_resolved.length || 0,
          });
        } else {
          logger.error('Failed entity merge workflow', {
            error: result.error,
            primaryEntityId: options.primary_entity_id,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in workflow:mergeEntities handler', {
          error: (error as Error).message,
          primaryEntityId: options.primary_entity_id,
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
   * Bulk import entities with processing
   */
  ipcMain.handle(
    'workflow:bulkImport',
    async (event, options: BulkImportOptions) => {
      try {
        logger.debug('IPC workflow:bulkImport called', {
          dataCount: options.data.length,
          batchSize: options.batch_size,
          autoDeduplicate: options.auto_deduplicate,
          createRelations: options.create_relations,
        });

        const result = await workflowService.bulkImport(options);

        if (result.success) {
          logger.debug('Bulk import workflow completed', {
            totalProcessed: result.data?.total_processed || 0,
            created: result.data?.created.length || 0,
            updated: result.data?.updated.length || 0,
            merged: result.data?.merged.length || 0,
            errors: result.data?.errors.length || 0,
          });
        } else {
          logger.error('Failed bulk import workflow', {
            error: result.error,
            dataCount: options.data.length,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in workflow:bulkImport handler', {
          error: (error as Error).message,
          dataCount: options.data.length,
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
   * Execute a custom workflow
   */
  ipcMain.handle(
    'workflow:execute',
    async (event, workflow: WorkflowOptions) => {
      try {
        logger.debug('IPC workflow:execute called', {
          workflowName: workflow.name,
          stepsCount: workflow.steps.length,
          autoExecute: workflow.auto_execute,
        });

        const result = await workflowService.executeWorkflow(workflow);

        if (result.success) {
          logger.debug('Custom workflow executed', {
            workflowName: workflow.name,
            executionId: result.data?.id,
            status: result.data?.status,
            stepsCompleted: Object.keys(result.data?.results || {}).length,
          });
        } else {
          logger.error('Failed to execute workflow', {
            error: result.error,
            workflowName: workflow.name,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in workflow:execute handler', {
          error: (error as Error).message,
          workflowName: workflow.name,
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
   * Extract entities from text and create them
   */
  ipcMain.handle(
    'workflow:extractAndCreateEntities',
    async (event, text: string, context?: string, userId?: string) => {
      try {
        logger.debug('IPC workflow:extractAndCreateEntities called', {
          textLength: text.length,
          hasContext: !!context,
          userId,
        });

        const result = await workflowService.extractAndCreateEntities(
          text,
          context,
          userId
        );

        if (result.success) {
          logger.debug('Entity extraction workflow completed', {
            entitiesCreated: result.data?.entities.length || 0,
            relationsCreated: result.data?.relations.length || 0,
          });
        } else {
          logger.error('Failed entity extraction workflow', {
            error: result.error,
            textLength: text.length,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in workflow:extractAndCreateEntities handler', {
          error: (error as Error).message,
          textLength: text.length,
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
   * Import from external data source
   */
  ipcMain.handle(
    'workflow:importFromSource',
    async (
      event,
      sourceType: string,
      sourceData: any,
      options?: {
        mapping?: Record<string, string>;
        transform?: boolean;
        validate?: boolean;
        user_id?: string;
      }
    ) => {
      try {
        logger.debug('IPC workflow:importFromSource called', {
          sourceType,
          hasMapping: !!options?.mapping,
          transform: options?.transform,
          validate: options?.validate,
        });

        // Process source data based on type
        let processedData: any[] = [];

        switch (sourceType) {
          case 'csv':
            // Handle CSV import
            processedData = Array.isArray(sourceData)
              ? sourceData
              : [sourceData];
            break;

          case 'vcard':
            // Handle vCard import
            processedData = await processVCardData(sourceData);
            break;

          case 'json':
            // Handle JSON import
            processedData = Array.isArray(sourceData)
              ? sourceData
              : [sourceData];
            break;

          default:
            throw new Error(`Unsupported source type: ${sourceType}`);
        }

        // Apply mapping if provided
        if (options?.mapping) {
          processedData = processedData.map((item) => {
            const mapped: any = {};
            for (const [sourceField, targetField] of Object.entries(
              options.mapping!
            )) {
              if (item[sourceField] !== undefined) {
                mapped[targetField] = item[sourceField];
              }
            }
            return mapped;
          });
        }

        // Convert to bulk import format
        const importData = processedData.map((item) => ({
          entity_type: inferEntityType(item) as EntityType,
          properties: item,
        }));

        // Execute bulk import
        const result = await workflowService.bulkImport({
          data: importData,
          auto_deduplicate: true,
          create_relations: true,
          user_id: options?.user_id,
        });

        if (result.success) {
          logger.debug('Import from source workflow completed', {
            sourceType,
            imported: result.data?.created.length || 0,
            updated: result.data?.updated.length || 0,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in workflow:importFromSource handler', {
          error: (error as Error).message,
          sourceType,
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
   * Export data in various formats
   */
  ipcMain.handle(
    'workflow:exportData',
    async (
      event,
      options: {
        format: 'json' | 'csv' | 'vcard';
        entity_types?: string[];
        filters?: Record<string, any>;
        user_id?: string;
      }
    ) => {
      try {
        logger.debug('IPC workflow:exportData called', {
          format: options.format,
          entityTypesCount: options.entity_types?.length || 0,
          hasFilters: !!options.filters,
        });

        // This would integrate with EntityService to get data
        // For now, return placeholder structure
        const exportResult = {
          format: options.format,
          data: [], // Would contain actual exported data
          metadata: {
            exported_at: new Date().toISOString(),
            entity_types: options.entity_types || [],
            total_records: 0,
          },
        };

        logger.debug('Data export workflow completed', {
          format: options.format,
          recordCount: exportResult.metadata.total_records,
        });

        return {
          success: true,
          data: exportResult,
          error: null,
        };
      } catch (error) {
        logger.error('Error in workflow:exportData handler', {
          error: (error as Error).message,
          format: options.format,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  // Helper methods (these would be part of the service in a real implementation)

  function processVCardData(vCardData: string): any[] {
    // Basic vCard parsing (simplified)
    const contacts: any[] = [];
    const lines = vCardData.split('\n');
    let currentContact: any = {};

    for (const line of lines) {
      if (line.startsWith('BEGIN:VCARD')) {
        currentContact = {};
      } else if (line.startsWith('END:VCARD')) {
        if (Object.keys(currentContact).length > 0) {
          contacts.push(currentContact);
        }
      } else if (line.includes(':')) {
        const [field, value] = line.split(':', 2);
        const cleanField = field.split(';')[0]; // Remove parameters

        switch (cleanField) {
          case 'FN':
            currentContact.full_name = value;
            break;
          case 'EMAIL':
            currentContact.email = value;
            break;
          case 'TEL':
            currentContact.phone = value;
            break;
          case 'ORG':
            currentContact.company = value;
            break;
        }
      }
    }

    return contacts;
  }

  /**
   * Create a company with KG workflow
   */
  ipcMain.handle('workflow:createCompany', async (event, companyData: any) => {
    try {
      logger.debug('IPC workflow:createCompany called', {
        hasCompanyData: !!companyData,
        companyName: companyData?.information?.name,
      });

      // This would integrate with CompanyWorkflowOrchestrator
      // For now, return a placeholder structure
      const result = {
        success: true,
        data: {
          companyId: `company-${Date.now()}`,
          isNewCompany: true,
          relationshipIds: [],
          tagIds: [],
          duplicatesFound: [],
          wasMerged: false,
        },
        error: null,
      };

      logger.debug('Company creation workflow completed', {
        companyId: result.data.companyId,
        isNew: result.data.isNewCompany,
      });

      return result;
    } catch (error) {
      logger.error('Error in workflow:createCompany handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Merge companies
   */
  ipcMain.handle(
    'workflow:mergeCompanies',
    async (event, mergeOptions: any) => {
      try {
        logger.debug('IPC workflow:mergeCompanies called', {
          primaryCompanyId: mergeOptions.primaryCompanyId,
          duplicateCompanyId: mergeOptions.duplicateCompanyId,
        });

        // This would integrate with CompanyWorkflowOrchestrator
        const result = {
          success: true,
          data: {
            id: mergeOptions.primaryCompanyId,
            name: 'Merged Company',
            // ... other company fields
          },
          error: null,
        };

        return result;
      } catch (error) {
        logger.error('Error in workflow:mergeCompanies handler', {
          error: (error as Error).message,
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
   * Create a tag with KG workflow
   */
  ipcMain.handle('workflow:createTag', async (event, tagData: any) => {
    try {
      logger.debug('IPC workflow:createTag called', {
        hasTagData: !!tagData,
        tagName: tagData?.information?.name,
      });

      // This would integrate with TagWorkflowOrchestrator
      const result = {
        success: true,
        data: {
          tagId: `tag-${Date.now()}`,
          isNewTag: true,
          childRelationshipIds: [],
        },
        error: null,
      };

      logger.debug('Tag creation workflow completed', {
        tagId: result.data.tagId,
        isNew: result.data.isNewTag,
      });

      return result;
    } catch (error) {
      logger.error('Error in workflow:createTag handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Bulk tag entities
   */
  ipcMain.handle('workflow:bulkTagEntities', async (event, options: any) => {
    try {
      logger.debug('IPC workflow:bulkTagEntities called', {
        entityCount: options.entity_ids?.length || 0,
        tagCount: options.tag_ids?.length || 0,
      });

      // This would integrate with TagWorkflowOrchestrator
      const result = {
        success: true,
        data: {
          total_entities: options.entity_ids?.length || 0,
          successfully_tagged: options.entity_ids?.length || 0,
          failed: 0,
          relationships_created:
            (options.entity_ids?.length || 0) * (options.tag_ids?.length || 0),
          errors: [],
        },
        error: null,
      };

      logger.debug('Bulk tagging workflow completed', result.data);
      return result;
    } catch (error) {
      logger.error('Error in workflow:bulkTagEntities handler', {
        error: (error as Error).message,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Get tag hierarchy
   */
  ipcMain.handle(
    'workflow:getTagHierarchy',
    async (event, rootTagId?: string) => {
      try {
        logger.debug('IPC workflow:getTagHierarchy called', {
          rootTagId,
        });

        // This would integrate with TagWorkflowOrchestrator
        const result = {
          success: true,
          data: [
            {
              tag: {
                id: rootTagId || 'root-tag-1',
                name: 'Root Tag',
                description: 'A root tag',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
              children: [],
              level: 0,
              path: ['Root Tag'],
            },
          ],
          error: null,
        };

        return result;
      } catch (error) {
        logger.error('Error in workflow:getTagHierarchy handler', {
          error: (error as Error).message,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  function inferEntityType(data: any): string {
    // Simple entity type inference based on available fields
    if (data.company_name || data.organization || data.domain) {
      return 'Company';
    } else if (data.tag_name || data.name?.startsWith('#')) {
      return 'Tag';
    } else if (
      data.first_name ||
      data.last_name ||
      data.full_name ||
      data.name
    ) {
      return 'Contact';
    } else if (data.address && data.address.includes('@')) {
      return 'Email';
    } else if (
      data.number ||
      (data.phone && /^\+?[\d\s\-()]+$/.test(data.phone))
    ) {
      return 'Phone';
    }

    return 'Contact'; // Default fallback
  }

  logger.info('Workflow IPC handlers registered successfully');
}
