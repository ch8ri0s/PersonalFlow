// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-303: the graph-change announcement for a review group the background
 * duplicate check after a facade create queued. Queued groups are no entity
 * write, so contacts are refreshed once — the same synthetic-id shape the
 * Apple dedup port emits (`contactDedupWiring.ts`). Kept out of
 * `ContactCreationWorkflow`, which sits at the `max-lines` budget.
 *
 * @module contactWorkflow/creation/announceQueuedDuplicates
 */
import type { GraphChangePort } from '../../../graphChange/GraphChangePort';
import { logger } from '../../../../../utils/logger';

/** Synthetic entity id of the "background check queued a group" refresh. */
export const CONTACT_CREATE_DEDUP_CHECK_ID = 'contact-create-dedup-check';

/**
 * The announcer for `port`. Call it only after the queue write committed
 * (`checkContacts` resolved with `queued > 0`). No port → a no-op.
 */
export function queuedDuplicatesAnnouncer(port?: GraphChangePort): () => void {
  return () => {
    try {
      port?.emit({
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [CONTACT_CREATE_DEDUP_CHECK_ID],
      });
    } catch (error) {
      // Its own log line: a failed announcement is not a failed check.
      logger.warn('Background duplicate check announcement failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
}
