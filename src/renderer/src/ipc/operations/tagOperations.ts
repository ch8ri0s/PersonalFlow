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
import type { Tag } from '../../services/domain/types';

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
