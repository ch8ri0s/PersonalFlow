// SPDX-License-Identifier: EUPL-1.2
/**
 * crm-summary tool — Dashboard overview of PersonalFLOW CRM health.
 * Story 32.4. Story 70.2: the SQL moved behind `CrmSummaryService`.
 */

import { CRM_SUMMARY } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import { textResponse, errorResponse } from '../../../utils';

export function createCrmSummaryHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof CRM_SUMMARY> {
  return async (_args, { scope }) => {
    try {
      const reads = services.agentReadService;
      // `total` is the full match count (a separate COUNT), so a 1-row
      // page is enough for the two totals.
      const [contactsResult, companiesResult, recentResult] = await Promise.all(
        [
          reads.queryEntities(scope, { type: 'Contact' }, { limit: 1 }),
          reads.queryEntities(scope, { type: 'Company' }, { limit: 1 }),
          reads.queryEntities(
            scope,
            { type: 'Contact' },
            { limit: 5, order_by: 'created_at', order_direction: 'DESC' }
          ),
        ]
      );

      const failed = [contactsResult, companiesResult, recentResult].find(
        (result) => !result.success || !result.data
      );
      if (failed) {
        return errorResponse(
          `Error: ${failed.error || 'Failed to query entities'}`
        );
      }

      // Whole-graph counts (relations, orphans, missing info, top tags) come
      // from the service: a failed read is an error response, never a 0.
      // Story 72.5: every figure leaves out out-of-scope records.
      const counts = await reads.getCrmSummaryCounts(scope);
      if (!counts.success || !counts.data) {
        return errorResponse(
          `Error: ${counts.error || 'Failed to generate summary'}`
        );
      }

      const totalContacts = contactsResult.data?.total ?? 0;
      const totalCompanies = companiesResult.data?.total ?? 0;
      const recentContacts = (recentResult.data?.entities ?? []).map((e) => ({
        id: e.id,
        first_name: e.properties?.first_name || '',
        last_name: e.properties?.last_name || '',
        created_at: e.created_at || null,
      }));

      return textResponse({
        total_contacts: totalContacts,
        total_companies: totalCompanies,
        total_relationships: counts.data.total_relationships,
        recent_contacts: recentContacts,
        top_tags: counts.data.top_tags,
        orphan_contacts: counts.data.orphan_contacts,
        contacts_missing_info: counts.data.contacts_missing_info,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '';
      return errorResponse(`Error: ${message || 'Failed to generate summary'}`);
    }
  };
}
