// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { Services } from '../../types/serviceManager';
import type { RepositoryManager } from '../../repositories/RepositoryManager';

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
