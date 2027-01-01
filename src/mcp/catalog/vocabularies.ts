// SPDX-License-Identifier: EUPL-1.2
/**
 * Input vocabularies and bounds shared by agent catalog entries and their
 * handlers (Story 69.3). Static data and pure helpers only.
 */

import { isHiddenSource } from '../../shared/hiddenSources';

export const INTERACTION_TYPES = [
  'email',
  'meeting',
  'call',
  'message',
] as const;
/** Every provenance `contact_interactions` knows, hidden or not. */
export const INTERACTION_SOURCES = ['agent', 'gmail', 'calendar'] as const;
export type InteractionSource = (typeof INTERACTION_SOURCES)[number];

/**
 * The sources `record-interaction` advertises (Story 89.4, AD-31): every
 * source but the hidden ones, so un-hiding one re-advertises it. `agent` is
 * never hidden, so the list is never empty.
 */
export const ADVERTISED_INTERACTION_SOURCES: readonly [
  'agent',
  ...InteractionSource[],
] = [
  'agent',
  ...INTERACTION_SOURCES.filter(
    (source) => source !== 'agent' && !isHiddenSource(source)
  ),
];

/**
 * `record-interaction`'s source preprocess (Story 89.4): a hidden member of
 * {@link INTERACTION_SOURCES} (exactly as the old enum accepted it), sent by a
 * host holding the pre-89.4 schema or prompt (AD-27: hosts never refresh), is
 * read as `agent`; anything else is left to the enum.
 */
export function hiddenSourceAsAgent(value: unknown): unknown {
  const legacy =
    (INTERACTION_SOURCES as readonly unknown[]).includes(value) &&
    isHiddenSource(value as string);
  return legacy ? 'agent' : value;
}

export const FIND_PATH_MAX_DEPTH = 4;

/**
 * Story 95.7: most characters of a `link-contacts` context. It is shown on
 * the card, kept on the relation and read back by every assistant, so it is
 * capped like the app's other short free text (a chat message, a task:
 * `CHAT_QUERY_MAX_CHARS`, `MAX_TASK_CONTENT_LENGTH`).
 */
export const LINK_CONTEXT_MAX_CHARS = 2000;

/** MCP pages are smaller than the app's 50 by default, for response size. */
export const GAP_ANALYSIS_DEFAULT_PAGE_SIZE = 25;
export const GAP_ANALYSIS_MAX_PAGE_SIZE = 50;
