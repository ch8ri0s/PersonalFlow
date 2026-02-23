// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag Service
 *
 * Domain service for tag operations. Centralizes all window.kg calls
 * related to tags, providing type-safe methods with consistent error handling.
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
import {
  ensureKgApiAvailable,
  apiUnavailableResult,
  extractErrorMessage,
  deepTransformKeysToSnake,
  extractItems,
  extractTotal,
} from './utils';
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Tag>();
    }

    try {
      const response = await window.kg.entity.get({ id });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch tag',
        };
      }

      return {
        success: true,
        data: response.data as Tag,
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<PaginatedResult<Tag>>();
    }

    try {
      const response = await window.kg.entity.getByType({
        type: 'Tag',
        filters: params?.filters,
        sort: params?.sort,
        limit: params?.limit ?? 100,
        offset: params?.offset ?? 0,
      });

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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Tag[]>();
    }

    try {
      const response = await window.kg.invoke('tag:list', {
        sort_by: 'usage_count',
        order: 'desc',
        limit: limit ?? 20,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch popular tags',
        };
      }

      return {
        success: true,
        data: response.data as Tag[],
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Tag>();
    }

    try {
      // Transform camelCase to snake_case for backend
      const backendData = deepTransformKeysToSnake(data);

      const response = await window.kg.entity.create({
        type: 'Tag',
        data: backendData,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to create tag',
        };
      }

      return {
        success: true,
        data: response.data as Tag,
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Tag>();
    }

    try {
      // Transform camelCase to snake_case for backend
      const backendData = deepTransformKeysToSnake(data);

      const response = await window.kg.entity.update({
        id,
        updates: backendData,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to update tag',
        };
      }

      return {
        success: true,
        data: response.data as Tag,
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<void>();
    }

    try {
      const response = await window.kg.entity.delete({ id });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to delete tag',
        };
      }

      return { success: true };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Tag[]>();
    }

    try {
      const response = await window.kg.search.fullText(query, ['Tag']);

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Search failed',
        };
      }

      let results = response.data as Tag[];
      if (limit && results.length > limit) {
        results = results.slice(0, limit);
      }

      return {
        success: true,
        data: results,
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<void>();
    }

    try {
      const response = await window.kg.relation.create({
        from: entityId,
        to: tagId,
        type: 'tagged_with',
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to add tag',
        };
      }

      return { success: true };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<void>();
    }

    try {
      // Find the relation first
      const findResult = await window.kg.relation.findRelations({
        fromEntityId: entityId,
        relationType: 'tagged_with',
      });

      if (!findResult.success) {
        return {
          success: false,
          error: findResult.error || 'Failed to find tag relation',
        };
      }

      // Find the specific relation to this tag
      const relations = findResult.data as Array<{
        id: string;
        to_entity_id: string;
      }>;
      const relation = relations.find((r) => r.to_entity_id === tagId);

      if (!relation) {
        return {
          success: false,
          error: 'Tag relation not found',
        };
      }

      // Delete the relation
      const deleteResult = await window.kg.relation.delete(relation.id);

      if (!deleteResult.success) {
        return {
          success: false,
          error: deleteResult.error || 'Failed to remove tag',
        };
      }

      return { success: true };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<Tag[]>();
    }

    try {
      const response = await window.kg.relation.traverse(entityId, {
        depth: 1,
        relation_type: 'tagged_with',
        direction: 'outgoing',
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to fetch entity tags',
        };
      }

      return {
        success: true,
        data: response.data as Tag[],
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<TagCluster[]>();
    }

    try {
      const response = await window.kg.invoke('tag:getClusters', {
        entity_type: params?.entityType,
        min_cluster_size: params?.minClusterSize ?? 2,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to get tag clusters',
        };
      }

      return {
        success: true,
        data: response.data as TagCluster[],
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<TagRecommendation[]>();
    }

    try {
      const response = await window.kg.invoke('tag:getRecommendations', {
        entity_id: entityId,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Failed to get tag recommendations',
        };
      }

      return {
        success: true,
        data: response.data as TagRecommendation[],
      };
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
    if (!ensureKgApiAvailable()) {
      return apiUnavailableResult<{ merged: number }>();
    }

    try {
      const response = await window.kg.invoke('tag:merge', {
        primary_tag_id: primaryTagId,
        duplicate_tag_ids: duplicateTagIds,
      });

      if (!response.success) {
        return {
          success: false,
          error: response.error || 'Tag merge failed',
        };
      }

      return {
        success: true,
        data: {
          merged: response.data?.merged || duplicateTagIds.length,
        },
      };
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
