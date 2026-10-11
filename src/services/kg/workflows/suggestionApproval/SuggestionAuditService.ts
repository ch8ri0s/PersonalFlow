// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestion audit + counts sub-service — passes through to the repo
 * for `getCountByStatus` and `getAuditHistory`, with the counts
 * post-processed into a `SuggestionCounts` shape (adding `total`).
 *
 * Phase 2.9 split.
 */

import type { AISuggestionRepository } from '../../../../repositories/AISuggestionRepository';
import { safeExecute } from '../../../../utils/modernErrorHandling';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { SuggestionCounts } from './SuggestionApproval.types';

const SERVICE_NAME = 'SuggestionApprovalService';

export class SuggestionAuditService {
  constructor(private readonly suggestionRepo: AISuggestionRepository) {}

  /**
   * Get suggestion counts by status
   */
  async getSuggestionCounts(): Promise<ServiceResult<SuggestionCounts>> {
    return safeExecute(
      async () => {
        const counts = await this.suggestionRepo.getCountByStatus();
        return {
          ...counts,
          total:
            counts.pending +
            counts.approved +
            counts.dismissed +
            counts.deferred,
        };
      },
      {
        service: SERVICE_NAME,
        operation: 'getSuggestionCounts',
      }
    );
  }

  /**
   * Get audit history for a suggestion
   */
  async getAuditHistory(suggestionId: string): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        return this.suggestionRepo.getAuditHistory(suggestionId);
      },
      {
        service: SERVICE_NAME,
        operation: 'getAuditHistory',
      }
    );
  }
}
