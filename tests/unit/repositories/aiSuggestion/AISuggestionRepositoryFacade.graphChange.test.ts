// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 80.3 (AD-28) — every suggestion write announces itself.
 *
 * The repository is the one choke point all suggestion creation paths share
 * (approval service, gmail scan, email-tag runner, LinkedIn DMA, career
 * backfill), so it emits `entity_type: 'suggestion'` through the injected
 * `GraphChangePort`. Story 80.4's Inbox subscribes to that type.
 *
 * Real in-memory SQLite with the migration-built schema; a recording port.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  AISuggestionRepository,
  type CreateSuggestionInput,
} from '../../../../src/repositories/AISuggestionRepository';
import {
  createRecordingGraphChangePort,
  withAfterCommitDelivery,
  type RecordingGraphChangePort,
} from '../../../../src/services/kg/graphChange';
import { up as fixAiSuggestionsSchemaUp } from '../../../../src/database/migrations/20260218100000-fix-ai-suggestions-schema';
import { up as widenJobChangeUp } from '../../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';

function createTestDatabase(): Database.Database {
  const db = new Database(':memory:');
  const migrationDb = db as unknown as BetterSqlite3Ciphers.Database;
  fixAiSuggestionsSchemaUp(migrationDb);
  widenJobChangeUp(migrationDb);
  db.exec(`
    CREATE TABLE ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      before_json TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    -- DW-366: redactContact reaches owned Email / Phone rows via relations.
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      is_current INTEGER NOT NULL DEFAULT 1
    );
  `);
  return db;
}

function createDatabaseAccess(db: Database.Database): any {
  return {
    db,
    withTransaction: <T>(callback: () => T): T => callback(),
    exec: (sql: string) => db.exec(sql),
  };
}

const input = (
  overrides: Partial<CreateSuggestionInput> = {}
): CreateSuggestionInput => ({
  suggestionType: 'contact',
  payload: { first_name: 'Ada' },
  confidence: 0.8,
  sourceContext: 'gmail_scan',
  ...overrides,
});

