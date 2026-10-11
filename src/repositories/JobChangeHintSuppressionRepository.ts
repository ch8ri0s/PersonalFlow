// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.6 (Epic 55 — Freshness Cockpit): thin store over
 * `job_change_hint_suppressions`.
 *
 * Dismissing a job-change hint writes a permanent `(contact_id, sender_domain)`
 * suppression so the same mismatch never re-surfaces. `addSuppression` is
 * idempotent by construction — the UNIQUE index `(contact_id, sender_domain)`
 * backs `ON CONFLICT … DO NOTHING`, so a second dismiss of the same pair is a
 * no-op. `isSuppressed` is an index seek on that same unique key.
 *
 * Transaction-participating: it holds no internal try/catch. When a caller runs
 * it inside `withTransaction`, a DB error propagates and rolls the enclosing
 * transaction back rather than being silently swallowed here.
 */
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type {
  JobChangeHintSuppressionReaderLike,
  JobChangeHintSuppressionWriterLike,
  AddSuppressionInput,
} from './JobChangeHintSuppressionRepository.types';

export class JobChangeHintSuppressionRepository
  implements
    JobChangeHintSuppressionReaderLike,
    JobChangeHintSuppressionWriterLike
{
  constructor(private readonly db: IDatabaseAccess) {}

  /** True when `(contactId, senderDomain)` already has a suppression row. */
  isSuppressed(contactId: string, senderDomain: string): boolean {
    const stmt = this.db.prepare(`
      SELECT 1
      FROM job_change_hint_suppressions
      WHERE contact_id = ? AND sender_domain = ?
      LIMIT 1
    `);
    return stmt.get(contactId, senderDomain) !== undefined;
  }

  /**
   * Insert one suppression row, or do nothing when the `(contact_id,
   * sender_domain)` pair already exists. The freshly generated `id` is
   * discarded on conflict (the natural key, not the surrogate PK, dedups).
   */
  addSuppression(input: AddSuppressionInput): void {
    const stmt = this.db.prepare(`
      INSERT INTO job_change_hint_suppressions
        (id, contact_id, sender_domain, dismissed_by, suggestion_id)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(contact_id, sender_domain) DO NOTHING
    `);
    stmt.run(
      randomUUID(),
      input.contact_id,
      input.sender_domain,
      input.dismissed_by ?? null,
      input.suggestion_id ?? null
    );
  }
}
