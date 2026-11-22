// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 — the agent scope is an optional trailing parameter: without
 * it, every touched read runs exactly the SQL it ran before (UI paths are
 * unchanged). The unscoped SQL is pinned by snapshot; the scoped SQL must
 * carry the scope.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  logError: vi.fn(),
}));

import { EntityQueryRepository } from '../../../src/repositories/entity/EntityQueryRepository';
import { RelationQueryRepository } from '../../../src/repositories/relation/RelationQueryRepository';
import { CrmSummaryRepository } from '../../../src/repositories/CrmSummaryRepository';
import { GapRollupRepository } from '../../../src/repositories/GapRollupRepository';
import { EntityQueryBuilder } from '../../../src/services/kg/query/EntityQueryBuilder';
import { createAgentReadScope } from '../../../src/types/kg/agentReadScope';

/** An IDatabaseAccess that records every prepared SQL and returns no rows. */
function recordingDb() {
  const sql: string[] = [];
  const stmt = {
    all: () => [],
    get: () => undefined,
    run: () => ({ changes: 0 }),
  };
  const db: Record<string, unknown> = {
    prepare: (text: string) => {
      sql.push(text);
      return stmt;
    },
    all: async () => [],
    get: async () => undefined,
    exec: () => undefined,
    isConnected: () => true,
  };
  // BaseRepository prepares through the raw handle (`db.db`).
  db.db = db;
  return { db: db as any, sql };
}

const scope = createAgentReadScope();

function capture(run: (db: any) => unknown): string[] {
  const { db, sql } = recordingDb();
  run(db);
  return sql;
}

async function captureAsync(run: (db: any) => Promise<unknown>) {
  const { db, sql } = recordingDb();
  await run(db);
  return sql.filter((s) => !s.startsWith('PRAGMA'));
}

describe('unscoped SQL is unchanged (Story 72.5)', () => {
  it('EntityQueryRepository: searchScored, batchGetByIds, getTypesByIds', () => {
    const unscoped = capture((db) => {
      const repo = new EntityQueryRepository(db);
      repo.searchScored({ query: 'Ada', entity_types: ['Contact'], limit: 5 });
      repo.batchGetByIds(['a', 'b']);
      repo.getTypesByIds(['a']);
    });
    expect(unscoped).toMatchSnapshot();
    for (const text of unscoped)
      expect(text).not.toContain('entity_sensitivity');

    const scoped = capture((db) => {
      const repo = new EntityQueryRepository(db);
      repo.searchScored({ query: 'Ada', limit: 5 }, scope);
      repo.batchGetByIds(['a'], scope);
      repo.getTypesByIds(['a'], scope);
    });
    expect(scoped).toHaveLength(3);
    for (const text of scoped) expect(text).toContain('entity_sensitivity');
  });

  it('RelationQueryRepository.getEntityRelationsByDirection', () => {
    const unscoped = capture((db) => {
      const repo = new RelationQueryRepository(db);
      for (const d of ['outgoing', 'incoming', 'both'] as const) {
        repo.getEntityRelationsByDirection('a', d);
      }
    });
    expect(unscoped).toEqual([
      'SELECT * FROM relations WHERE from_entity_id = ? AND is_current = 1',
      'SELECT * FROM relations WHERE to_entity_id = ? AND is_current = 1',
      'SELECT * FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1',
    ]);
    const scoped = capture((db) =>
      new RelationQueryRepository(db).getEntityRelationsByDirection(
        'a',
        'both',
        scope
      )
    );
    expect(scoped[0]).toContain('entity_sensitivity');
  });

  it('CrmSummaryRepository and GapRollupRepository', () => {
    const unscoped = capture((db) => {
      const crm = new CrmSummaryRepository(db);
      crm.getRelationshipCount();
      crm.getOrphanCount();
      crm.getMissingInfoCount();
      crm.getTopTags();
      const gaps = new GapRollupRepository(db);
      gaps.getContacts();
      gaps.getConnectedContactIds();
      gaps.getPresenceRelations();
      gaps.getNoteTimestamps();
    });
    expect(unscoped).toMatchSnapshot();
    for (const text of unscoped)
      expect(text).not.toContain('entity_sensitivity');

    const scoped = capture((db) => {
      const crm = new CrmSummaryRepository(db);
      crm.getRelationshipCount(scope);
      crm.getOrphanCount(scope);
      crm.getMissingInfoCount(scope);
      crm.getTopTags(scope);
      const gaps = new GapRollupRepository(db);
      gaps.getContacts(scope);
      gaps.getConnectedContactIds(scope);
      gaps.getPresenceRelations(scope);
      gaps.getNoteTimestamps(scope);
    });
    for (const text of scoped) expect(text).toContain('entity_sensitivity');
  });

  it('EntityQueryBuilder.buildEntityQuery and countEntities', async () => {
    const unscoped = await captureAsync(async (db) => {
      const builder = new EntityQueryBuilder(db);
      await builder.buildEntityQuery(
        { type: 'Contact', is_current: true } as never,
        { limit: 5 }
      );
      await builder.countEntities({ type: 'Company' } as never);
    });
    expect(unscoped).toMatchSnapshot();
    for (const text of unscoped)
      expect(text).not.toContain('entity_sensitivity');

    const scoped = await captureAsync(async (db) => {
      const builder = new EntityQueryBuilder(db);
      await builder.buildEntityQuery(
        { type: 'Contact' } as never,
        { limit: 5 },
        scope
      );
    });
    expect(scoped).toHaveLength(2);
    for (const text of scoped) expect(text).toContain('entity_sensitivity');
  });
});
