// SPDX-License-Identifier: EUPL-1.2
/**
 * gap-analysis tool — What the graph does not know.
 * Story 32.8 (Epic 49 gap engine)
 *
 * Every gap decision is `InsightsService`'s: per contact through `gapAnalysis`,
 * graph-wide through `gapRollup` and `gapReview`, all with the 49.4
 * dismiss/snooze suppression. This file only shapes the response. It never
 * passes `staleness_days`, `include_dismissed` or `focus_entity_ids`: product
 * surfaces use the shared window and the shared suppression.
 *
 * Registered in the maintenance plugin, not behind an AI provider (Epic 49
 * Principle 6): the gap engine is deterministic and on-device.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import type {
  GapReviewItem,
  GapSignal,
} from '../../../../services/kg/IntelligenceService.types';
import type { InsightsService } from '../../../../services/kg/intelligence/InsightsService';
import { GAP_REVIEW_MAX_PAGE } from '../../../../shared/gapReviewLimits';
import { RECENCY_HALF_LIFE_DAYS } from '../../../../services/kg/integrations/recencyConstants';
import { textResponse, errorResponse } from '../../../utils';

/** MCP pages are smaller than the app's 50 by default, for response size. */
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 50;

const inputSchema = {
  contact_id: z
    .string()
    .min(1)
    .optional()
    .describe("One contact's gaps (omit for graph-wide counts and the list)"),
  page: z
    .number()
    .int()
    .min(1)
    .max(GAP_REVIEW_MAX_PAGE)
    .optional()
    .describe('Graph-wide list page, 1-based (default 1)'),
  page_size: z
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .optional()
    .describe(
      `Contacts per graph-wide page (default ${DEFAULT_PAGE_SIZE}, max ${MAX_PAGE_SIZE})`
    ),
};

const DESCRIPTION =
  'Report what PersonalFLOW does not know. Gap types: missing_email, ' +
  'missing_phone, missing_company_relation, missing_linkedin, ' +
  `stale_interaction (no interaction in ${RECENCY_HALF_LIFE_DAYS} days), ` +
  'orphan (no relations), ' +
  "incomplete_role. With contact_id: that contact's open gaps, highest " +
  'severity first. Without: per gap type {total, open} counts and a page of ' +
  "contacts with open gaps, prioritized — the same figures as the app's " +
  'What to Fix list. Gaps the user dismissed or snoozed are left out (open ' +
  'excludes them, total counts them). Like What to Fix, the list skips a ' +
  'contact whose only open gap is missing_linkedin and that has no role or ' +
  'company; it still counts in missing_linkedin and appears per contact. ' +
  'Read-only, deterministic, no AI.';

/** A signal inside a listed contact: its `entity_id` is the item's own. */
function withoutEntityId(signal: GapSignal): Omit<GapSignal, 'entity_id'> {
  const { entity_id: _entityId, ...rest } = signal;
  return rest;
}

function toListedContact(item: GapReviewItem) {
  return {
    entity_id: item.entity_id,
    display_name: item.display_name,
    last_interaction_at: item.last_interaction_at,
    gaps: item.gaps.map(withoutEntityId),
  };
}

async function contactGaps(insights: InsightsService, contact_id: string) {
  const result = await insights.gapAnalysis(contact_id);
  if (!result.success || !result.data) {
    return errorResponse(
      `Gap analysis failed for contact ${contact_id}: ${result.error || 'not a current contact'}`
    );
  }
  return textResponse({ contact_id, gaps: result.data });
}

async function graphGaps(
  insights: InsightsService,
  page: number,
  page_size: number
) {
  const [rollup, review] = await Promise.all([
    insights.gapRollup(),
    insights.gapReview({ page, page_size }),
  ]);
  if (!rollup.success || !rollup.data) {
    return errorResponse(
      `Error computing gap counts: ${rollup.error || 'Failed'}`
    );
  }
  if (!review.success || !review.data) {
    return errorResponse(
      `Error listing contacts with gaps: ${review.error || 'Failed'}`
    );
  }
  const listed = review.data;
  if (listed.items.length === 0 && page > 1 && listed.total_contacts > 0) {
    const lastPage = Math.ceil(listed.total_contacts / listed.page_size);
    return errorResponse(
      `Page ${page} is past the end: the last page is ${lastPage} at page_size ${listed.page_size}`
    );
  }
  return textResponse({
    counts: rollup.data.counts,
    contacts: listed.items.map(toListedContact),
    total_contacts: listed.total_contacts,
    page: listed.page,
    page_size: listed.page_size,
    has_more: listed.page * listed.page_size < listed.total_contacts,
  });
}

export function registerGapAnalysis(
  server: McpServer,
  services: ServiceContainer
): void {
  server.registerTool(
    'gap-analysis',
    {
      title: 'Gap Analysis',
      description: DESCRIPTION,
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { insightsService } = services;
        if (!insightsService) {
          return errorResponse('Gap analysis is unavailable on this server');
        }
        if (args.contact_id !== undefined) {
          if (args.page !== undefined || args.page_size !== undefined) {
            return errorResponse(
              'page and page_size apply only without contact_id'
            );
          }
          return await contactGaps(insightsService, args.contact_id);
        }
        return await graphGaps(
          insightsService,
          args.page ?? 1,
          args.page_size ?? DEFAULT_PAGE_SIZE
        );
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Gap analysis failed'}`
        );
      }
    }
  );
}
