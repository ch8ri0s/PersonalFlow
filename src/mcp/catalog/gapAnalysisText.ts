// SPDX-License-Identifier: EUPL-1.2
/**
 * The gap types `gap-analysis` documents (Story 89.4, AD-31): only those an
 * assistant can receive, so a gap tied to a hidden source is never named.
 * Static data only, plus the `gap_type` input schema built from it.
 */

import { RECENCY_HALF_LIFE_DAYS } from '../../services/kg/integrations/recencyConstants';
import * as z from 'zod/v4';
import {
  AGENT_GAP_TYPES,
  HIDDEN_GAP_TYPES,
} from '../../services/kg/intelligence/gapPrimitives';
import type { GapType } from '../../services/kg/IntelligenceService.types';

/** Each gap type as `gap-analysis` documents it, in description order. */
const GAP_TYPE_DESCRIPTIONS: Record<GapType, string> = {
  missing_email: 'missing_email',
  missing_phone: 'missing_phone',
  missing_company_relation: 'missing_company_relation',
  missing_linkedin: 'missing_linkedin',
  stale_interaction: `stale_interaction (no interaction in ${RECENCY_HALF_LIFE_DAYS} days)`,
  orphan: 'orphan (no relations)',
  incomplete_role: 'incomplete_role',
};

/** Story 89.4: only the gap types an assistant can receive. */
export const AGENT_GAP_TYPE_LIST = (
  Object.entries(GAP_TYPE_DESCRIPTIONS) as [GapType, string][]
)
  .filter(([gapType]) => !HIDDEN_GAP_TYPES.includes(gapType))
  .map(([, text]) => text)
  .join(', ');

/**
 * `gap-analysis`'s `gap_type` input: one gap type an assistant may receive,
 * so a hidden one is refused by the schema rather than listed empty.
 */
export const GAP_TYPE_FILTER = z
  .enum(AGENT_GAP_TYPES)
  .optional()
  .describe(
    'Only this gap type: the list holds just the contacts that have it (e.g. missing_company_relation)'
  );
