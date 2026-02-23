// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag IPC Operations
 *
 * Type definitions for all tag-related IPC operations.
 * These types ensure compile-time safety for IPC calls.
 *
 * Usage with IPC Client Factory:
 *   import { createIPCClient } from '../createIPCClient';
 *   import type { TagOperations } from './tagOperations';
 *
 *   const tagClient = createIPCClient<TagOperations>('tag');
 *   const result = await tagClient.getById('uuid');
 */

import type { ServiceResult } from '../createIPCClient';
import type {
  Tag,
  CreateTagInput,
  UpdateTagInput,
  PaginatedResult,
  ListQueryParams,
} from '../../services/domain/types';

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
 * Tag operations available through IPC.
 * Each method corresponds to an IPC channel: tag:${methodName}
 */
export interface TagOperations {
  /**
   * Get a tag by ID
   * Channel: tag:getById
   */
  getById: (id: string) => Promise<ServiceResult<Tag>>;

  /**
   * Get all tags with optional pagination and filtering
   * Channel: tag:getAll
   */
  getAll: (
    params?: ListQueryParams
  ) => Promise<ServiceResult<PaginatedResult<Tag>>>;

  /**
   * Get popular tags
   * Channel: tag:getPopular
   */
  getPopular: (limit?: number) => Promise<ServiceResult<Tag[]>>;

  /**
   * Create a new tag
   * Channel: tag:create
   */
  create: (data: CreateTagInput) => Promise<ServiceResult<Tag>>;

  /**
   * Update an existing tag
   * Channel: tag:update
   */
  update: (params: {
    id: string;
    data: UpdateTagInput;
  }) => Promise<ServiceResult<Tag>>;

  /**
   * Delete a tag
   * Channel: tag:delete
   */
  delete: (id: string) => Promise<ServiceResult<void>>;

  /**
   * Search tags by name
   * Channel: tag:search
   */
  search: (params: {
    query: string;
    limit?: number;
  }) => Promise<ServiceResult<Tag[]>>;

  /**
   * Add a tag to an entity
   * Channel: tag:addToEntity
   */
  addToEntity: (params: {
    entityId: string;
    tagId: string;
  }) => Promise<ServiceResult<void>>;

  /**
   * Remove a tag from an entity
   * Channel: tag:removeFromEntity
   */
  removeFromEntity: (params: {
    entityId: string;
    tagId: string;
  }) => Promise<ServiceResult<void>>;

  /**
   * Get tags for an entity
   * Channel: tag:getForEntity
   */
  getForEntity: (entityId: string) => Promise<ServiceResult<Tag[]>>;

  /**
   * Get tag clusters for analysis
   * Channel: tag:getClusters
   */
  getClusters: (params?: {
    entityType?: string;
    minClusterSize?: number;
  }) => Promise<ServiceResult<TagCluster[]>>;

  /**
   * Get tag recommendations for an entity
   * Channel: tag:getRecommendations
   */
  getRecommendations: (
    entityId: string
  ) => Promise<ServiceResult<TagRecommendation[]>>;

  /**
   * Merge duplicate tags
   * Channel: tag:merge
   */
  merge: (params: {
    primaryTagId: string;
    duplicateTagIds: string[];
  }) => Promise<ServiceResult<{ merged: number }>>;

  /**
   * List tags (legacy method name)
   * Channel: tag:list
   */
  list: (params?: {
    sort_by?: string;
    order?: 'asc' | 'desc';
    limit?: number;
  }) => Promise<ServiceResult<Tag[]>>;
}

/**
 * Extended tag operations that use the entity API directly
 * These map to window.kg.entity.* methods
 */
export interface TagEntityOperations {
  /**
   * Get a tag entity by ID
   * Uses: window.kg.entity.get
   */
  get: (params: { id: string }) => Promise<ServiceResult<Tag>>;

  /**
   * Create a tag entity
   * Uses: window.kg.entity.create
   */
  create: (params: {
    type: 'Tag';
    data: CreateTagInput;
  }) => Promise<ServiceResult<Tag>>;

  /**
   * Update a tag entity
   * Uses: window.kg.entity.update
   */
  update: (params: {
    id: string;
    updates: UpdateTagInput;
  }) => Promise<ServiceResult<Tag>>;

  /**
   * Delete a tag entity
   * Uses: window.kg.entity.delete
   */
  delete: (params: { id: string }) => Promise<ServiceResult<void>>;

  /**
   * Get tags by type with filtering
   * Uses: window.kg.entity.getByType
   */
  getByType: (params: {
    type: 'Tag';
    filters?: Record<string, unknown>;
    sort?: { field: string; direction: 'asc' | 'desc' }[];
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<{ entities: Tag[]; total: number }>>;
}
