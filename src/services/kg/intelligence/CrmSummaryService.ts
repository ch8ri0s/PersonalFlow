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
import { yieldToEventLoop } from '../../../utils/yieldToEventLoop';
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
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

  /**
   * Story 72.5: with an agent scope, every count leaves out out-of-scope
   * entities and relations.
   *
   * Story 70.4: the four whole-graph statements run one at a time with an
   * event-loop turn between them, so the agent call never holds main for
   * all four at once. Each statement runs to completion; the counts can
   * therefore come from consecutive states of the graph.
   */
  async getCrmSummaryCounts(
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<CrmSummaryCounts>> {
    try {
      const total_relationships = this.reader.getRelationshipCount(agent_scope);
      await yieldToEventLoop();
      const orphan_contacts = this.reader.getOrphanCount(agent_scope);
      await yieldToEventLoop();
      const contacts_missing_info =
        this.reader.getMissingInfoCount(agent_scope);
      await yieldToEventLoop();
      const top_tags = this.reader.getTopTags(agent_scope);
      return {
        success: true,
        data: {
          total_relationships,
          orphan_contacts,
          contacts_missing_info,
          top_tags,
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
