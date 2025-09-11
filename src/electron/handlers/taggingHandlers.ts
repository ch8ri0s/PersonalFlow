import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/services';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
// import { TaggingService } from '../../services/tagging/TaggingService';

/**
 * Register tagging-related IPC handlers
 * 
 * Handles:
 * - Tag CRUD operations
 * - Contact tagging
 * - Company tagging
 * - Auto-tagging
 * - Tag clustering and analysis
 */
export function registerTaggingHandlers(ipcMain: IpcMain, services: Services): void {
  const taggingService = services.taggingService;

  if (!taggingService) {
    logger.warn('TaggingService not available, skipping handler registration');
    return;
  }

  // =================== Tag Management ===================

  /**
   * Create a new tag
   */
  ipcMain.handle('tag:create', async (_event, data: {
    name: string;
    category?: string;
    color?: string;
    description?: string;
  }) => {
    try {
      logger.info('Creating tag', { name: data.name, category: data.category });
      const result = await taggingService.createTag(data);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Tag created successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to create tag'),
          IpcErrorCode.INTERNAL_ERROR,
          'tag:create'
        );
      }
    } catch (error) {
      logger.error('Failed to create tag', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'tag:create');
    }
  });

  /**
   * Get tag by ID with statistics
   */
  ipcMain.handle('tag:get', async (_event, tagId: string) => {
    try {
      const result = await taggingService.getTag(tagId);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Tag not found'),
          IpcErrorCode.NOT_FOUND,
          'tag:get'
        );
      }
    } catch (error) {
      logger.error('Failed to get tag', { error, tagId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'tag:get');
    }
  });

  /**
   * Update tag
   */
  ipcMain.handle('tag:update', async (_event, tagId: string, updates: any) => {
    try {
      logger.info('Updating tag', { tagId });
      const result = await taggingService.updateTag(tagId, updates);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Tag updated successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to update tag'),
          IpcErrorCode.INTERNAL_ERROR,
          'tag:update'
        );
      }
    } catch (error) {
      logger.error('Failed to update tag', { error, tagId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'tag:update');
    }
  });

  /**
   * Delete tag
   */
  ipcMain.handle('tag:delete', async (_event, tagId: string) => {
    try {
      logger.info('Deleting tag', { tagId });
      const result = await taggingService.deleteTag(tagId);
      
      if (result.success) {
        return createSuccessResult(null, 'Tag deleted successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to delete tag'),
          IpcErrorCode.INTERNAL_ERROR,
          'tag:delete'
        );
      }
    } catch (error) {
      logger.error('Failed to delete tag', { error, tagId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'tag:delete');
    }
  });

  /**
   * List all tags with optional filters
   */
  ipcMain.handle('tag:list', async (_event, filters?: {
    category?: string;
    search?: string;
    includeSystem?: boolean;
  }) => {
    try {
      const result = await taggingService.listTags(filters);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to list tags'),
          IpcErrorCode.INTERNAL_ERROR,
          'tag:list'
        );
      }
    } catch (error) {
      logger.error('Failed to list tags', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'tag:list');
    }
  });

  // =================== Contact Tagging ===================

  /**
   * Add tags to a contact
   */
  ipcMain.handle('contact:addTags', async (_event, contactId: string, tagIds: string[], options?: {
    confidence?: number;
    source?: string;
  }) => {
    try {
      logger.info('Adding tags to contact', { contactId, tagCount: tagIds.length });
      const result = await taggingService.addContactTags(contactId, tagIds, options);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Tags added successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to add tags'),
          IpcErrorCode.INTERNAL_ERROR,
          'contact:addTags'
        );
      }
    } catch (error) {
      logger.error('Failed to add contact tags', { error, contactId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'contact:addTags');
    }
  });

  /**
   * Remove tags from a contact
   */
  ipcMain.handle('contact:removeTags', async (_event, contactId: string, tagIds: string[]) => {
    try {
      logger.info('Removing tags from contact', { contactId, tagCount: tagIds.length });
      const result = await taggingService.removeContactTags(contactId, tagIds);
      
      if (result.success) {
        return createSuccessResult(null, 'Tags removed successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to remove tags'),
          IpcErrorCode.INTERNAL_ERROR,
          'contact:removeTags'
        );
      }
    } catch (error) {
      logger.error('Failed to remove contact tags', { error, contactId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'contact:removeTags');
    }
  });

  /**
   * Get all tags for a contact
   */
  ipcMain.handle('contact:getTags', async (_event, contactId: string) => {
    try {
      const result = await taggingService.getContactTags(contactId);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get contact tags'),
          IpcErrorCode.INTERNAL_ERROR,
          'contact:getTags'
        );
      }
    } catch (error) {
      logger.error('Failed to get contact tags', { error, contactId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'contact:getTags');
    }
  });

  // =================== Company Tagging ===================

  /**
   * Add tags to a company
   */
  ipcMain.handle('company:addTags', async (_event, companyId: string, tagIds: string[], options?: {
    confidence?: number;
    source?: string;
  }) => {
    try {
      logger.info('Adding tags to company', { companyId, tagCount: tagIds.length });
      const result = await taggingService.addCompanyTags(companyId, tagIds, options);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Tags added successfully');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to add tags'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:addTags'
        );
      }
    } catch (error) {
      logger.error('Failed to add company tags', { error, companyId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:addTags');
    }
  });

  /**
   * Get all tags for a company
   */
  ipcMain.handle('company:getTags', async (_event, companyId: string) => {
    try {
      const result = await taggingService.getCompanyTags(companyId);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get company tags'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:getTags'
        );
      }
    } catch (error) {
      logger.error('Failed to get company tags', { error, companyId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:getTags');
    }
  });

  // =================== Auto-Tagging & Intelligence ===================

  /**
   * Auto-tag a contact based on various signals
   */
  ipcMain.handle('contact:autoTag', async (_event, contactId: string) => {
    try {
      logger.info('Auto-tagging contact', { contactId });
      const result = await taggingService.autoTagContact(contactId);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Auto-tagging completed');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to auto-tag contact'),
          IpcErrorCode.INTERNAL_ERROR,
          'contact:autoTag'
        );
      }
    } catch (error) {
      logger.error('Failed to auto-tag contact', { error, contactId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'contact:autoTag');
    }
  });

  /**
   * Auto-tag all contacts in a company
   */
  ipcMain.handle('company:autoTagContacts', async (_event, companyId: string) => {
    try {
      logger.info('Auto-tagging company contacts', { companyId });
      const result = await taggingService.autoTagCompanyContacts(companyId);
      
      if (result.success) {
        return createSuccessResult(result.data, 'Company contacts auto-tagged');
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to auto-tag company contacts'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:autoTagContacts'
        );
      }
    } catch (error) {
      logger.error('Failed to auto-tag company contacts', { error, companyId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:autoTagContacts');
    }
  });

  // =================== Clustering & Analysis ===================

  /**
   * Get tag clusters for visualization
   */
  ipcMain.handle('tag:getClusters', async (_event, options?: {
    minClusterSize?: number;
    categories?: string[];
  }) => {
    try {
      logger.info('Getting tag clusters', options);
      const result = await taggingService.getTagClusters(options);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get tag clusters'),
          IpcErrorCode.INTERNAL_ERROR,
          'tag:getClusters'
        );
      }
    } catch (error) {
      logger.error('Failed to get tag clusters', { error });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'tag:getClusters');
    }
  });

  /**
   * Get company contact clusters
   */
  ipcMain.handle('company:getContactClusters', async (_event, companyId: string) => {
    try {
      logger.info('Getting company contact clusters', { companyId });
      const result = await taggingService.getCompanyContactClusters(companyId);
      
      if (result.success) {
        return createSuccessResult(result.data);
      } else {
        return createErrorResult(
          new Error(result.error || 'Failed to get company contact clusters'),
          IpcErrorCode.INTERNAL_ERROR,
          'company:getContactClusters'
        );
      }
    } catch (error) {
      logger.error('Failed to get company contact clusters', { error, companyId });
      return createErrorResult(error as Error, IpcErrorCode.INTERNAL_ERROR, 'company:getContactClusters');
    }
  });

  logger.info('Tagging handlers registered successfully');
}

export default registerTaggingHandlers;