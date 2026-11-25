// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag Service
 *
 * Domain service for tag operations. Delegates to the typed IPC client
 * for compile-time channel safety and automatic case transformation.
 * Only operations the main process serves are exposed (DW-292).
 *
 * Usage:
 *   import { TagService } from '@/services/domain';
 *   const result = await TagService.search('vip');
 */

import type { ServiceResult, Tag } from './types';
import { tagClient } from '../../ipc/clients';
import { extractErrorMessage } from './utils';
import { logger } from '../../utils/logger';

/**
 * Tag Service - Singleton
 *
 * All methods return ServiceResult<T> for consistent error handling.
 */
export const TagService = {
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
};

export default TagService;
