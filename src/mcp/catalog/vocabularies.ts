// SPDX-License-Identifier: EUPL-1.2
/**
 * Input vocabularies and bounds shared by agent catalog entries and their
 * handlers (Story 69.3). Static data only.
 */

export const INTERACTION_TYPES = [
  'email',
  'meeting',
  'call',
  'message',
] as const;
export const INTERACTION_SOURCES = ['agent', 'gmail', 'calendar'] as const;

export const LINK_RELATION_TYPES = [
  'knows',
  'colleague_of',
  'classmate_of',
  'neighbor_of',
  'family_of',
  'referred_by',
  'met_at',
  'works_at',
  'formerly_at',
  'mentored_by',
  'reports_to',
  'introduced_by',
] as const;

export const FIND_PATH_MAX_DEPTH = 4;

/** MCP pages are smaller than the app's 50 by default, for response size. */
export const GAP_ANALYSIS_DEFAULT_PAGE_SIZE = 25;
export const GAP_ANALYSIS_MAX_PAGE_SIZE = 50;
