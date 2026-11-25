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
 * `ElectronAdapter`: plugins load in Phase 6, the checker is set after the
 * Phase 7 CSV-import/duplicate-detection init), so the checker arrives
 * through `setContactDedupChecker` and is looked up on every call. DW-305:
 * ids a plugin hands over before then are buffered (deduplicated, capped)
 * and checked once when the checker is set.
 *
 * DW-302: `rekeyContacts` recomputes the blocking keys of EXISTING contacts
 * a plugin changed outside the facade. It needs no checker, only the
 * stored-state blocking-key service.
 */

import { setImmediate } from 'node:timers';
import { logger } from '../../utils/logger';
import type { DuplicateDetectionService } from '../../services/kg/workflows/DuplicateDetectionService';
import type { ContactDedupPort } from '../../plugins/core/types';
import {
  rekeyContacts,
  type BlockingKeyRekeyer,
} from '../../services/kg/workflows/deduplication/blocking/rekeyContacts';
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

/**
 * DW-305: most ids buffered per port while no checker is set. A first Apple
 * run can create thousands of contacts; past the cap the overflow is logged
 * and dropped rather than growing without bound.
 */
export const MAX_PENDING_CONTACT_IDS = 10_000;

/** DW-302: ids re-keyed per event-loop turn by `rekeyContacts`. */
export const REKEY_CHUNK_SIZE = 200;

let dedupChecker: ContactDedupChecker | null = null;

/** DW-305: one flush per port holding buffered ids, run once on set. */
const pendingFlushes = new Set<() => void>();

/**
 * Called by `ElectronAdapter` once duplicate detection is initialized.
 * DW-305: a non-null checker flushes every buffered id once.
 */
export function setContactDedupChecker(
  checker: ContactDedupChecker | null
): void {
  dedupChecker = checker;
  if (!checker) return;
  const flushes = [...pendingFlushes];
  pendingFlushes.clear();
  for (const flush of flushes) flush();
}

export interface ContactDedupWiringDeps {
  /** AD-28: the composition root's port. Omitted → nothing is announced. */
  graphChangePort?: GraphChangePort;
  /** Test seam; defaults to the checker set by `setContactDedupChecker`. */
  getChecker?: () => ContactDedupChecker | null;
  /**
   * DW-302: the stored-state blocking-key service `rekeyContacts` uses.
   * Omitted → re-keying is skipped (logged).
   */
  blockingKeyService?: BlockingKeyRekeyer;
}

/** The port for `pluginName`, or null when that plugin gets none. */
export function buildContactDedupPort(
  pluginName: string,
  deps: ContactDedupWiringDeps = {}
): ContactDedupPort | null {
  if (!CONTACT_DEDUP_PLUGINS.has(pluginName)) return null;
  const graphChangePort = deps.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT;
  const getChecker = deps.getChecker ?? (() => dedupChecker);

  const operation = `contactDedup.rekeyContacts(${pluginName})`;

  /**
   * DW-302: re-key in chunks of {@link REKEY_CHUNK_SIZE}, yielding to the
   * event loop before each one: the work is synchronous SQLite, and a full
   * Apple resync can touch every contact. Never throws.
   */
  async function rekeyIds(entityIds: readonly string[]): Promise<void> {
    if (entityIds.length === 0) return;
    const service = deps.blockingKeyService;
    if (!service) {
      logger.info('Contact re-key skipped: no blocking-key service', {
        plugin: pluginName,
        contacts: entityIds.length,
      });
      return;
    }
    // One chunk per event-loop turn: the yield must happen between chunks,
    // so the chunks run in sequence rather than in parallel.
    const rekeyFrom = async (start: number): Promise<number> => {
      if (start >= entityIds.length) return 0;
      await new Promise<void>((resolve) => setImmediate(resolve));
      const chunk = entityIds.slice(start, start + REKEY_CHUNK_SIZE);
      const done = rekeyContacts(service, chunk, operation);
      return done + (await rekeyFrom(start + REKEY_CHUNK_SIZE));
    };
    const rekeyed = await rekeyFrom(0);
    logger.info('Contact re-key finished', {
      plugin: pluginName,
      contacts: entityIds.length,
      rekeyed,
    });
  }

  /**
   * Ids that will get no duplicate check (buffer overflow, failed check) are
   * at least keyed, so a later contact can still find them as candidates.
   */
  async function keyWithoutCheck(entityIds: readonly string[]): Promise<void> {
    if (entityIds.length === 0 || !deps.blockingKeyService) return;
    await rekeyIds(entityIds);
  }

  /** DW-305: ids received while no checker was set, in arrival order. */
  const pending = new Set<string>();
  const flushPending = (): void => {
    const ids = [...pending];
    pending.clear();
    void runCheck(ids);
  };
  /** Buffers the ids; returns the ones past the cap (never buffered). */
  const bufferIds = (entityIds: readonly string[]): string[] => {
    const dropped: string[] = [];
    for (const id of entityIds) {
      if (pending.has(id)) continue;
      if (pending.size >= MAX_PENDING_CONTACT_IDS) {
        dropped.push(id);
        continue;
      }
      pending.add(id);
    }
    if (pending.size > 0) pendingFlushes.add(flushPending);
    logger.info('Contact duplicate check deferred: dedup not initialized', {
      plugin: pluginName,
      contacts: entityIds.length,
      buffered: pending.size,
      dropped: dropped.length,
    });
    return dropped;
  };

  const announceQueued = (): void => {
    try {
      // Queued review groups are no entity write, so refresh contacts
      // once, with a duplicate-queue id (same shape as the first-sync
      // sweep's) that the Duplicates badge and queue listen for (DW-338).
      graphChangePort.emit({
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [dedupCheckChangeId(pluginName)],
      });
    } catch (error) {
      logger.warn('Contact duplicate check announcement failed', {
        plugin: pluginName,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  async function runCheck(entityIds: readonly string[]): Promise<void> {
    if (entityIds.length === 0) return;
    const checker = getChecker();
    if (!checker) {
      await keyWithoutCheck(bufferIds(entityIds));
      return;
    }
    let checked = false;
    try {
      const result = await checker.checkContacts(entityIds, {
        autoMerge: false,
      });
      if (result.success) {
        checked = true;
        const queued = result.data?.queued ?? 0;
        logger.info('Contact duplicate check finished', {
          plugin: pluginName,
          contacts: entityIds.length,
          queued,
        });
        if (queued > 0) announceQueued();
      } else {
        logger.error('Contact duplicate check failed', {
          plugin: pluginName,
          error: result.error,
        });
      }
    } catch (error) {
      logger.error('Contact duplicate check failed', {
        plugin: pluginName,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    if (!checked) await keyWithoutCheck(entityIds);
  }

  return {
    checkNewContacts: runCheck,
    rekeyContacts: rekeyIds,
  };
}
