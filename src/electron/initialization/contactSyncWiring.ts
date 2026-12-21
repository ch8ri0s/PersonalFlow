// SPDX-License-Identifier: EUPL-1.2
/**
 * Composition-root wiring for plugin contact sync (Story 54.2).
 *
 * `buildContactSyncAccess` decides which plugins get `PluginContext.
 * contactSync` and binds each to its provenance connector, so a plugin can
 * only ever write its own connector's raw records. The host hands it the
 * composition root's `GraphChangePort` (the sync announces contacts and their
 * `works_at` companies itself, AD-28) and owns the first-sync dedup sweep:
 *
 * after a source's first sync, `DuplicateDetectionService.
 * runHistoricalSweep()` runs once under the shared dedup job slot — unless a
 * historical sweep is already active or queued, in which case it steps aside
 * (logged) and never aborts the sweep the user started. When the sweep
 * auto-merged or queued anything it announces contacts through the port
 * (queued duplicate groups are no facade write), so open views refresh.
 *
 * New idents become contacts through the contact workflow. Both it and the
 * duplicate-detection service are built in a LATER init phase than the
 * plugins (see `ElectronAdapter`): the workflow is looked up on every
 * creation (`getContactWorkflow`, backed by `setContactWorkflowService`), and
 * the sweep runner arrives through `setContactSyncSweepRunner`.
 *
 * Story 54.3: contact photos are downscaled host-side (`toJpegDataUri`,
 * Electron `nativeImage`, ≤96 px JPEG), and a photo pass that stored any
 * photo raises the same announcement as a changing run, once.
 */

import { logger } from '../../utils/logger';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { SourceConnector } from '../../types/merge-source';
import type { DuplicateDetectionService } from '../../services/kg/workflows/DuplicateDetectionService';
import type { PluginContactSyncAccess } from '../../plugins/core/types';
import { createContactSyncAccess } from '../../services/kg/integrations/contactSync/createContactSyncAccess';
import type { ContactSyncContactCreator } from '../../services/kg/integrations/contactSync/contactSyncEntityResolver';
import {
  beginDedupJob,
  endDedupJob,
  isDedupJobActive,
} from '../handlers/migrated/dedupJobControllers';
import {
  NOOP_GRAPH_CHANGE_PORT,
  type GraphChangePort,
} from '../../services/kg/graphChange/GraphChangePort';
import { toJpegDataUri } from './contactPhotoEncoder';
import { dedupCheckChangeId } from '../../shared/duplicateQueueChange';

/** Plugins that own a contact delta stream → the connector each is bound to. */
const CONTACT_SYNC_CONNECTORS: ReadonlyMap<string, SourceConnector> = new Map([
  ['outlook', 'outlook'],
]);

export type HistoricalSweepRunner = Pick<
  DuplicateDetectionService,
  'runHistoricalSweep'
>;

let sweepRunner: HistoricalSweepRunner | null = null;

/** Called by `ElectronAdapter` once duplicate detection is initialized. */
export function setContactSyncSweepRunner(
  runner: HistoricalSweepRunner | null
): void {
  sweepRunner = runner;
}

/** Provenance prefix of a source — never the account id (kept out of logs). */
function connectorOf(source: string): string {
  return source.split(':')[0] ?? '';
}

/**
 * Run the historical dedup sweep once for a source's first sync. Steps aside
 * when a historical sweep is already active or queued; announces contacts
 * when the sweep merged or queued some.
 */
export async function runFirstSyncDedupSweep(
  source: string,
  runner: HistoricalSweepRunner | null = sweepRunner,
  graphChangePort: GraphChangePort = NOOP_GRAPH_CHANGE_PORT
): Promise<void> {
  const connector = connectorOf(source);
  if (!runner) {
    logger.info('First-sync dedup sweep skipped: dedup not initialized', {
      connector,
    });
    return;
  }
  if (isDedupJobActive('historical_sweep')) {
    logger.info(
      'First-sync dedup sweep skipped: a historical sweep is already active',
      { connector }
    );
    return;
  }

  const controller = await beginDedupJob('historical_sweep');
  try {
    const result = await runner.runHistoricalSweep({
      signal: controller.signal,
    });
    const autoMerged = result.data?.autoMerged ?? 0;
    const queued = result.data?.queued ?? 0;
    logger.info('First-sync dedup sweep finished', {
      connector,
      success: result.success,
      cancelled: result.data?.cancelled ?? false,
      auto_merged: autoMerged,
      queued,
    });
    if (autoMerged > 0 || queued > 0) {
      // Auto-merges announce themselves through the entity facade; queued
      // review groups are no entity write, so refresh contacts once. The
      // sweep reports counts only, hence a synthetic per-connector id in the
      // duplicate-queue shape the Duplicates badge and queue listen for.
      graphChangePort.emit({
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [dedupCheckChangeId(`${connector}-sync`)],
      });
    }
  } finally {
    endDedupJob('historical_sweep', controller);
  }
}

export interface ContactSyncWiringDeps {
  db: IDatabaseAccess | null;
  /**
   * The contact workflow, or null before it is initialized. Read on every
   * creation: a sync runs long after the plugins load.
   */
  getContactWorkflow: () => ContactSyncContactCreator | null;
  /** AD-28: the composition root's port. Omitted → nothing is announced. */
  graphChangePort?: GraphChangePort;
}

/** A contact creator that resolves the workflow lazily, call by call. */
function lazyContactCreator(
  getContactWorkflow: ContactSyncWiringDeps['getContactWorkflow']
): ContactSyncContactCreator {
  return {
    createContact: async (options) => {
      const workflow = getContactWorkflow();
      if (!workflow) {
        return {
          success: false,
          error: 'The contact workflow is not initialized yet',
        };
      }
      return workflow.createContact(options);
    },
  };
}

/** `PluginContext.contactSync` for `pluginName`, or null when it owns none. */
export function buildContactSyncAccess(
  pluginName: string,
  deps: ContactSyncWiringDeps
): PluginContactSyncAccess | null {
  const connector = CONTACT_SYNC_CONNECTORS.get(pluginName);
  if (!connector || !deps.db) return null;
  return createContactSyncAccess({
    db: deps.db,
    contactCreator: lazyContactCreator(deps.getContactWorkflow),
    connector,
    entitySource: connector,
    graphChangePort: deps.graphChangePort,
    onFirstSync: (source) =>
      runFirstSyncDedupSweep(source, sweepRunner, deps.graphChangePort),
    toJpegDataUri: (bytes) => toJpegDataUri(bytes),
  });
}
