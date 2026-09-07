// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Services } from '../../types/serviceManager';
import type { RepositoryManager } from '../../repositories/RepositoryManager';
import { SyncConflictRepository } from '../../services/kg/sync/SyncConflictRepository';
import { SyncStatusRepository } from '../../services/kg/sync/SyncStatusRepository';

const syncReposByDb = new WeakMap<
  IDatabaseAccess,
  { conflict: SyncConflictRepository; status: SyncStatusRepository }
>();

/**
 * Prefer the composition-root RepositoryManager; fall back to a one-off
 * construct when tests (or boot) supply only `db`.
 */
export function handlerRepo<T>(
  services: Services,
  fromManager: (rm: RepositoryManager) => T,
  fromDb: (db: IDatabaseAccess) => T
): T | null {
  if (services.repositoryManager) {
    return fromManager(services.repositoryManager);
  }
  return services.db ? fromDb(services.db) : null;
}

function syncReposFor(db: IDatabaseAccess): {
  conflict: SyncConflictRepository;
  status: SyncStatusRepository;
} {
  const cached = syncReposByDb.get(db);
  if (cached) return cached;
  const created = {
    conflict: new SyncConflictRepository(db),
    status: new SyncStatusRepository(db),
  };
  syncReposByDb.set(db, created);
  return created;
}

export function getSyncConflictRepository(
  services: Services
): SyncConflictRepository | null {
  return services.db ? syncReposFor(services.db).conflict : null;
}

export function getSyncStatusRepository(
  services: Services
): SyncStatusRepository | null {
  return services.db ? syncReposFor(services.db).status : null;
}
