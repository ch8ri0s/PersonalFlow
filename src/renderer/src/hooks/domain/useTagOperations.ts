// SPDX-License-Identifier: EUPL-1.2
/**
 * useTagOperations Hook
 *
 * React hook for tag operations. Provides a convenient interface
 * for components to interact with the TagService while managing
 * loading states, errors, and React lifecycle.
 *
 * Usage:
 *   const { getTags, createTag, addTagToEntity, isLoading } = useTagOperations();
 *   const tags = await getTags();
 */

import { useState, useCallback } from 'react';
import { TagService } from '../../services/domain';
import type {
  Tag,
  CreateTagInput,
  UpdateTagInput,
  ListQueryParams,
  PaginatedResult,
  EntityId,
} from '../../services/domain/types';
import type {
  TagCluster,
  TagRecommendation,
} from '../../services/domain/TagService';
import { logger } from '../../utils/logger';

export interface UseTagOperationsReturn {
  // State
  isLoading: boolean;
  error: string | null;

  // CRUD Operations
  getTag: (id: EntityId) => Promise<Tag | null>;
  getAllTags: (
    params?: ListQueryParams
  ) => Promise<PaginatedResult<Tag> | null>;
  getPopularTags: (limit?: number) => Promise<Tag[]>;
  createTag: (data: CreateTagInput) => Promise<Tag | null>;
  updateTag: (id: EntityId, data: UpdateTagInput) => Promise<Tag | null>;
  deleteTag: (id: EntityId) => Promise<boolean>;

  // Search
  searchTags: (query: string, limit?: number) => Promise<Tag[]>;

  // Entity Tag Management
  addTagToEntity: (entityId: EntityId, tagId: EntityId) => Promise<boolean>;
  removeTagFromEntity: (
    entityId: EntityId,
    tagId: EntityId
  ) => Promise<boolean>;
  getEntityTags: (entityId: EntityId) => Promise<Tag[]>;

  // Analysis
  getClusters: (params?: {
    entityType?: string;
    minClusterSize?: number;
  }) => Promise<TagCluster[]>;
  getRecommendations: (entityId: EntityId) => Promise<TagRecommendation[]>;

  // Management
  mergeTags: (
    primaryTagId: EntityId,
    duplicateTagIds: EntityId[]
  ) => Promise<{ merged: number } | null>;

  // Utility
  clearError: () => void;
}

/**
 * Hook for tag operations with loading state management
 */
export function useTagOperations(): UseTagOperationsReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  // CRUD Operations
  const getTag = useCallback(async (id: EntityId): Promise<Tag | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await TagService.getById(id);
      if (!result.success) {
        setError(result.error || 'Failed to fetch tag');
        return null;
      }
      return result.data || null;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      logger.error('useTagOperations.getTag failed', { id, error: message });
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const getAllTags = useCallback(
    async (params?: ListQueryParams): Promise<PaginatedResult<Tag> | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.getAll(params);
        if (!result.success) {
          setError(result.error || 'Failed to fetch tags');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.getAllTags failed', {
          params,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const getPopularTags = useCallback(async (limit?: number): Promise<Tag[]> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await TagService.getPopular(limit);
      if (!result.success) {
        setError(result.error || 'Failed to fetch popular tags');
        return [];
      }
      return result.data || [];
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      logger.error('useTagOperations.getPopularTags failed', {
        limit,
        error: message,
      });
      return [];
    } finally {
      setIsLoading(false);
    }
  }, []);

  const createTag = useCallback(
    async (data: CreateTagInput): Promise<Tag | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.create(data);
        if (!result.success) {
          setError(result.error || 'Failed to create tag');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.createTag failed', {
          data,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const updateTag = useCallback(
    async (id: EntityId, data: UpdateTagInput): Promise<Tag | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.update(id, data);
        if (!result.success) {
          setError(result.error || 'Failed to update tag');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.updateTag failed', {
          id,
          data,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const deleteTag = useCallback(async (id: EntityId): Promise<boolean> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await TagService.delete(id);
      if (!result.success) {
        setError(result.error || 'Failed to delete tag');
        return false;
      }
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      logger.error('useTagOperations.deleteTag failed', { id, error: message });
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Search
  const searchTags = useCallback(
    async (query: string, limit?: number): Promise<Tag[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.search(query, limit);
        if (!result.success) {
          setError(result.error || 'Search failed');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.searchTags failed', {
          query,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Entity Tag Management
  const addTagToEntity = useCallback(
    async (entityId: EntityId, tagId: EntityId): Promise<boolean> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.addToEntity(entityId, tagId);
        if (!result.success) {
          setError(result.error || 'Failed to add tag');
          return false;
        }
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.addTagToEntity failed', {
          entityId,
          tagId,
          error: message,
        });
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const removeTagFromEntity = useCallback(
    async (entityId: EntityId, tagId: EntityId): Promise<boolean> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.removeFromEntity(entityId, tagId);
        if (!result.success) {
          setError(result.error || 'Failed to remove tag');
          return false;
        }
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.removeTagFromEntity failed', {
          entityId,
          tagId,
          error: message,
        });
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const getEntityTags = useCallback(
    async (entityId: EntityId): Promise<Tag[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.getForEntity(entityId);
        if (!result.success) {
          setError(result.error || 'Failed to fetch entity tags');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.getEntityTags failed', {
          entityId,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Analysis
  const getClusters = useCallback(
    async (params?: {
      entityType?: string;
      minClusterSize?: number;
    }): Promise<TagCluster[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.getClusters(params);
        if (!result.success) {
          setError(result.error || 'Failed to get tag clusters');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.getClusters failed', {
          params,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const getRecommendations = useCallback(
    async (entityId: EntityId): Promise<TagRecommendation[]> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.getRecommendations(entityId);
        if (!result.success) {
          setError(result.error || 'Failed to get recommendations');
          return [];
        }
        return result.data || [];
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.getRecommendations failed', {
          entityId,
          error: message,
        });
        return [];
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Management
  const mergeTags = useCallback(
    async (
      primaryTagId: EntityId,
      duplicateTagIds: EntityId[]
    ): Promise<{ merged: number } | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await TagService.merge(primaryTagId, duplicateTagIds);
        if (!result.success) {
          setError(result.error || 'Tag merge failed');
          return null;
        }
        return result.data || null;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        logger.error('useTagOperations.mergeTags failed', {
          primaryTagId,
          duplicateTagIds,
          error: message,
        });
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return {
    isLoading,
    error,
    getTag,
    getAllTags,
    getPopularTags,
    createTag,
    updateTag,
    deleteTag,
    searchTags,
    addTagToEntity,
    removeTagFromEntity,
    getEntityTags,
    getClusters,
    getRecommendations,
    mergeTags,
    clearError,
  };
}

export default useTagOperations;
