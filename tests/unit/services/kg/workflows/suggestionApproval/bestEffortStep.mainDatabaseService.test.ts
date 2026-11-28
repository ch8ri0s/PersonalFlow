// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-336 — the best-effort step's failure paths on the PRODUCTION
 * transaction stack (`MainDatabaseService` / `NestedTransactionStack`) over
 * real SQLite:
 *
 * - a `ROLLBACK TO` that throws must not leave the approval transaction open.
 *   The stack keeps its depth when the SQL fails, so the approval's single
 *   outer rollback would otherwise roll back only to the savepoint;
 * - a step error that made SQLite end the whole transaction
 *   (`RAISE(ROLLBACK)`) fails the approval instead of letting it continue in
 *   autocommit.
 *
 * Either way the approval fails cleanly: nothing it wrote is kept, the
 * suggestion stays pending, the stack is back at depth 0, and the next
 * approval on the same connection works.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('../../../../../../src/electron/appSetup', () => ({
  paths: { dbPath: '/mock/data/database.db' },
}));
vi.mock(
  '../../../../../../src/services/database/security/DatabaseEncryptionService',
  () => ({
    DatabaseEncryptionService: { isEncryptionEnabled: () => false },
  })
);

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import { MainDatabaseService } from '../../../../../../src/main/db/MainDatabaseService';
import { SuggestionApprovalService } from '../../../../../../src/services/kg/workflows/SuggestionApprovalService';
import { KG_SCHEMA } from '../../../../../setup/testSchema';
import { up as baseSuggestionsUp } from '../../../../../../src/database/migrations/20260210000000-add-ai-suggestions-tables';
import { up as widenJobChangeUp } from '../../../../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';
import { up as widenAgentKindsUp } from '../../../../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';

describe('best-effort step failure paths on MainDatabaseService (DW-336)', () => {
  let raw: Database.Database;
  let svc: MainDatabaseService;
  let nextId = 0;

  beforeEach(async () => {
    raw = new Database(':memory:');
    raw.pragma('foreign_keys = ON');
    raw.exec(KG_SCHEMA);
    const migrationDb = raw as unknown as BetterSqlite3Ciphers.Database;
    await baseSuggestionsUp(migrationDb);
    widenJobChangeUp(migrationDb);
    widenAgentKindsUp(migrationDb);
    svc = new MainDatabaseService('/tmp/pf-best-effort-test.db');
    // Inject an in-memory connection: initialize() would open a file on disk.
    (svc as unknown as { _db: Database.Database })._db = raw;
  });

  afterEach(() => {
    raw.close();
  });

  /** Entity and relationship writes on the same connection, as in the app. */
  function service(): SuggestionApprovalService {
    const entityService = {
      createEntity: vi.fn(async (type: string) => {
        const id = `${type.toLowerCase()}-${++nextId}`;
        raw
          .prepare(`INSERT INTO entities (id, type, name) VALUES (?, ?, ?)`)
          .run(id, type, id);
        return { success: true, data: { id, type } };
      }),
    };
    const relationshipService = {
      createRelation: vi.fn(
        async (o: { from: string; to: string; type: string }) => {
          const id = `rel-${++nextId}`;
          raw
            .prepare(
              `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type)
               VALUES (?, ?, ?, ?)`
            )
            .run(id, o.from, o.to, o.type);
          return { success: true, data: { id } };
        }
      ),
    };
    return new SuggestionApprovalService(svc, {
      entityService: entityService as never,
      relationshipService: relationshipService as never,
    });
  }

  function insertSuggestion(id: string): void {
    raw
      .prepare(
        `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, source_context)
         VALUES (?, 'contact', ?, 0.8, 'gmail_scan')`
      )
      .run(
        id,
        JSON.stringify({ first_name: 'Ada', email: `${id}@analytical.test` })
      );
  }

  const status = (id: string) =>
    (
      raw.prepare(`SELECT status FROM ai_suggestions WHERE id = ?`).get(id) as {
        status: string;
      }
    ).status;
  const entityCount = () =>
    (raw.prepare(`SELECT COUNT(*) AS n FROM entities`).get() as { n: number })
      .n;

  function expectCleanFailure(
    result: { success: boolean },
    suggestionId: string
  ): void {
    expect(result.success).toBe(false);
    expect(raw.inTransaction).toBe(false);
    expect(svc.getTransactionDepth()).toBe(0);
    expect(entityCount()).toBe(0);
    expect(status(suggestionId)).toBe('pending');
  }

  async function expectNextApprovalWorks(): Promise<void> {
    insertSuggestion('s-next');
    const next = await service().approveSuggestion('s-next', 'u1');
    expect(next.error).toBeUndefined();
    expect(status('s-next')).toBe('approved');
    expect(svc.getTransactionDepth()).toBe(0);
  }

  it('a ROLLBACK TO that throws does not leave the approval transaction open', async () => {
    insertSuggestion('s-1');
    // The relation fails, so the step rolls its savepoint back; that
    // rollback throws once (the stack keeps depth 2, as on a real failure).
    raw.exec(`CREATE TRIGGER fail_rel BEFORE INSERT ON relations
              BEGIN SELECT RAISE(ABORT, 'relation refused'); END;`);
    const rollback = vi.spyOn(svc, 'rollbackTransaction');
    rollback.mockImplementationOnce(() => {
      throw new Error('ROLLBACK TO failed');
    });

    const result = await service().approveSuggestion('s-1', 'u1');

    expectCleanFailure(result, 's-1');
    raw.exec(`DROP TRIGGER fail_rel`);
    rollback.mockRestore();
    await expectNextApprovalWorks();
  });

  it('a step error that ended the whole transaction fails the approval', async () => {
    insertSuggestion('s-1');
    raw.exec(`CREATE TRIGGER abort_tx BEFORE INSERT ON relations
              BEGIN SELECT RAISE(ROLLBACK, 'whole transaction aborted'); END;`);

    const result = await service().approveSuggestion('s-1', 'u1');

    expectCleanFailure(result, 's-1');
    raw.exec(`DROP TRIGGER abort_tx`);
    await expectNextApprovalWorks();
  });

  it('a relation that fails normally rolls only the step back', async () => {
    insertSuggestion('s-1');
    raw.exec(`CREATE TRIGGER fail_rel BEFORE INSERT ON relations
              BEGIN SELECT RAISE(ABORT, 'relation refused'); END;`);

    const result = await service().approveSuggestion('s-1', 'u1');

    expect(result.error).toBeUndefined();
    expect(status('s-1')).toBe('approved');
    expect(svc.getTransactionDepth()).toBe(0);
    expect(
      raw.prepare(`SELECT type FROM entities ORDER BY type`).all()
    ).toEqual([{ type: 'Contact' }]);
  });
});
