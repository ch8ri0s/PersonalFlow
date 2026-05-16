// SPDX-License-Identifier: EUPL-1.2
/**
 * Bookmark IPC Handlers using Factory Pattern
 * Story 3-9: Save Relationship Paths
 *
 * Provides IPC endpoints for path bookmarking:
 * - Save a relationship path
 * - Get saved paths (list)
 * - Get a specific saved path
 * - Delete a saved path
 * - Validate a saved path
 * - Update a saved path
 */
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { BookmarkHandlerServices } from './bookmark-services.types';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import { PathBookmarkService } from '../../../services/kg/PathBookmarkService';

let pathBookmarkService: PathBookmarkService | null = null;

/**
 * Get or create PathBookmarkService instance
 */
function getPathBookmarkService(
  services: BookmarkHandlerServices
): PathBookmarkService | null {
  if (!pathBookmarkService) {
    const entityService = services.kgEntityService;
    const relationshipService = services.kgRelationshipService;

    if (!entityService || !relationshipService) {
      return null;
    }

    pathBookmarkService = new PathBookmarkService(
      entityService,
      relationshipService
    );
  }
  return pathBookmarkService;
}

const BOOKMARK_SERVICE_UNAVAILABLE = {
  success: false,
  error: 'Required services not available for PathBookmarkService',
  code: 'SERVICE_UNAVAILABLE' as const,
};

export function registerBookmarkHandlers(
  factory: IPCHandlerFactory,
  services: BookmarkHandlerServices
): void {
  // Save Path
  factory.register({
    channel: 'bookmark:savePath',
    schema: schemas.bookmark.savePath,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Saving relationship path', {
        pathLength: params.path.length,
      });
      const service = getPathBookmarkService(services);
      if (!service) return BOOKMARK_SERVICE_UNAVAILABLE;
      return await service.savePath(params.path, params.name, params.notes);
    },
  });

  // Get Saved Paths (list)
  factory.register({
    channel: 'bookmark:getPaths',
    schema: schemas.bookmark.getPaths,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async () => {
      logger.debug('Getting saved paths');
      const service = getPathBookmarkService(services);
      if (!service) return BOOKMARK_SERVICE_UNAVAILABLE;
      return await service.getSavedPaths();
    },
  });

  // Get Specific Path
  factory.register({
    channel: 'bookmark:getPath',
    schema: schemas.bookmark.getPath,
    rateLimit: { maxRequests: 200, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Getting saved path', { path_id: params.path_id });
      const service = getPathBookmarkService(services);
      if (!service) return BOOKMARK_SERVICE_UNAVAILABLE;
      return await service.getSavedPath(params.path_id);
    },
  });

  // Delete Path
  factory.register({
    channel: 'bookmark:deletePath',
    schema: schemas.bookmark.deletePath,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Deleting saved path', { path_id: params.path_id });
      const service = getPathBookmarkService(services);
      if (!service) return BOOKMARK_SERVICE_UNAVAILABLE;
      return await service.deleteSavedPath(params.path_id);
    },
  });

  // Validate Path
  factory.register({
    channel: 'bookmark:validatePath',
    schema: schemas.bookmark.validatePath,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Validating saved path', { path_id: params.path_id });
      const service = getPathBookmarkService(services);
      if (!service) return BOOKMARK_SERVICE_UNAVAILABLE;
      return await service.validatePath(params.path_id);
    },
  });

  // Update Path
  factory.register({
    channel: 'bookmark:updatePath',
    schema: schemas.bookmark.updatePath,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      logger.debug('Updating saved path', { path_id: params.path_id });
      const service = getPathBookmarkService(services);
      if (!service) return BOOKMARK_SERVICE_UNAVAILABLE;
      return await service.updateSavedPath(params.path_id, {
        name: params.name,
        notes: params.notes,
      });
    },
  });

  logger.info('Bookmark handlers registered with factory');
}

/**
 * Reset the service instance (for testing)
 */
export function resetBookmarkService(): void {
  pathBookmarkService = null;
}
