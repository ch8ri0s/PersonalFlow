// SPDX-License-Identifier: EUPL-1.2
/**
 * Composition-root wiring for `PluginContext.contactDedup` (DW-282).
 *
 * Some plugins create contacts outside the contact workflow facade — the
 * Apple engine resolver provisions a first/last-name-only Contact and keeps
 * its emails/phones in `contact_source_records`. Those contacts got no
 * usable blocking keys and no duplicate check. The port lets such a plugin
 * hand the ids it created to the host after a run: the host runs
 * `DuplicateDetectionService.checkContacts` (targeted historical sweep:
 * keys recomputed from stored state, unified matcher against the whole
 * base, likely pairs queued in `duplicate_groups`). Review-only — never
 * auto-merges — and best-effort: errors are logged, never thrown.
 *
 * Duplicate detection is built in a LATER init phase than the plugins (see
 * `ElectronAdapter`), so the checker arrives through
 * `setContactDedupChecker` and is looked up on every call.
 */

import { logger } from '../../utils/logger';
import type { DuplicateDetectionService } from '../../services/kg/workflows/DuplicateDetectionService';
import type { ContactDedupPort } from '../../plugins/core/types';
import {
  NOOP_GRAPH_CHANGE_PORT,
  type GraphChangePort,
} from '../../services/kg/graphChange/GraphChangePort';
import { dedupCheckChangeId } from '../../shared/duplicateQueueChange';

/** Plugins that create contacts outside the facade and get the port. */
const CONTACT_DEDUP_PLUGINS: ReadonlySet<string> = new Set(['apple-contacts']);

export type ContactDedupChecker = Pick<
  DuplicateDetectionService,
  'checkContacts'
>;

let dedupChecker: ContactDedupChecker | null = null;

/** Called by `ElectronAdapter` once duplicate detection is initialized. */
export function setContactDedupChecker(
  checker: ContactDedupChecker | null
): void {
  dedupChecker = checker;
}

export interface ContactDedupWiringDeps {
  /** AD-28: the composition root's port. Omitted → nothing is announced. */
  graphChangePort?: GraphChangePort;
  /** Test seam; defaults to the checker set by `setContactDedupChecker`. */
  getChecker?: () => ContactDedupChecker | null;
}

/** The port for `pluginName`, or null when that plugin gets none. */
export function buildContactDedupPort(
  pluginName: string,
  deps: ContactDedupWiringDeps = {}
): ContactDedupPort | null {
  if (!CONTACT_DEDUP_PLUGINS.has(pluginName)) return null;
  const graphChangePort = deps.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT;
  const getChecker = deps.getChecker ?? (() => dedupChecker);

  return {
    async checkNewContacts(entityIds) {
      if (entityIds.length === 0) return;
      const checker = getChecker();
      if (!checker) {
        logger.info('Contact duplicate check skipped: dedup not initialized', {
          plugin: pluginName,
          contacts: entityIds.length,
        });
        return;
      }
      try {
        const result = await checker.checkContacts(entityIds, {
          autoMerge: false,
        });
        if (!result.success) {
          logger.error('Contact duplicate check failed', {
            plugin: pluginName,
            error: result.error,
          });
          return;
        }
        const queued = result.data?.queued ?? 0;
        logger.info('Contact duplicate check finished', {
          plugin: pluginName,
          contacts: entityIds.length,
          queued,
        });
        if (queued > 0) {
          // Queued review groups are no entity write, so refresh contacts
          // once, with a duplicate-queue id (same shape as the first-sync
          // sweep's) that the Duplicates badge and queue listen for.
          graphChangePort.emit({
            entity_type: 'Contact',
            operation: 'updated',
            entity_ids: [dedupCheckChangeId(pluginName)],
          });
        }
      } catch (error) {
        logger.error('Contact duplicate check failed', {
          plugin: pluginName,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
}
