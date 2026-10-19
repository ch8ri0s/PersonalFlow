// SPDX-License-Identifier: EUPL-1.2
/**
 * Paging bounds of the "What to Fix" review list (Epic 49, Story 49.5), shared
 * by the IPC schema and `computeGapReview` so both enforce the same limits.
 */
export const GAP_REVIEW_PAGE_SIZE = 50;
export const GAP_REVIEW_MAX_PAGE_SIZE = 100;
export const GAP_REVIEW_MAX_PAGE = 100_000;
/** Contacts one request may recompute (`focus_entity_ids`). */
export const GAP_REVIEW_MAX_FOCUS_IDS = 50;
