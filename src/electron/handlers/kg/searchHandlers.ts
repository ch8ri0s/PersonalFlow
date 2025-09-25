import { ipcMain } from 'electron';
import type {
  SearchService,
  SearchOptions,
  SemanticSearchOptions,
  DuplicateSearchOptions,
} from '../../../services/kg/SearchService';
import { logger } from '../../../utils/logger';

/**
 * Register all search-related IPC handlers
 * Unified handler for all search operations in the Knowledge Graph
 */
export function registerSearchHandlers(searchService: SearchService) {
  logger.info('Registering search IPC handlers...');

  /**
   * Universal search across all entities
   */
  ipcMain.handle('search:universal', async (event, options: SearchOptions) => {
    try {
      logger.debug('IPC search:universal called', {
        query: options.query,
        entityTypes: options.entity_types,
        limit: options.limit,
      });

      const result = await searchService.search(options);

      if (result.success) {
        logger.debug('Universal search completed', {
          query: options.query,
          resultsCount: result.data?.length || 0,
        });
      } else {
        logger.error('Failed universal search', {
          error: result.error,
          query: options.query,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in search:universal handler', {
        error: (error as Error).message,
        query: options.query,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Semantic search using embeddings
   */
  ipcMain.handle(
    'search:semantic',
    async (event, options: SemanticSearchOptions) => {
      try {
        logger.debug('IPC search:semantic called', {
          query: options.query,
          useEmbeddings: options.use_embeddings,
          threshold: options.similarity_threshold,
        });

        const result = await searchService.semanticSearch(options);

        if (result.success) {
          logger.debug('Semantic search completed', {
            query: options.query,
            resultsCount: result.data?.length || 0,
          });
        } else {
          logger.error('Failed semantic search', {
            error: result.error,
            query: options.query,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in search:semantic handler', {
          error: (error as Error).message,
          query: options.query,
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
   * Find entities by property value
   */
  ipcMain.handle(
    'search:findByProperty',
    async (event, entityType: string, propertyPath: string, value: any) => {
      try {
        logger.debug('IPC search:findByProperty called', {
          entityType,
          propertyPath,
          hasValue: value !== undefined,
        });

        const result = await searchService.findByProperty(
          entityType as any,
          propertyPath,
          value
        );

        if (result.success) {
          logger.debug('Property search completed', {
            entityType,
            propertyPath,
            resultsCount: result.data?.length || 0,
          });
        } else {
          logger.error('Failed property search', {
            error: result.error,
            entityType,
            propertyPath,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in search:findByProperty handler', {
          error: (error as Error).message,
          entityType,
          propertyPath,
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
   * Find entities by email address
   */
  ipcMain.handle('search:findByEmail', async (event, email: string) => {
    try {
      logger.debug('IPC search:findByEmail called', { email });

      const result = await searchService.findByEmail(email);

      if (result.success) {
        logger.debug('Email search completed', {
          email,
          resultsCount: result.data?.length || 0,
        });
      } else {
        logger.error('Failed email search', { error: result.error, email });
      }

      return result;
    } catch (error) {
      logger.error('Error in search:findByEmail handler', {
        error: (error as Error).message,
        email,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Find entities by phone number
   */
  ipcMain.handle('search:findByPhone', async (event, phone: string) => {
    try {
      logger.debug('IPC search:findByPhone called', { phone });

      const result = await searchService.findByPhone(phone);

      if (result.success) {
        logger.debug('Phone search completed', {
          phone,
          resultsCount: result.data?.length || 0,
        });
      } else {
        logger.error('Failed phone search', { error: result.error, phone });
      }

      return result;
    } catch (error) {
      logger.error('Error in search:findByPhone handler', {
        error: (error as Error).message,
        phone,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Find potential duplicate entities
   */
  ipcMain.handle(
    'search:findDuplicates',
    async (event, options: DuplicateSearchOptions) => {
      try {
        logger.debug('IPC search:findDuplicates called', {
          entityType: options.entity_type,
          threshold: options.similarity_threshold,
          maxResults: options.max_results,
        });

        const result = await searchService.findDuplicates(options);

        if (result.success) {
          logger.debug('Duplicate search completed', {
            entityType: options.entity_type,
            duplicatesFound: result.data?.length || 0,
          });
        } else {
          logger.error('Failed duplicate search', {
            error: result.error,
            entityType: options.entity_type,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in search:findDuplicates handler', {
          error: (error as Error).message,
          entityType: options.entity_type,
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
   * Get entity network (connected entities and relationships)
   */
  ipcMain.handle(
    'search:getEntityNetwork',
    async (
      event,
      entityId: string,
      depth: number = 2,
      relationTypes?: string[]
    ) => {
      try {
        logger.debug('IPC search:getEntityNetwork called', {
          entityId,
          depth,
          relationTypesCount: relationTypes?.length || 0,
        });

        const result = await searchService.getEntityNetwork(
          entityId,
          depth,
          relationTypes
        );

        if (result.success) {
          logger.debug('Entity network retrieved', {
            entityId,
            connectedEntities: result.data?.connected_entities.length || 0,
            relations: result.data?.relations.length || 0,
          });
        } else {
          logger.error('Failed to get entity network', {
            error: result.error,
            entityId,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in search:getEntityNetwork handler', {
          error: (error as Error).message,
          entityId,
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
   * Full-text search using SQLite FTS5
   */
  ipcMain.handle(
    'search:fullText',
    async (event, query: string, entityTypes?: string[]) => {
      try {
        logger.debug('IPC search:fullText called', {
          query,
          entityTypesCount: entityTypes?.length || 0,
        });

        const result = await searchService.fullTextSearch(
          query,
          entityTypes as any
        );

        if (result.success) {
          logger.debug('Full-text search completed', {
            query,
            resultsCount: result.data?.length || 0,
          });
        } else {
          logger.error('Failed full-text search', {
            error: result.error,
            query,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in search:fullText handler', {
          error: (error as Error).message,
          query,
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
   * Advanced search with multiple criteria
   */
  ipcMain.handle(
    'search:advanced',
    async (
      event,
      criteria: {
        text?: string;
        entity_types?: string[];
        properties?: Record<string, any>;
        date_range?: { from?: Date; to?: Date };
        confidence_threshold?: number;
        limit?: number;
        include_relations?: boolean;
      }
    ) => {
      try {
        logger.debug('IPC search:advanced called', {
          hasText: !!criteria.text,
          entityTypesCount: criteria.entity_types?.length || 0,
          hasProperties: !!criteria.properties,
          hasDateRange: !!criteria.date_range,
        });

        // Convert advanced criteria to SearchOptions
        const searchOptions: SearchOptions = {
          query: criteria.text || '',
          entity_types: criteria.entity_types as any,
          limit: criteria.limit,
          include_relations: criteria.include_relations,
          confidence_threshold: criteria.confidence_threshold,
        };

        const result = await searchService.search(searchOptions);

        if (result.success) {
          logger.debug('Advanced search completed', {
            resultsCount: result.data?.length || 0,
          });

          // Additional filtering based on advanced criteria
          let filteredResults = result.data || [];

          // Filter by properties if specified
          if (criteria.properties) {
            filteredResults = filteredResults.filter((result) => {
              const entity = result.entity;
              return Object.entries(criteria.properties!).every(
                ([key, value]) => {
                  const entityValue = entity.properties[key];
                  if (
                    typeof value === 'string' &&
                    typeof entityValue === 'string'
                  ) {
                    return entityValue
                      .toLowerCase()
                      .includes(value.toLowerCase());
                  }
                  return entityValue === value;
                }
              );
            });
          }

          // Filter by date range if specified
          if (criteria.date_range) {
            filteredResults = filteredResults.filter((result) => {
              const entity = result.entity;
              const entityDate = entity.created_at;
              if (!entityDate) return false;

              if (
                criteria.date_range!.from &&
                entityDate < criteria.date_range!.from
              ) {
                return false;
              }
              if (
                criteria.date_range!.to &&
                entityDate > criteria.date_range!.to
              ) {
                return false;
              }
              return true;
            });
          }

          return {
            success: true,
            data: filteredResults,
            error: null,
          };
        }

        return result;
      } catch (error) {
        logger.error('Error in search:advanced handler', {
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
   * Search suggestions based on partial input
   */
  ipcMain.handle(
    'search:suggestions',
    async (
      event,
      partial: string,
      entityTypes?: string[],
      limit: number = 10
    ) => {
      try {
        logger.debug('IPC search:suggestions called', {
          partial,
          entityTypesCount: entityTypes?.length || 0,
          limit,
        });

        // Use regular search with a small limit for suggestions
        const result = await searchService.search({
          query: partial,
          entity_types: entityTypes as any,
          limit,
        });

        if (result.success) {
          // Transform results into suggestion format
          const suggestions = (result.data || []).map((searchResult) => ({
            id: searchResult.entity.id,
            name: searchResult.entity.name,
            type: searchResult.entity.type,
            score: searchResult.score,
          }));

          logger.debug('Search suggestions completed', {
            partial,
            suggestionsCount: suggestions.length,
          });

          return {
            success: true,
            data: suggestions,
            error: null,
          };
        }

        return result;
      } catch (error) {
        logger.error('Error in search:suggestions handler', {
          error: (error as Error).message,
          partial,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  logger.info('Search IPC handlers registered successfully');
}
