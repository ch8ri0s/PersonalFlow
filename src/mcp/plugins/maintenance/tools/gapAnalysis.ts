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

import {
  GAP_ANALYSIS,
  GAP_ANALYSIS_DEFAULT_PAGE_SIZE,
} from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import type {
  GapReviewItem,
  GapSignal,
} from '../../../../services/kg/IntelligenceService.types';
import type { AgentReadScope } from '../../../../types/kg/agentReadScopeToken';
import { textResponse, errorResponse } from '../../../utils';
import { yieldToEventLoop } from '../../../../utils/yieldToEventLoop';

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

type Reads = AgentHandlerServices['agentReadService'];

async function contactGaps(
  reads: Reads,
  scope: AgentReadScope,
  contact_id: string
) {
  const result = await reads.gapAnalysis(scope, contact_id);
  if (!result.success || !result.data) {
    return errorResponse(
      `Gap analysis failed for contact ${contact_id}: ${result.error || 'not a current contact'}`
    );
  }
  return textResponse({ contact_id, gaps: result.data });
}

async function graphGaps(
  reads: Reads,
  scope: AgentReadScope,
  paging: { page: number; page_size: number }
) {
  const { page } = paging;
  // Story 70.4: two sequential passes with an event-loop turn between them,
  // not one `Promise.all` that runs both whole-graph reads back to back.
  // The counts and the page can therefore see consecutive graph states.
  const rollup = await reads.gapRollup(scope);
  if (!rollup.success || !rollup.data) {
    return errorResponse(
      `Error computing gap counts: ${rollup.error || 'Failed'}`
    );
  }
  await yieldToEventLoop();
  const review = await reads.gapReview(scope, paging);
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

export function createGapAnalysisHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof GAP_ANALYSIS> {
  return async (args, { scope }) => {
    try {
      const reads = services.agentReadService;
      if (!reads.hasGapEngine(scope)) {
        return errorResponse('Gap analysis is unavailable on this server');
      }
      if (args.contact_id !== undefined) {
        if (args.page !== undefined || args.page_size !== undefined) {
          return errorResponse(
            'page and page_size apply only without contact_id'
          );
        }
        return await contactGaps(reads, scope, args.contact_id);
      }
      // Story 72.5: counts and the list cover in-scope contacts only.
      return await graphGaps(reads, scope, {
        page: args.page ?? 1,
        page_size: args.page_size ?? GAP_ANALYSIS_DEFAULT_PAGE_SIZE,
      });
    } catch (error: any) {
      return errorResponse(`Error: ${error.message || 'Gap analysis failed'}`);
    }
  };
}
