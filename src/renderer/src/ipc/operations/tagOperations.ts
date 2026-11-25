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
 *   const result = await tagClient.search({ query: 'vip' });
 */

import type { ServiceResult } from '../createIPCClient';
import type {
  Tag,
  CreateTagInput,
  UpdateTagInput,
} from '../../services/domain/types';

/**
 * Tag operations available through IPC.
 * Each method corresponds to an IPC channel: tag:${methodName}. Only the
 * channels the renderer calls and the main process serves (tagHandlers.ts)
 * are declared (DW-292).
 */
export interface TagOperations {
  /**
   * Search tags by name
   * Channel: tag:search
   */
  search: (params: {
    query: string;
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
