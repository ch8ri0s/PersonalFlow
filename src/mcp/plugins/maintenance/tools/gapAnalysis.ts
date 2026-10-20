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
 * Never behind an AI provider (Epic 49 Principle 6): the gap engine is
 * deterministic and on-device. The descriptor is `gapAnalysisEntry` in the
 * agent catalog.
 */

import type { AgentSurfaceServices } from '../../../types';
import type { ToolResult } from '../../../toolTypes';
import {
  GAP_ANALYSIS_DEFAULT_PAGE_SIZE,
  type gapAnalysisEntry,
} from '../../../catalog/entries/maintenance';
import type { EntryArgs } from '../../../catalog/types';
import type {
  GapReviewItem,
  GapSignal,
} from '../../../../services/kg/IntelligenceService.types';
import type { InsightsService } from '../../../../services/kg/intelligence/InsightsService';
import { textResponse, errorResponse } from '../../../utils';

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

type GapAnalysisArgs = EntryArgs<typeof gapAnalysisEntry>;

export async function gapAnalysisHandler(
  services: AgentSurfaceServices,
  args: GapAnalysisArgs
): Promise<ToolResult> {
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
      args.page_size ?? GAP_ANALYSIS_DEFAULT_PAGE_SIZE
    );
  } catch (error: any) {
    return errorResponse(`Error: ${error.message || 'Gap analysis failed'}`);
  }
}
