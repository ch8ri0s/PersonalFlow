// SPDX-License-Identifier: EUPL-1.2
/**
 * Maintenance tools — descriptors only. Handlers live in
 * `src/mcp/plugins/maintenance/tools/*`.
 *
 * The catalog may not import `src/shared/gapReviewLimits.ts` or the recency
 * constants (proxy bundle boundary), so their values are restated here.
 * `tests/unit/mcp/catalog/catalog.test.ts` holds each equal to its source.
 */

import * as z from 'zod/v4';
import { defineEntry } from '../types';

/** = `GAP_REVIEW_MAX_PAGE` (`src/shared/gapReviewLimits.ts`). */
export const GAP_ANALYSIS_MAX_PAGE = 100_000;
/** = `RECENCY_HALF_LIFE_DAYS` (`src/services/kg/integrations/recencyConstants.ts`). */
export const GAP_ANALYSIS_STALE_DAYS = 90;
/** MCP pages are smaller than the app's 50 by default, for response size. */
export const GAP_ANALYSIS_DEFAULT_PAGE_SIZE = 25;
export const GAP_ANALYSIS_MAX_PAGE_SIZE = 50;

export const findDuplicatesEntry = defineEntry({
  name: 'find-duplicates',
  title: 'Find Duplicates',
  description:
    'List candidate duplicate PersonalFLOW contacts as scored pairs. Read-only: the user merges them in the app.',
  inputSchema: {
    contact_id: z
      .string()
      .optional()
      .describe('Only list pairs involving this contact (omit for all)'),
    threshold: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe(
        "Minimum match confidence 0.0-1.0 (default: the app's review threshold)"
      ),
  },
  class: 'read',
  profiles: ['full'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

export const crmSummaryEntry = defineEntry({
  name: 'crm-summary',
  title: 'CRM Summary',
  description:
    'Get an overview of your PersonalFLOW CRM — total contacts, companies, relationships, recent additions, top tags, and data quality metrics.',
  inputSchema: {},
  class: 'read',
  profiles: ['full', 'slim'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

export const gapAnalysisEntry = defineEntry({
  name: 'gap-analysis',
  title: 'Gap Analysis',
  description:
    'Report what PersonalFLOW does not know. Gap types: missing_email, ' +
    'missing_phone, missing_company_relation, missing_linkedin, ' +
    `stale_interaction (no interaction in ${GAP_ANALYSIS_STALE_DAYS} days), ` +
    'orphan (no relations), ' +
    "incomplete_role. With contact_id: that contact's open gaps, highest " +
    'severity first. Without: per gap type {total, open} counts and a page of ' +
    "contacts with open gaps, prioritized — the same figures as the app's " +
    'What to Fix list. Gaps the user dismissed or snoozed are left out (open ' +
    'excludes them, total counts them). Like What to Fix, the list skips a ' +
    'contact whose only open gap is missing_linkedin and that has no role or ' +
    'company; it still counts in missing_linkedin and appears per contact. ' +
    'Read-only, deterministic, no AI.',
  inputSchema: {
    contact_id: z
      .string()
      .min(1)
      .optional()
      .describe("One contact's gaps (omit for graph-wide counts and the list)"),
    page: z
      .number()
      .int()
      .min(1)
      .max(GAP_ANALYSIS_MAX_PAGE)
      .optional()
      .describe('Graph-wide list page, 1-based (default 1)'),
    page_size: z
      .number()
      .int()
      .min(1)
      .max(GAP_ANALYSIS_MAX_PAGE_SIZE)
      .optional()
      .describe(
        `Contacts per graph-wide page (default ${GAP_ANALYSIS_DEFAULT_PAGE_SIZE}, max ${GAP_ANALYSIS_MAX_PAGE_SIZE})`
      ),
  },
  class: 'read',
  profiles: ['full'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

/** Maintenance tools, in catalog order. */
export const MAINTENANCE_ENTRIES = [
  findDuplicatesEntry,
  crmSummaryEntry,
  gapAnalysisEntry,
] as const;
