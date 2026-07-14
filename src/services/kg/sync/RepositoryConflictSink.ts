// SPDX-License-Identifier: EUPL-1.2
/**
 * RepositoryConflictSink -- the production `ConflictSink` (Story 53.2, Task
 * 3.3), wrapping `SyncConflictRepository` behind the interface `SyncEngine`
 * depends on. Kept a thin adapter: all persistence logic lives in the
 * repository so it stays independently testable and reusable outside the
 * engine (e.g. the Review Inbox IPC handlers read through the same
 * repository, not through this sink).
 *
 * @module sync/RepositoryConflictSink
 */

import type { ConflictOutcome, ConflictSink } from './SyncConnector.types';
import type { SyncConflictRepository } from './SyncConflictRepository';

export class RepositoryConflictSink implements ConflictSink {
  constructor(private readonly repo: SyncConflictRepository) {}

  async record(outcome: ConflictOutcome): Promise<void> {
    this.repo.upsertOpen(outcome);
  }

  async supersede(source: string, ident: string): Promise<void> {
    this.repo.supersedeOpen(source, ident);
  }

  async openIdents(source: string): Promise<Set<string>> {
    return new Set(this.repo.listOpen({ source }).map((c) => c.ident));
  }
}
