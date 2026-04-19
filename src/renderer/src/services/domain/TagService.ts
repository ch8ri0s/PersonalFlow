// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag Service
 *
 * Domain service for tag operations. Delegates to the typed IPC client
 * for compile-time channel safety and automatic case transformation.
 *
 * Usage:
 *   import { TagService } from '@/services/domain';
 *   const result = await TagService.getAll();
 */

import type {
  ServiceResult,
  Tag,
  CreateTagInput,
  UpdateTagInput,
  ListQueryParams,
  PaginatedResult,
  EntityId,
} from './types';
import { tagClient } from '../../ipc/clients';
import { extractErrorMessage, extractItems, extractTotal } from './utils';
import { logger } from '../../utils/logger';

/**
 * Tag cluster from clustering analysis
 */
export interface TagCluster {
  clusterId: string;
  name: string;
  tags: Tag[];
  entityCount: number;
  score: number;
}

/**
 * Tag recommendation
 */
export interface TagRecommendation {
  tag: Tag;
  confidence: number;
  reason: string;
}

/**
 * Tag Service - Singleton
 *
 * Provides all tag-related operations through a centralized service layer.
 * All methods return ServiceResult<T> for consistent error handling.
 */
export const TagService = {
  /**
   * Get a tag by ID
   */
  async getById(id: EntityId): Promise<ServiceResult<Tag>> {
    try {
      return await tagClient.getById(id);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.getById failed', { id, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Get all tags with optional filtering and pagination
   */
  async getAll(
    params?: ListQueryParams
  ): Promise<ServiceResult<PaginatedResult<Tag>>> {
    try {
      const response = await tagClient.getAll(params);

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch tags',
        };
      }

      const items = extractItems<Tag>(response.data);
      const total = extractTotal(response.data, items);
      const limit = params?.limit ?? 100;
      const offset = params?.offset ?? 0;

      return {
        success: true,
        data: {
          items,
          total,
          hasMore: offset + items.length < total,
          limit,
          offset,
        },
      };
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.getAll failed', { params, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * List popular tags
   */
  async getPopular(limit?: number): Promise<ServiceResult<Tag[]>> {
    try {
      return await tagClient.getPopular(limit);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.getPopular failed', { limit, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Create a new tag
   */
  async create(data: CreateTagInput): Promise<ServiceResult<Tag>> {
    try {
      // tagClient handles camelCase → snake_case transformation automatically
      return await tagClient.create(data);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.create failed', { data, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Update an existing tag
   */
  async update(
    id: EntityId,
    data: UpdateTagInput
  ): Promise<ServiceResult<Tag>> {
    try {
      // tagClient handles camelCase → snake_case transformation automatically
      return await tagClient.update({ id, data });
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.update failed', { id, data, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Delete a tag
   */
  async delete(id: EntityId): Promise<ServiceResult<void>> {
    try {
      return await tagClient.delete(id);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.delete failed', { id, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Search tags by name
   */
  async search(query: string, limit?: number): Promise<ServiceResult<Tag[]>> {
    try {
      return await tagClient.search({ query, limit });
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.search failed', { query, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Add a tag to an entity
   */
  async addToEntity(
    entityId: EntityId,
    tagId: EntityId
  ): Promise<ServiceResult<void>> {
    try {
      return await tagClient.addToEntity({ entityId, tagId });
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.addToEntity failed', {
        entityId,
        tagId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Remove a tag from an entity
   */
  async removeFromEntity(
    entityId: EntityId,
    tagId: EntityId
  ): Promise<ServiceResult<void>> {
    try {
      return await tagClient.removeFromEntity({ entityId, tagId });
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.removeFromEntity failed', {
        entityId,
        tagId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Get tags for an entity
   */
  async getForEntity(entityId: EntityId): Promise<ServiceResult<Tag[]>> {
    try {
      return await tagClient.getForEntity(entityId);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.getForEntity failed', {
        entityId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Get tag clusters for analysis
   */
  async getClusters(params?: {
    entityType?: string;
    minClusterSize?: number;
  }): Promise<ServiceResult<TagCluster[]>> {
    try {
      return await tagClient.getClusters(params);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.getClusters failed', { params, error: message });
      return { success: false, error: message };
    }
  },

  /**
   * Get tag recommendations for an entity
   */
  async getRecommendations(
    entityId: EntityId
  ): Promise<ServiceResult<TagRecommendation[]>> {
    try {
      return await tagClient.getRecommendations(entityId);
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.getRecommendations failed', {
        entityId,
        error: message,
      });
      return { success: false, error: message };
    }
  },

  /**
   * Merge duplicate tags
   */
  async merge(
    primaryTagId: EntityId,
    duplicateTagIds: EntityId[]
  ): Promise<ServiceResult<{ merged: number }>> {
    try {
      return await tagClient.merge({ primaryTagId, duplicateTagIds });
    } catch (error) {
      const message = extractErrorMessage(error);
      logger.error('TagService.merge failed', {
        primaryTagId,
        duplicateTagIds,
        error: message,
      });
      return { success: false, error: message };
    }
  },
};

export default TagService;
