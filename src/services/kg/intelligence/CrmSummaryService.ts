// SPDX-License-Identifier: EUPL-1.2
/**
 * CrmSummaryService (Story 70.2) — the whole-graph metrics behind the
 * `crm-summary` agent tool, read through `CrmSummaryRepository` so the tool
 * runs no SQL and reaches no database handle.
 *
 * A failing read is a failure result carrying the error message, never a 0:
 * a zero count reads as a healthy base.
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  CrmSummaryRepository,
  CrmSummaryTagCount,
} from '../../../repositories/CrmSummaryRepository';

/** The reads this service needs (the repository, or a test double). */
export type CrmSummaryReader = Pick<
  CrmSummaryRepository,
  | 'getRelationshipCount'
  | 'getOrphanCount'
  | 'getMissingInfoCount'
  | 'getTopTags'
>;

/** The SQL-backed part of the `crm-summary` result, in its wire keys. */
export interface CrmSummaryCounts {
  total_relationships: number;
  orphan_contacts: number;
  contacts_missing_info: number;
  top_tags: CrmSummaryTagCount[];
}

export class CrmSummaryService {
  constructor(private readonly reader: CrmSummaryReader) {}

  getCrmSummaryCounts(): ServiceResult<CrmSummaryCounts> {
    try {
      return {
        success: true,
        data: {
          total_relationships: this.reader.getRelationshipCount(),
          orphan_contacts: this.reader.getOrphanCount(),
          contacts_missing_info: this.reader.getMissingInfoCount(),
          top_tags: this.reader.getTopTags(),
        },
      };
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to read CRM summary counts',
      };
    }
  }
}
