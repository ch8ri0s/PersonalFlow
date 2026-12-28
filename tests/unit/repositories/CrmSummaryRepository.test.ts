// SPDX-License-Identifier: EUPL-1.2
/**
 * CrmSummaryRepository (Story 70.2): the four `crm-summary` metric reads on
 * real SQLite. Soft-delete, JSON-shape and direction filters are SQL
 * semantics a mocked `prepare` cannot prove.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { CrmSummaryRepository } from '../../../src/repositories/CrmSummaryRepository';
import { GapRollupRepository } from '../../../src/repositories/GapRollupRepository';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
  gapRollupSeeder,
  type GapRollupSeeder,
} from '../../helpers/gapRollupTestDb';

describe('CrmSummaryRepository', () => {
  let rawDb: Database.Database;
  let repo: CrmSummaryRepository;
  let seed: GapRollupSeeder;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    repo = new CrmSummaryRepository(gapRollupDbAccess(rawDb));
    seed = gapRollupSeeder(rawDb);

    seed.entity('c-orphan', 'Contact', { properties: { tags: ['vip'] } });
    seed.entity('c-linked', 'Contact', {
      properties: { emails: ['a@x.test'], tags: ['vip', 'tech'] },
    });
    seed.entity('c-incoming', 'Contact', {
      properties: { phones: ['+41 79'] },
    });
    seed.entity('c-deleted', 'Contact', { isCurrent: 0 });
    seed.entity('co-1', 'Company', { properties: { tags: ['vip'] } });
    seed.relation('r-1', 'c-linked', 'co-1', 'works_at');
    seed.relation('r-2', 'co-1', 'c-incoming', 'employs');
    seed.relation('r-ended', 'c-orphan', 'co-1', 'works_at', { isCurrent: 0 });
  });

  afterEach(() => {
    rawDb.close();
  });

  it('counts current relations only', () => {
    expect(repo.getRelationshipCount()).toBe(2);
  });

  it('counts contacts no current relation names, in either direction', () => {
    expect(repo.getOrphanCount()).toBe(1);
  });

  it('keeps the orphan predicate equal to the gap rollup', () => {
    seed.entity('c-soft-deleted', 'Contact', {
      deletedAt: '2026-03-01 00:00:00',
    });
    const rollup = new GapRollupRepository(gapRollupDbAccess(rawDb));
    const population = rollup.getContacts().length;
    const connected = rollup.getConnectedContactIds().length;
    expect(repo.getOrphanCount()).toBe(population - connected);
  });

  it('does not let the "I know them" marker connect a contact (Story 95.3)', () => {
    seed.entity('me', 'User');
    seed.relation('m-1', 'me', 'c-orphan', 'knows');
    expect(repo.getOrphanCount()).toBe(1);
    const rollup = new GapRollupRepository(gapRollupDbAccess(rawDb));
    expect(rollup.getConnectedContactIds()).not.toContain('c-orphan');
  });

  it('counts contacts with neither emails nor phones', () => {
    expect(repo.getMissingInfoCount()).toBe(1);
  });

  it('treats a non-array emails or tags and invalid properties JSON as no entries', () => {
    seed.entity('c-string-email', 'Contact', {
      properties: { emails: 'a@x.test' },
    });
    seed.entity('c-string-tags', 'Contact', {
      properties: { phones: ['+41 79'], tags: 'vip' },
    });
    rawDb
      .prepare(
        `INSERT INTO entities (id, type, properties) VALUES ('c-bad-json', 'Contact', '{not json')`
      )
      .run();

    // c-orphan, c-string-email and c-bad-json have no email/phone entries.
    expect(repo.getMissingInfoCount()).toBe(3);
    expect(repo.getTopTags()).toEqual([
      { tag: 'vip', count: 2 },
      { tag: 'tech', count: 1 },
    ]);
  });

  it('returns the five most-used contact tags, most used first', () => {
    for (const [index, tag] of ['a', 'b', 'c', 'd', 'e'].entries()) {
      seed.entity(`c-tag-${index}`, 'Contact', { properties: { tags: [tag] } });
    }
    const top = repo.getTopTags();
    expect(top).toHaveLength(5);
    expect(top[0]).toEqual({ tag: 'vip', count: 2 });
  });

  it('propagates an SQL error instead of reporting zero', () => {
    rawDb.exec('DROP TABLE relations');
    expect(() => repo.getRelationshipCount()).toThrow(/relations/);
  });

  it('does not support the BaseRepository CRUD surface', async () => {
    await expect(repo.create()).rejects.toThrow(/not supported/);
    await expect(repo.createMany()).rejects.toThrow(/not supported/);
    await expect(repo.findById()).rejects.toThrow(/not supported/);
    await expect(repo.findByIds()).rejects.toThrow(/not supported/);
    await expect(repo.update()).rejects.toThrow(/not supported/);
    await expect(repo.delete()).rejects.toThrow(/not supported/);
  });
});
