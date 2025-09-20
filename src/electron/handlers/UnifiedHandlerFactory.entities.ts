/**
 * Entity-specific handler creators for UnifiedHandlerFactory
 * Extracted to reduce file complexity
 */

import { IpcMain } from 'electron';
import { createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import { logger } from '../../utils/logger';
import { createContactSpecificHandlers } from './UnifiedHandlerFactory.contacts';

/**
 * Register a single tag handler
 */
function registerTagHandler(
  ipcMain: IpcMain,
  eventName: string,
  handler: (...args: any[]) => Promise<any>
): void {
  ipcMain.handle(eventName, handler);
}

/**
 * Create tag-specific handlers for entities that support tagging
 */
export function createTagHandlers(
  ipcMain: IpcMain,
  service: any,
  entityName: string,
  eventPrefix: string
): string[] {
  const registeredEvents: string[] = [];

  // Add tag handler
  if (typeof service.addTag === 'function') {
    registerTagHandler(ipcMain, `${eventPrefix}:addTag`, async (_event, id: string, tag: string) => {
      try {
        if (!id || !tag) {
          return createErrorResult('ID and tag are required', IpcErrorCode.VALIDATION_ERROR, `${entityName} Add Tag`);
        }
        return await service.addTag(id, tag);
      } catch (error) {
        logger.error(`Failed to add tag to ${entityName.toLowerCase()}:`, { error });
        return createErrorResult(
          error instanceof Error ? error.message : `Failed to add tag to ${entityName.toLowerCase()}`,
          IpcErrorCode.INTERNAL_ERROR,
          `${entityName} Add Tag`
        );
      }
    });
    registeredEvents.push(`${eventPrefix}:addTag`);
  }

  // Remove tag handler
  if (typeof service.removeTag === 'function') {
    registerTagHandler(ipcMain, `${eventPrefix}:removeTag`, async (_event, id: string, tag: string) => {
      try {
        if (!id || !tag) {
          return createErrorResult('ID and tag are required', IpcErrorCode.VALIDATION_ERROR, `${entityName} Remove Tag`);
        }
        return await service.removeTag(id, tag);
      } catch (error) {
        logger.error(`Failed to remove tag from ${entityName.toLowerCase()}:`, { error });
        return createErrorResult(
          error instanceof Error ? error.message : `Failed to remove tag from ${entityName.toLowerCase()}`,
          IpcErrorCode.INTERNAL_ERROR,
          `${entityName} Remove Tag`
        );
      }
    });
    registeredEvents.push(`${eventPrefix}:removeTag`);
  }

  // Get by tags handler
  if (typeof service.getByTags === 'function') {
    registerTagHandler(ipcMain, `${eventPrefix}:getByTags`, async (_event, tags: string[]) => {
      try {
        if (!tags || !Array.isArray(tags) || tags.length === 0) {
          return createErrorResult('Tags array is required', IpcErrorCode.VALIDATION_ERROR, `${entityName} Get By Tags`);
        }
        return await service.getByTags(tags);
      } catch (error) {
        logger.error(`Failed to get ${entityName.toLowerCase()}s by tags:`, { error });
        return createErrorResult(
          error instanceof Error ? error.message : `Failed to get ${entityName.toLowerCase()}s by tags`,
          IpcErrorCode.INTERNAL_ERROR,
          `${entityName} Get By Tags`
        );
      }
    });
    registeredEvents.push(`${eventPrefix}:getByTags`);
  }

  // Set tags handler
  if (typeof service.setTags === 'function') {
    registerTagHandler(ipcMain, `${eventPrefix}:setTags`, async (_event, id: string, tags: string[]) => {
      try {
        if (!id) {
          return createErrorResult('ID is required', IpcErrorCode.VALIDATION_ERROR, `${entityName} Set Tags`);
        }
        return await service.setTags(id, tags || []);
      } catch (error) {
        logger.error(`Failed to set tags for ${entityName.toLowerCase()}:`, { error });
        return createErrorResult(
          error instanceof Error ? error.message : `Failed to set tags for ${entityName.toLowerCase()}`,
          IpcErrorCode.INTERNAL_ERROR,
          `${entityName} Set Tags`
        );
      }
    });
    registeredEvents.push(`${eventPrefix}:setTags`);
  }

  return registeredEvents;
}

/**
 * Create search handler for an entity
 */
export function createSearchHandler(
  ipcMain: IpcMain,
  service: any,
  entityName: string,
  eventPrefix: string
): string {
  // Search handler (only if service has the method)
  if (typeof service.search === 'function') {
    ipcMain.handle(`${eventPrefix}:search`, async (_event, query: string, options?: any) => {
      try {
        if (!query) {
          return createErrorResult(
            'Search query is required',
            IpcErrorCode.VALIDATION_ERROR,
            `${entityName} Search`
          );
        }

        const result = await service.search(query, options);
        return result;
      } catch (error) {
        logger.error(`Failed to search ${entityName.toLowerCase()}s:`, { error });
        return createErrorResult(
          error instanceof Error ? error.message : `Failed to search ${entityName.toLowerCase()}s`,
          IpcErrorCode.INTERNAL_ERROR,
          `${entityName} Search`
        );
      }
    });
    return `${eventPrefix}:search`;
  }

  return '';
}

// Contact-specific handlers are now imported from UnifiedHandlerFactory.contacts
export { createContactSpecificHandlers };