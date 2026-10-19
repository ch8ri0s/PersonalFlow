// SPDX-License-Identifier: EUPL-1.2
/**
 * Electron adapter of `GraphChangePort` (AD-28; Story 80.1).
 *
 * The only production implementation that reaches the renderer: it turns
 * `{ entity_type, operation, entity_ids }` into `kg:change` broadcasts via the
 * shared `broadcastKgChange` helper (which lowercases `entityType` and never
 * throws). Changes are coalesced per event-loop turn: one broadcast per
 * `(entity_type, operation)`, ids merged in first-seen order. `entityId`
 * keeps the first id so existing single-id listeners keep working;
 * `entityIds` carries the merged set.
 *
 * Together with the ratchet in `scripts/check-graph-change-ratchet.cjs`, this
 * file and `kgChangeBroadcast.ts` are the adapter files allowed to broadcast.
 */
import { setImmediate } from 'node:timers';
import {
  broadcastKgChange,
  type KgChangeEvent,
} from '../handlers/utils/kgChangeBroadcast';
import { logger } from '../../utils/logger';
import {
  withAfterCommitDelivery,
  type GraphChange,
  type GraphChangeOperation,
  type GraphChangePort,
} from '../../services/kg/graphChange';

export interface ElectronGraphChangePortOptions {
  /** Defaults to `broadcastKgChange`. */
  broadcast?: (event: KgChangeEvent) => void;
  /** Runs the flush at the end of the current turn. Defaults to `setImmediate`. */
  schedule?: (flush: () => void) => void;
}

interface PendingBroadcast {
  entityType: string;
  operation: GraphChangeOperation;
  ids: Set<string>;
}

const defaultSchedule = (flush: () => void): void => {
  setImmediate(flush);
};

export function createElectronGraphChangePort(
  options: ElectronGraphChangePortOptions = {}
): GraphChangePort {
  const broadcast =
    options.broadcast ?? createElectronGraphChangePort.defaultBroadcast;
  const schedule = options.schedule ?? defaultSchedule;
  let pending = new Map<string, PendingBroadcast>();
  let scheduled = false;

  const flush = (): void => {
    const batch = pending;
    pending = new Map();
    scheduled = false;
    for (const { entityType, operation, ids } of batch.values()) {
      const entityIds = [...ids];
      try {
        broadcast({
          entityType,
          operation,
          entityId: entityIds[0] ?? '',
          entityIds,
        });
      } catch (error) {
        logger.warn('kg:change coalesced broadcast failed', {
          entityType,
          operation,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  };

  return {
    emit(change: GraphChange) {
      const entityType = change.entity_type.toLowerCase();
      const key = `${entityType}\u0000${change.operation}`;
      let entry = pending.get(key);
      if (!entry) {
        entry = { entityType, operation: change.operation, ids: new Set() };
        pending.set(key, entry);
      }
      for (const id of change.entity_ids) entry.ids.add(id);
      if (!scheduled) {
        scheduled = true;
        schedule(flush);
      }
    },
  };
}

/** The production broadcast; exposed so the default wiring is testable. */
createElectronGraphChangePort.defaultBroadcast = broadcastKgChange as (
  event: KgChangeEvent
) => void;

/**
 * The port the Electron composition root injects: the adapter wrapped with
 * after-commit delivery, so emissions inside a transaction wait for COMMIT.
 */
export function createAppGraphChangePort(
  options: ElectronGraphChangePortOptions = {}
): GraphChangePort {
  return withAfterCommitDelivery(createElectronGraphChangePort(options));
}
