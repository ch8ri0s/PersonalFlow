// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service slice for handler-owned repository accessors.
 *
 * Replaces the deprecated `Services` aggregate for `handlerRepo` /
 * sync-repo helpers so call sites only depend on `db` + optional
 * composition-root `repositoryManager`.
 */

import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { RepositoryManager } from '../../repositories/RepositoryManager';

export interface HandlerRepoServices {
  db: IDatabaseAccess | null;
  /**
   * Optional composition root for handler-owned repositories.
   * Absent in tests and partial bags — callers must fall back to `new` + `db`.
   */
  repositoryManager?: RepositoryManager | null;
}
