// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { HandlerRepoServices } from './handler-repo-services.types';
import type { RepositoryManager } from '../../repositories/RepositoryManager';
import { SyncConflictRepository } from '../../repositories/SyncConflictRepository';
import { SyncStatusRepository } from '../../repositories/SyncStatusRepository';

const syncReposByDb = new WeakMap<
  IDatabaseAccess,
  { conflict: SyncConflictRepository; status: SyncStatusRepository }
>();

/**
 * Prefer the composition-root RepositoryManager; fall back to a one-off
 * construct when tests (or boot) supply only `db`.
 */
export function handlerRepo<T>(
  services: HandlerRepoServices,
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
  services: HandlerRepoServices
): SyncConflictRepository | null {
  return handlerRepo(
    services,
    (rm) => rm.getSyncConflictRepository(),
    (db) => syncReposFor(db).conflict
  );
}

export function getSyncStatusRepository(
  services: HandlerRepoServices
): SyncStatusRepository | null {
  return handlerRepo(
    services,
    (rm) => rm.getSyncStatusRepository(),
    (db) => syncReposFor(db).status
  );
}
