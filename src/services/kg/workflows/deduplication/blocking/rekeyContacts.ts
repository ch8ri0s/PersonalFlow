// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-301 / DW-302: best-effort re-key of contacts whose stored state changed
 * outside the contact facade (a merge, its undo, an Apple engine update).
 *
 * Each id is recomputed from its stored state; an id that is no longer a
 * current Contact (a merged-away loser, a deleted contact) has its key row
 * removed instead, so it stops surfacing as a dedup candidate. DW-345: the
 * ids are first re-keyed together (`recomputeForEntities`: one batched read,
 * one transaction); if that batch throws, nothing of it was written and every
 * id is retried on its own, so one bad contact never drops the others. Every
 * id is isolated: a failure is logged and never thrown, and never stops the
 * remaining ids. Callers must run this AFTER their write has committed.
 *
 * @module deduplication/blocking/rekeyContacts
 */
import { logger } from '../../../../../utils/logger';
import type { BlockingKeyService } from './BlockingKeyService';

/** The `BlockingKeyService` methods a re-key needs. */
export type BlockingKeyRekeyer = Pick<
  BlockingKeyService,
  'recomputeForEntities' | 'recomputeForEntity' | 'removeForEntity'
>;

/**
 * Re-key every id (deduplicated). Returns how many ids were recomputed or
 * removed without error; the failing ids are pushed onto `failedIds` when
 * the caller passes one.
 */
export function rekeyContacts(
  service: BlockingKeyRekeyer,
  entityIds: readonly string[],
  operation: string,
  failedIds?: string[]
): number {
  const ids = [...new Set(entityIds)];
  if (ids.length === 0) return 0;
  try {
    service.recomputeForEntities(ids);
    return ids.length;
  } catch (error) {
    logger.warn(
      `${operation}: batched blocking-key re-key failed; retrying per contact`,
      {
        contacts: ids.length,
        error: error instanceof Error ? error.message : String(error),
      }
    );
  }
  return rekeyEach(service, ids, operation, failedIds);
}

/** The per-contact path: each id in its own try, failures collected. */
function rekeyEach(
  service: BlockingKeyRekeyer,
  ids: readonly string[],
  operation: string,
  failedIds?: string[]
): number {
  let ok = 0;
  for (const entityId of ids) {
    try {
      if (!service.recomputeForEntity(entityId)) {
        service.removeForEntity(entityId);
      }
      ok++;
    } catch (error) {
      failedIds?.push(entityId);
      logger.warn(`${operation}: blocking-key re-key failed`, {
        entityId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return ok;
}
