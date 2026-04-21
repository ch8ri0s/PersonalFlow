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

import { useState, useCallback, useMemo, useRef } from 'react';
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
 * Shape of a TagService result we care about.
 */
interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * State setters injected into every operation. Captured once via a ref so
 * the operation factories don't need to be recreated on every render.
 */
interface OperationContext {
  setIsLoading: (value: boolean) => void;
  setError: (value: string | null) => void;
}

/**
 * Centralised try/catch/loading wrapper used by every tag operation.
 */
async function executeOperation<TServiceData, TReturn>(
  ctx: OperationContext,
  options: {
    call: () => Promise<ServiceResult<TServiceData>>;
    failureMessage: string;
    onSuccess: (data: TServiceData | undefined) => TReturn;
    onFailure: TReturn;
    logName: string;
    logContext: Record<string, unknown>;
  }
): Promise<TReturn> {
  ctx.setIsLoading(true);
  ctx.setError(null);
  try {
    const result = await options.call();
    if (!result.success) {
      ctx.setError(result.error || options.failureMessage);
      return options.onFailure;
    }
    return options.onSuccess(result.data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    ctx.setError(message);
    logger.error(`useTagOperations.${options.logName} failed`, {
      ...options.logContext,
      error: message,
    });
    return options.onFailure;
  } finally {
    ctx.setIsLoading(false);
  }
}

type TagOperationCallbacks = Omit<
  UseTagOperationsReturn,
  'isLoading' | 'error' | 'clearError'
>;

/**
 * CRUD operations: fetch, create, update, delete tags.
 */
function buildCrudOperations(ctx: OperationContext) {
  return {
    getTag: (id: EntityId) =>
      executeOperation(ctx, {
        call: () => TagService.getById(id),
        failureMessage: 'Failed to fetch tag',
        onSuccess: (data) => data ?? null,
        onFailure: null as Tag | null,
        logName: 'getTag',
        logContext: { id },
      }),
    getAllTags: (params?: ListQueryParams) =>
      executeOperation(ctx, {
        call: () => TagService.getAll(params),
        failureMessage: 'Failed to fetch tags',
        onSuccess: (data) => data ?? null,
        onFailure: null as PaginatedResult<Tag> | null,
        logName: 'getAllTags',
        logContext: { params },
      }),
    getPopularTags: (limit?: number) =>
      executeOperation(ctx, {
        call: () => TagService.getPopular(limit),
        failureMessage: 'Failed to fetch popular tags',
        onSuccess: (data) => data ?? [],
        onFailure: [] as Tag[],
        logName: 'getPopularTags',
        logContext: { limit },
      }),
    createTag: (data: CreateTagInput) =>
      executeOperation(ctx, {
        call: () => TagService.create(data),
        failureMessage: 'Failed to create tag',
        onSuccess: (created) => created ?? null,
        onFailure: null as Tag | null,
        logName: 'createTag',
        logContext: { data },
      }),
    updateTag: (id: EntityId, data: UpdateTagInput) =>
      executeOperation(ctx, {
        call: () => TagService.update(id, data),
        failureMessage: 'Failed to update tag',
        onSuccess: (updated) => updated ?? null,
        onFailure: null as Tag | null,
        logName: 'updateTag',
        logContext: { id, data },
      }),
    deleteTag: (id: EntityId) =>
      executeOperation(ctx, {
        call: () => TagService.delete(id),
        failureMessage: 'Failed to delete tag',
        onSuccess: () => true,
        onFailure: false,
        logName: 'deleteTag',
        logContext: { id },
      }),
  };
}

/**
 * Search + per-entity tag relations.
 */
function buildEntityTagOperations(ctx: OperationContext) {
  return {
    searchTags: (query: string, limit?: number) =>
      executeOperation(ctx, {
        call: () => TagService.search(query, limit),
        failureMessage: 'Search failed',
        onSuccess: (data) => data ?? [],
        onFailure: [] as Tag[],
        logName: 'searchTags',
        logContext: { query },
      }),
    addTagToEntity: (entityId: EntityId, tagId: EntityId) =>
      executeOperation(ctx, {
        call: () => TagService.addToEntity(entityId, tagId),
        failureMessage: 'Failed to add tag',
        onSuccess: () => true,
        onFailure: false,
        logName: 'addTagToEntity',
        logContext: { entityId, tagId },
      }),
    removeTagFromEntity: (entityId: EntityId, tagId: EntityId) =>
      executeOperation(ctx, {
        call: () => TagService.removeFromEntity(entityId, tagId),
        failureMessage: 'Failed to remove tag',
        onSuccess: () => true,
        onFailure: false,
        logName: 'removeTagFromEntity',
        logContext: { entityId, tagId },
      }),
    getEntityTags: (entityId: EntityId) =>
      executeOperation(ctx, {
        call: () => TagService.getForEntity(entityId),
        failureMessage: 'Failed to fetch entity tags',
        onSuccess: (data) => data ?? [],
        onFailure: [] as Tag[],
        logName: 'getEntityTags',
        logContext: { entityId },
      }),
  };
}

/**
 * Higher-level analytics + management operations.
 */
function buildAnalyticsOperations(ctx: OperationContext) {
  return {
    getClusters: (params?: { entityType?: string; minClusterSize?: number }) =>
      executeOperation(ctx, {
        call: () => TagService.getClusters(params),
        failureMessage: 'Failed to get tag clusters',
        onSuccess: (data) => data ?? [],
        onFailure: [] as TagCluster[],
        logName: 'getClusters',
        logContext: { params },
      }),
    getRecommendations: (entityId: EntityId) =>
      executeOperation(ctx, {
        call: () => TagService.getRecommendations(entityId),
        failureMessage: 'Failed to get recommendations',
        onSuccess: (data) => data ?? [],
        onFailure: [] as TagRecommendation[],
        logName: 'getRecommendations',
        logContext: { entityId },
      }),
    mergeTags: (primaryTagId: EntityId, duplicateTagIds: EntityId[]) =>
      executeOperation(ctx, {
        call: () => TagService.merge(primaryTagId, duplicateTagIds),
        failureMessage: 'Tag merge failed',
        onSuccess: (data) => data ?? null,
        onFailure: null as { merged: number } | null,
        logName: 'mergeTags',
        logContext: { primaryTagId, duplicateTagIds },
      }),
  };
}

/**
 * Composes the three operation groups into the public callback surface.
 */
function buildTagOperations(ctx: OperationContext): TagOperationCallbacks {
  return {
    ...buildCrudOperations(ctx),
    ...buildEntityTagOperations(ctx),
    ...buildAnalyticsOperations(ctx),
  };
}

/**
 * Hook for tag operations with loading state management.
 */
export function useTagOperations(): UseTagOperationsReturn {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Stable context: setters from useState are guaranteed identity-stable,
  // but route through a ref so buildTagOperations sees one captured object.
  const ctxRef = useRef<OperationContext>({ setIsLoading, setError });
  ctxRef.current.setIsLoading = setIsLoading;
  ctxRef.current.setError = setError;

  const operations = useMemo(() => buildTagOperations(ctxRef.current), []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return { isLoading, error, clearError, ...operations };
}

export default useTagOperations;