describe('AISuggestionRepository graph-change announcements (Story 80.3)', () => {
  let db: Database.Database;
  let port: RecordingGraphChangePort;
  let repo: AISuggestionRepository;

  beforeEach(() => {
    db = createTestDatabase();
    port = createRecordingGraphChangePort();
    repo = new AISuggestionRepository(createDatabaseAccess(db), {
      graphChangePort: port,
    });
    (repo as any).clearCache?.();
  });

  afterEach(() => {
    (repo as any).clearCache?.();
    db.close();
  });

  it('create announces the new suggestion as created', async () => {
    const row = await repo.create(input());

    expect(port.changes).toEqual([
      { entity_type: 'suggestion', operation: 'created', entity_ids: [row.id] },
    ]);
  });

  it('createMany announces every created id in one change', async () => {
    const rows = await repo.createMany([input(), input({ confidence: 0.9 })]);

    expect(port.changes).toEqual([
      {
        entity_type: 'suggestion',
        operation: 'created',
        entity_ids: rows.map((r) => r.id),
      },
    ]);
  });

  it('a create the schema rejects announces nothing', async () => {
    await expect(
      repo.create(input({ suggestionType: 'not_a_real_type' as never }))
    ).rejects.toThrow();
    expect(port.changes).toEqual([]);
  });

  it('redactContact announces the redacted suggestions as updated (DW-335)', async () => {
    const linked = await repo.create(input());
    await repo.create(input({ payload: { first_name: 'Other' } }));
    repo.createAuditEntrySync(linked.id, 'entity_created', 'u1', 'contact-1');
    port.clear();

    repo.redactContact('contact-1');

    expect(port.changes).toEqual([
      {
        entity_type: 'suggestion',
        operation: 'updated',
        entity_ids: [linked.id],
      },
    ]);
  });

  it('redactContact with nothing left to redact announces nothing', async () => {
    const linked = await repo.create(input());
    repo.createAuditEntrySync(linked.id, 'entity_created', 'u1', 'contact-1');
    repo.redactContact('contact-1');
    port.clear();

    repo.redactContact('contact-1');

    expect(port.changes).toEqual([]);
  });

  it('createMany of nothing announces nothing', async () => {
    await repo.createMany([]);
    expect(port.changes).toEqual([]);
  });

  it.each(['approve', 'dismiss', 'defer'] as const)(
    '%s announces the suggestion as updated',
    async (action) => {
      const row = await repo.create(input());
      port.clear();

      await repo[action](row.id, 'user-1');

      expect(port.changes).toEqual([
        {
          entity_type: 'suggestion',
          operation: 'updated',
          entity_ids: [row.id],
        },
      ]);
    }
  );

  it('a stale status change (already reviewed) announces nothing', async () => {
    const row = await repo.create(input());
    await repo.approve(row.id, 'user-1');
    port.clear();

    await expect(repo.dismiss(row.id, 'user-1')).resolves.toBeNull();
    expect(port.changes).toEqual([]);
  });

  it.each(['bulkDismiss'] as const)(
    '%s announces the requested ids when any row changed, nothing otherwise',
    async (action) => {
      const a = await repo.create(input());
      const b = await repo.create(input());
      port.clear();

      await expect(repo[action]([a.id, b.id], 'user-1')).resolves.toBe(2);
      expect(port.changes).toEqual([
        {
          entity_type: 'suggestion',
          operation: 'updated',
          entity_ids: [a.id, b.id],
        },
      ]);

      port.clear();
      await expect(repo[action]([a.id, b.id], 'user-1')).resolves.toBe(0);
      expect(port.changes).toEqual([]);
    }
  );

  it('update and updatePayload announce updated; a missing row announces nothing', async () => {
    const row = await repo.create(input());
    port.clear();

    await repo.updatePayload(row.id, { first_name: 'Grace' });
    await repo.update(row.id, { confidence: 0.95 });
    await repo.updatePayload('missing-id', { first_name: 'Nobody' });

    expect(port.changes).toEqual([
      { entity_type: 'suggestion', operation: 'updated', entity_ids: [row.id] },
      { entity_type: 'suggestion', operation: 'updated', entity_ids: [row.id] },
    ]);
  });

  it('delete announces deleted only when a row went away', async () => {
    const row = await repo.create(input());
    port.clear();

    await expect(repo.delete(row.id)).resolves.toBe(true);
    await expect(repo.delete(row.id)).resolves.toBe(false);

    expect(port.changes).toEqual([
      { entity_type: 'suggestion', operation: 'deleted', entity_ids: [row.id] },
    ]);
  });

  it('clearBySource announces a synthetic per-source id (bulk delete has no ids)', async () => {
    await repo.create(input({ sourceContext: 'gmail_scan' }));
    port.clear();

    await expect(repo.clearBySource('gmail_scan')).resolves.toBe(1);
    await expect(repo.clearBySource('gmail_scan')).resolves.toBe(0);

    expect(port.changes).toEqual([
      {
        entity_type: 'suggestion',
        operation: 'deleted',
        entity_ids: ['clear:gmail_scan'],
      },
    ]);
  });

  it('archiveStale announces a synthetic id when it archived anything', async () => {
    await repo.create(input());
    port.clear();

    // A negative age puts the cutoff in the future: every pending row is stale.
    await expect(repo.archiveStale(-1)).resolves.toBe(1);
    await expect(repo.archiveStale(-1)).resolves.toBe(0);

    expect(port.changes).toEqual([
      {
        entity_type: 'suggestion',
        operation: 'updated',
        entity_ids: ['archive-stale'],
      },
    ]);
  });

  it('a create inside a rolled-back TransactionManager scope is never delivered', async () => {
    const delivered = createRecordingGraphChangePort();
    const scoped = new AISuggestionRepository(createDatabaseAccess(db), {
      graphChangePort: withAfterCommitDelivery(delivered),
    });
    const tm = new TransactionManager({
      beginTransaction: () => db.exec('BEGIN'),
      commit: () => db.exec('COMMIT'),
      rollback: () => db.exec('ROLLBACK'),
    } as any);

    await expect(
      tm.withTransaction(async () => {
        await scoped.create(input());
        throw new Error('roll back');
      })
    ).rejects.toThrow('roll back');
    expect(delivered.changes).toEqual([]);

    await tm.withTransaction(async () => {
      await scoped.create(input());
    });
    expect(delivered.changes.map((c) => c.operation)).toEqual(['created']);
  });

  it('defaults to the no-op port (MCP, CLI, tests)', async () => {
    const plain = new AISuggestionRepository(createDatabaseAccess(db));
    await expect(plain.create(input())).resolves.toMatchObject({
      status: 'pending',
    });
    expect(port.changes).toEqual([]);
  });
});
