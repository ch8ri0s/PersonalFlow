// SPDX-License-Identifier: EUPL-1.2
/**
 * The duplicate-queue change contract (DW-338).
 *
 * Queuing a duplicate review group writes no entity, so the writer announces
 * it as a `Contact` / `updated` graph change whose only entity id is a
 * synthetic `<source>-dedup-check`. The renderer's Duplicates badge and queue
 * refetch on exactly those ids; ordinary contact edits do not touch them.
 */

/** Suffix every duplicate-queue announcement id ends with. */
export const DEDUP_CHECK_ID_SUFFIX = '-dedup-check';

/** The synthetic entity id announcing groups queued by `source`. */
export function dedupCheckChangeId(source: string): string {
  if (source.trim() === '') {
    throw new Error('dedupCheckChangeId: source must be non-empty');
  }
  return `${source}${DEDUP_CHECK_ID_SUFFIX}`;
}

/**
 * Whether `id` is a duplicate-queue announcement id. Takes `unknown`: some
 * `kg:change` payloads carry no entity id, so `changedIds` can yield
 * `undefined`.
 */
export function isDuplicateQueueChangeId(id: unknown): boolean {
  return (
    typeof id === 'string' &&
    id.length > DEDUP_CHECK_ID_SUFFIX.length &&
    id.endsWith(DEDUP_CHECK_ID_SUFFIX)
  );
}
