// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 — approval audit rows: `recordApprovalRow` writes one row per
 * touched row with its before-value, and `getAuditHistory` returns it parsed,
 * in write order even within the same millisecond.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import { AISuggestionRepository } from '../../../../src/repositories/AISuggestionRepository';
import { REDACTED_SUGGESTION_PAYLOAD } from '../../../../src/repositories/aiSuggestion/AISuggestion.types';
import { up as fixAiSuggestionsSchemaUp } from '../../../../src/database/migrations/20260218100000-fix-ai-suggestions-schema';
import { up as widenAgentKindsUp } from '../../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';

function createTestDatabase(): Database.Database {
  const db = new Database(':memory:');
  const migrationDb = db as unknown as BetterSqlite3Ciphers.Database;
  fixAiSuggestionsSchemaUp(migrationDb);
  db.exec(`
    CREATE TABLE ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE CASCADE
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
  widenAgentKindsUp(migrationDb);
  return db;
}

describe('AISuggestionAuditRepository approval rows (Story 77.6)', () => {
  let db: Database.Database;
  let repo: AISuggestionRepository;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-24T10:00:00.000Z'));
    db = createTestDatabase();
    repo = new AISuggestionRepository({
      db,
      withTransaction: <T>(callback: () => T): T => callback(),
      exec: (sql: string) => db.exec(sql),
    } as never);
    (repo as any).clearCache?.();
  });

  afterEach(() => {
    vi.useRealTimers();
    (repo as any).clearCache?.();
    db.close();
  });

  it('records created, changed and deleted rows and reads them back in write order', async () => {
    const suggestion = await repo.create({
      suggestionType: 'contact',
      payload: { first_name: 'Ada' },
      confidence: 0.8,
    });
    const before = { table: 'entities', row: { id: 'c1', name: 'Ada' } };

    repo.recordApprovalRow({
      suggestion_id: suggestion.id,
      action: 'entity_created',
      user_id: 'u1',
      entity_id: 'r1',
      before_json: null,
    });
    repo.recordApprovalRow({
      suggestion_id: suggestion.id,
      action: 'entity_updated',
      user_id: 'u1',
      entity_id: 'c1',
      before_json: before,
    });
    repo.recordApprovalRow({
      suggestion_id: suggestion.id,
      action: 'entity_deleted',
      user_id: 'u1',
      entity_id: 'o1',
      before_json: { table: 'observations', row: { id: 'o1' } },
    });

    const history = await repo.getAuditHistory(suggestion.id);

    expect(
      history.map((a) => [a.action, a.entityId, a.userId, a.beforeJson])
    ).toEqual([
      ['created', undefined, undefined, undefined],
      ['entity_created', 'r1', 'u1', undefined],
      ['entity_updated', 'c1', 'u1', before],
      [
        'entity_deleted',
        'o1',
        'u1',
        { table: 'observations', row: { id: 'o1' } },
      ],
    ]);
    expect(
      db
        .prepare(
          `SELECT before_json FROM ai_suggestion_audit WHERE entity_id = 'r1'`
        )
        .get()
    ).toEqual({ before_json: null });
  });

  /** Two suggestions about contact c1 (created + updated), one about c2. */
  async function seedTwoContacts() {
    const created = await repo.create({
      suggestionType: 'contact',
      payload: { first_name: 'Ada' },
      confidence: 0.8,
    });
    const updated = await repo.create({
      suggestionType: 'contact',
      payload: { kind: 'linkedin_field_conflict', entity_id: 'c1' },
      confidence: 0.8,
    });
    const other = await repo.create({
      suggestionType: 'contact',
      payload: { first_name: 'Grace' },
      confidence: 0.8,
    });
    // Production shape: `approved` carries the payload and no entity_id.
    for (const s of [created, updated, other]) {
      repo.createAuditEntrySync(
        s.id,
        'approved',
        'u1',
        undefined,
        JSON.stringify(s.payload)
      );
    }
    repo.recordApprovalRow({
      suggestion_id: created.id,
      action: 'entity_created',
      user_id: 'u1',
      entity_id: 'c1',
      before_json: null,
    });
    repo.recordApprovalRow({
      suggestion_id: updated.id,
      action: 'entity_updated',
      user_id: 'u1',
      entity_id: 'c1',
      before_json: { table: 'entities', row: { id: 'c1' } },
    });
    repo.recordApprovalRow({
      suggestion_id: other.id,
      action: 'entity_created',
      user_id: 'u1',
      entity_id: 'c2',
      before_json: null,
    });
    return { created, updated, other };
  }

  const rowsOf = (suggestionId: string) =>
    db
      .prepare(
        `SELECT action, user_id, entity_id, suggestion_id, created_at,
                original_payload, before_json
           FROM ai_suggestion_audit WHERE suggestion_id = ? ORDER BY rowid`
      )
      .all(suggestionId) as Array<Record<string, unknown>>;
  const payloadOf = (id: string) =>
    (
      db.prepare(`SELECT payload FROM ai_suggestions WHERE id = ?`).get(id) as {
        payload: string;
      }
    ).payload;

  it('redactContact clears every linked suggestion in one go and keeps the trail (DW-335)', async () => {
    const { created, updated, other } = await seedTwoContacts();
    const otherBefore = {
      rows: rowsOf(other.id),
      payload: payloadOf(other.id),
    };
    const trail = (rows: Array<Record<string, unknown>>) =>
      rows.map(({ original_payload, before_json, ...rest }) => rest);
    const createdTrail = trail(rowsOf(created.id));

    const counts = repo.redactContact('c1');

    // The entity_updated row (its before_json) plus the two `approved` rows
    // (their payload copies); both suggestion payloads.
    expect(counts).toMatchObject({ audit_rows: 3, suggestions: 2 });
    expect(counts.suggestion_ids).toHaveLength(2);
    for (const s of [created, updated]) {
      expect(rowsOf(s.id).every((r) => r.original_payload === null)).toBe(true);
      expect(rowsOf(s.id).every((r) => r.before_json === null)).toBe(true);
      expect(payloadOf(s.id)).toBe(REDACTED_SUGGESTION_PAYLOAD);
    }
    expect(trail(rowsOf(created.id))).toEqual(createdTrail);
    expect({ rows: rowsOf(other.id), payload: payloadOf(other.id) }).toEqual(
      otherBefore
    );
    expect((await repo.findByIdAsEntity(created.id))?.payload).toEqual({
      redacted: true,
    });
    // Idempotent.
    expect(repo.redactContact('c1')).toEqual({
      audit_rows: 0,
      suggestions: 0,
      suggestion_ids: [],
    });
  });

  it('redactContact rolls back as a whole when one statement fails (DW-335)', async () => {
    const { created } = await seedTwoContacts();
    const before = { rows: rowsOf(created.id), payload: payloadOf(created.id) };
    const transactional = new AISuggestionRepository({
      db,
      withTransaction: <T>(callback: () => T): T => db.transaction(callback)(),
      exec: (sql: string) => db.exec(sql),
    } as never);
    db.exec(`CREATE TRIGGER fail_payload BEFORE UPDATE OF payload ON ai_suggestions
             BEGIN SELECT RAISE(ABORT, 'boom'); END;`);

    expect(() => transactional.redactContact('c1')).toThrow('boom');

    expect({
      rows: rowsOf(created.id),
      payload: payloadOf(created.id),
    }).toEqual(before);
  });

  it('findUnredactedDeletedContactIds lists deleted, un-redacted, non-merged contacts by id cursor (DW-335)', async () => {
    db.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL, is_current INTEGER NOT NULL);
      CREATE TABLE merge_history (id TEXT PRIMARY KEY, source_entity_ids TEXT NOT NULL, is_undone INTEGER DEFAULT 0);
    `);
    const addEntity = (id: string, type: string, current: number) =>
      db
        .prepare(`INSERT INTO entities (id, type, is_current) VALUES (?, ?, ?)`)
        .run(id, type, current);
    const audit = async (entityId: string) => {
      const s = await repo.create({
        suggestionType: 'contact',
        payload: { first_name: entityId },
        confidence: 0.8,
      });
      repo.createAuditEntrySync(s.id, 'approved', 'u1', undefined, '{"x":1}');
      repo.recordApprovalRow({
        suggestion_id: s.id,
        action: 'entity_created',
        user_id: 'u1',
        entity_id: entityId,
        before_json: null,
      });
    };
    addEntity('c-alive', 'Contact', 1);
    addEntity('c-del-1', 'Contact', 0);
    addEntity('c-del-2', 'Contact', 0);
    addEntity('c-merged', 'Contact', 0);
    addEntity('c-unmerged', 'Contact', 0);
    addEntity('co-del', 'Company', 0);
    for (const id of [
      'c-alive',
      'c-del-1',
      'c-del-2',
      'c-merged',
      'c-unmerged',
      'co-del',
    ]) {
      await audit(id);
    }
    db.prepare(
      `INSERT INTO merge_history (id, source_entity_ids, is_undone) VALUES
         ('m1', '["c-merged"]', 0), ('m2', '["c-unmerged"]', 1), ('m3', 'not json', 0)`
    ).run();

    expect(
      repo.findUnredactedDeletedContactIds({ after: '', limit: 10 })
    ).toEqual(['c-del-1', 'c-del-2', 'c-unmerged']);
    expect(
      repo.findUnredactedDeletedContactIds({ after: '', limit: 1 })
    ).toEqual(['c-del-1']);
    expect(
      repo.findUnredactedDeletedContactIds({ after: 'c-del-1', limit: 10 })
    ).toEqual(['c-del-2', 'c-unmerged']);

    repo.redactContact('c-del-1');
    expect(
      repo.findUnredactedDeletedContactIds({ after: '', limit: 10 })
    ).toEqual(['c-del-2', 'c-unmerged']);
  });
  /**
   * DW-366: an approval that changed c1's relation, observation and owned
   * Email (e1, linked by a non-current `has_email`), but never c1's own row.
   * c2 has a relation row of its own, and an Email e2.
   */
  async function seedIndirectRows() {
    const approval = await repo.create({
      suggestionType: 'contact',
      payload: { kind: 'employment_conflict', contact_id: 'c1' },
      confidence: 0.8,
    });
    const emailApproval = await repo.create({
      suggestionType: 'email',
      payload: { email: 'ada@analytical.test' },
      confidence: 0.8,
    });
    const other = await repo.create({
      suggestionType: 'contact',
      payload: { kind: 'employment_conflict', contact_id: 'c2' },
      confidence: 0.8,
    });
    for (const s of [approval, emailApproval, other]) {
      repo.createAuditEntrySync(
        s.id,
        'approved',
        'u1',
        undefined,
        JSON.stringify(s.payload)
      );
    }
    const changed = (
      suggestion_id: string,
      entity_id: string,
      before_json: Record<string, unknown>
    ) =>
      repo.recordApprovalRow({
        suggestion_id,
        action: 'entity_updated',
        user_id: 'u1',
        entity_id,
        before_json,
      });
    changed(approval.id, 'r-works', {
      table: 'relations',
      row: {
        id: 'r-works',
        from_entity_id: 'c1',
        to_entity_id: 'co1',
        relation_type: 'works_at',
      },
    });
    changed(approval.id, 'o1', {
      table: 'observations',
      row: { id: 'o1', entity_id: 'c1', content: 'Met at the Royal Society' },
    });
    changed(approval.id, 'e1', {
      table: 'entities',
      row: { id: 'e1', type: 'Email', name: 'ada@analytical.test' },
    });
    repo.recordApprovalRow({
      suggestion_id: emailApproval.id,
      action: 'entity_created',
      user_id: 'u1',
      entity_id: 'e1',
      before_json: null,
    });
    changed(other.id, 'r-other', {
      table: 'relations',
      row: {
        id: 'r-other',
        from_entity_id: 'c2',
        to_entity_id: 'co1',
        relation_type: 'works_at',
      },
    });
    changed(other.id, 'e2', {
      table: 'entities',
      row: { id: 'e2', type: 'Email', name: 'grace@navy.test' },
    });
    db.exec(`
      INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, is_current) VALUES
        ('h1', 'c1', 'e1', 'has_email', 0),
        ('h2', 'c2', 'e2', 'has_email', 1);
    `);
    return { approval, emailApproval, other };
  }

  it('redactContact reaches rows whose before_json names the contact and rows of its owned Email (DW-366)', async () => {
    const { approval, emailApproval, other } = await seedIndirectRows();
    const otherBefore = {
      rows: rowsOf(other.id),
      payload: payloadOf(other.id),
    };
    const trail = (rows: Array<Record<string, unknown>>) =>
      rows.map(({ original_payload, before_json, ...rest }) => rest);
    const approvalTrail = trail(rowsOf(approval.id));

    const counts = repo.redactContact('c1');

    // 3 before_json rows + 2 `approved` payload copies; both suggestions.
    expect(counts).toMatchObject({ audit_rows: 5, suggestions: 2 });
    expect([...counts.suggestion_ids].sort()).toEqual(
      [approval.id, emailApproval.id].sort()
    );
    for (const s of [approval, emailApproval]) {
      expect(rowsOf(s.id).every((r) => r.original_payload === null)).toBe(true);
      expect(rowsOf(s.id).every((r) => r.before_json === null)).toBe(true);
      expect(payloadOf(s.id)).toBe(REDACTED_SUGGESTION_PAYLOAD);
    }
    expect(trail(rowsOf(approval.id))).toEqual(approvalTrail);
    expect({ rows: rowsOf(other.id), payload: payloadOf(other.id) }).toEqual(
      otherBefore
    );
    // Idempotent.
    expect(repo.redactContact('c1')).toEqual({
      audit_rows: 0,
      suggestions: 0,
      suggestion_ids: [],
    });
  });

  it('redactContact reads a malformed before_json as empty instead of failing (DW-366)', async () => {
    const s = await repo.create({
      suggestionType: 'contact',
      payload: { first_name: 'Ada' },
      confidence: 0.8,
    });
    db.prepare(
      `INSERT INTO ai_suggestion_audit (id, suggestion_id, action, user_id, entity_id, before_json)
       VALUES ('bad', ?, 'entity_updated', 'u1', 'x1', '{not json')`
    ).run(s.id);

    expect(() => repo.redactContact('c1')).not.toThrow();
    expect(payloadOf(s.id)).not.toBe(REDACTED_SUGGESTION_PAYLOAD);
  });

  it('findUnredactedDeletedContactIds counts before_json and owned-Email rows; a second run finds nothing (DW-366)', async () => {
    db.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL, is_current INTEGER NOT NULL);
      CREATE TABLE merge_history (id TEXT PRIMARY KEY, source_entity_ids TEXT NOT NULL, is_undone INTEGER DEFAULT 0);
      INSERT INTO entities (id, type, is_current) VALUES
        ('c1', 'Contact', 0), ('c2', 'Contact', 1), ('co1', 'Company', 1),
        ('e1', 'Email', 1), ('e2', 'Email', 1);
    `);
    await seedIndirectRows();

    // No audit row names c1 as entity_id: only the DW-366 paths find it.
    expect(
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM ai_suggestion_audit WHERE entity_id = 'c1'`
        )
        .get()
    ).toEqual({ n: 0 });
    expect(
      repo.findUnredactedDeletedContactIds({ after: '', limit: 10 })
    ).toEqual(['c1']);
    expect(
      repo.findUnredactedDeletedContactIds({ after: 'c1', limit: 10 })
    ).toEqual([]);

    repo.redactContact('c1');

    expect(
      repo.findUnredactedDeletedContactIds({ after: '', limit: 10 })
    ).toEqual([]);
  });

  it('findUnredactedDeletedContactIds skips a merged-away contact found only through DW-366 paths', async () => {
    db.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL, is_current INTEGER NOT NULL);
      CREATE TABLE merge_history (id TEXT PRIMARY KEY, source_entity_ids TEXT NOT NULL, is_undone INTEGER DEFAULT 0);
      INSERT INTO entities (id, type, is_current) VALUES ('c1', 'Contact', 0);
      INSERT INTO merge_history (id, source_entity_ids, is_undone) VALUES ('m1', '["c1"]', 0);
    `);
    await seedIndirectRows();

    expect(
      repo.findUnredactedDeletedContactIds({ after: '', limit: 10 })
    ).toEqual([]);
  });
});
