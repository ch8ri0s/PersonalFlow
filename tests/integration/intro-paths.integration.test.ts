// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.4 — intro paths on a fully migrated SQLite database, through the
 * production `SearchServiceFacade` (`kg:search:findAllPaths` /
 * `findPath`). Covers the I/O matrix, including the hidden-seed check (Gmail
 * and calendar interactions, inferred `met_at`, `participated_in`,
 * `task_for` and a `source = 'gmail'` row change nothing), and a
 * 1 s budget: 10,000 contacts (reachable and unreachable target) and a
 * 2,000-employee company hub.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../src/database/migrationConfig';
import {
  createDatabaseWrapper,
  createSearchServiceFacade,
} from '../helpers/facade-factory';
import { ContactInteractionRepository } from '../../src/repositories/ContactInteractionRepository';
import type { SearchServiceFacade } from '../../src/services/kg/SearchServiceFacade';

let db: BetterSqlite3.Database;
let search: SearchServiceFacade;
let seq = 0;

function entity(id: string, type = 'Contact', lastInteractionAt?: string) {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, last_interaction_at)
     VALUES (?, ?, ?, '{}', 1, ?)`
  ).run(id, type, id, lastInteractionAt ?? null);
  return id;
}

function relate(
  from: string,
  to: string,
  type: string,
  opts: { properties?: object; source?: string | null; isCurrent?: number } = {}
): string {
  const id = `rel-${++seq}`;
  db.prepare(
    `INSERT INTO relations
       (id, from_entity_id, to_entity_id, relation_type, properties, source, is_current)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    from,
    to,
    type,
    JSON.stringify(opts.properties ?? {}),
    opts.source === undefined ? null : opts.source,
    opts.isCurrent ?? 1
  );
  return id;
}

function mark(...ids: string[]) {
  for (const id of ids) relate('me', id, 'knows');
}

const worksAt = (person: string, company: string, current = true) =>
  relate(person, company, 'works_at', {
    properties: { is_current: current },
    source: 'manual',
  });

async function find(to = 'ben') {
  const result = await search.findAllPaths({ to_entity_id: to });
  expect(result.success).toBe(true);
  return result.data!;
}

const pathsOf = async (to = 'ben') => (await find(to)).paths.map((p) => p.path);

function seedTenThousand() {
  const count = 10_000;
  const insert = db.transaction(() => {
    const ent = db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, last_interaction_at)
       VALUES (?, ?, ?, '{}', 1, ?)`
    );
    const rel = db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, source, is_current)
       VALUES (?, ?, ?, ?, ?, 'manual', 1)`
    );
    for (let c = 0; c < 50; c++) ent.run(`co-${c}`, 'Company', `co-${c}`, null);
    const types = ['knows', 'colleague_of', 'classmate_of', 'family_of'];
    for (let i = 0; i < count; i++) {
      ent.run(
        `p-${i}`,
        'Contact',
        `p-${i}`,
        i % 3 ? null : `2026-0${(i % 9) + 1}-01`
      );
    }
    let r = 0;
    for (let i = 0; i < count; i++) {
      for (const step of [1, 7, 131]) {
        const j = (i + step) % count;
        rel.run(`bulk-${r++}`, `p-${i}`, `p-${j}`, types[(i + step) % 4], '{}');
      }
      if (i % 5 === 0) {
        rel.run(
          `bulk-${r++}`,
          `p-${i}`,
          `co-${i % 50}`,
          'works_at',
          JSON.stringify({ is_current: true })
        );
      }
    }
    const marker = db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current)
       VALUES (?, 'me', ?, 'knows', '{}', 1)`
    );
    for (let k = 0; k < 100; k++) marker.run(`mk-${k}`, `p-${k * 97}`);
  });
  insert();
}

/** Times one search; every budget case must answer within 1 s. */
async function timedFind(to: string) {
  const started = performance.now();
  const result = await search.findAllPaths({ to_entity_id: to });
  const elapsed = performance.now() - started;
  expect(result.success).toBe(true);
  return { data: result.data!, elapsed };
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  search = createSearchServiceFacade(db as never);
  await search.initialize();
  seq = 0;
  entity('me', 'User');
  for (const id of ['ana', 'ben', 'cleo', 'dan', 'x', 'y']) entity(id);
  entity('acme', 'Company');
});

afterEach(() => {
  db?.close();
  vi.restoreAllMocks();
});

describe('intro paths on a migrated database (Story 95.4)', () => {
  it('Direct: one path, ask Ana first (a NULL-source row counts)', async () => {
    mark('ana');
    const rel = relate('ana', 'ben', 'colleague_of');

    const data = await find();
    expect(data).toMatchObject({
      found: true,
      ask_first_id: 'ana',
      already_known: false,
      no_origins: false,
    });
    expect(data.paths).toHaveLength(1);
    expect(data.paths[0]).toMatchObject({
      path: ['ana', 'ben'],
      introductions: 1,
      weight: 1,
    });
    expect(data.paths[0].relations.map((r) => r.id)).toEqual([rel]);

    const best = await search.findPath({ to_entity_id: 'ben' });
    expect(best.data).toMatchObject({ found: true, path: ['ana', 'ben'] });
  });

  it('Two hops', async () => {
    mark('ana');
    relate('ana', 'cleo', 'knows');
    relate('cleo', 'ben', 'family_of');

    expect(await pathsOf()).toEqual([['ana', 'cleo', 'ben']]);
  });

  it('Ranking: strong+strong before medium+weak', async () => {
    mark('ana', 'dan');
    relate('ana', 'x', 'colleague_of');
    relate('x', 'ben', 'family_of');
    relate('dan', 'y', 'knows');
    relate('y', 'ben', 'neighbor_of');

    expect(await pathsOf()).toEqual([
      ['ana', 'x', 'ben'],
      ['dan', 'y', 'ben'],
    ]);
  });

  it('Recency tie: the origin contacted later comes first', async () => {
    db.prepare(`UPDATE entities SET last_interaction_at = ? WHERE id = ?`).run(
      '2026-12-01T00:00:00.000Z',
      'dan'
    );
    db.prepare(`UPDATE entities SET last_interaction_at = ? WHERE id = ?`).run(
      '2026-12-20T00:00:00.000Z',
      'ana'
    );
    mark('dan', 'ana');
    relate('dan', 'y', 'knows');
    relate('y', 'ben', 'knows');
    relate('ana', 'x', 'knows');
    relate('x', 'ben', 'knows');

    expect((await pathsOf()).map((p) => p[0])).toEqual(['ana', 'dan']);
  });

  it('Shared employer: one introduction, weak, company as a step', async () => {
    mark('ana');
    const a = worksAt('ana', 'acme');
    const b = worksAt('ben', 'acme');

    const data = await find();
    expect(data.paths).toHaveLength(1);
    expect(data.paths[0]).toMatchObject({
      path: ['ana', 'acme', 'ben'],
      introductions: 1,
      weight: 3,
    });
    expect(data.paths[0].relations.map((r) => r.id)).toEqual([a, b]);
  });

  it('Ended job: no path through the company', async () => {
    mark('ana');
    worksAt('ana', 'acme');
    worksAt('ben', 'acme', false);

    expect(await find()).toMatchObject({ found: false, paths: [] });
  });

  it('Already known', async () => {
    mark('ana', 'ben');
    relate('ana', 'ben', 'knows');

    expect(await find()).toMatchObject({
      already_known: true,
      found: false,
      paths: [],
    });
  });

  it('No origins', async () => {
    relate('ana', 'ben', 'knows');

    expect(await find()).toMatchObject({ no_origins: true, found: false });
  });

  it('No path within 4 introductions', async () => {
    for (const id of ['p1', 'p2', 'p3', 'p4']) entity(id);
    mark('ana');
    relate('ana', 'p1', 'knows');
    relate('p1', 'p2', 'knows');
    relate('p2', 'p3', 'knows');
    relate('p3', 'p4', 'knows');
    relate('p4', 'ben', 'knows');

    expect(await find()).toMatchObject({
      found: false,
      no_origins: false,
      already_known: false,
    });
  });

  it('Transit known: only [Cleo, Ben]', async () => {
    mark('ana', 'cleo');
    relate('ana', 'cleo', 'knows');
    relate('cleo', 'ben', 'knows');

    expect(await pathsOf()).toEqual([['cleo', 'ben']]);
  });

  it('Hidden seed: same paths, same order', async () => {
    mark('ana', 'dan');
    relate('ana', 'x', 'knows');
    relate('x', 'ben', 'knows');
    relate('dan', 'y', 'knows');
    relate('y', 'ben', 'knows');
    worksAt('cleo', 'acme');
    worksAt('ben', 'acme');
    const before = await find();
    expect(before.paths.map((p) => p.path)).toEqual([
      ['ana', 'x', 'ben'],
      ['dan', 'y', 'ben'],
    ]);

    // Gmail / calendar interactions: kept in history, never move recency.
    const interactions = new ContactInteractionRepository(
      createDatabaseWrapper(db as never)
    );
    interactions.recordInteraction({
      contact_id: 'dan',
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-12-27T10:00:00.000Z',
      source_ref: 'msg-1',
    });
    interactions.recordInteraction({
      contact_id: 'dan',
      source: 'calendar',
      interaction_type: 'meeting',
      occurred_at: '2026-12-27T11:00:00.000Z',
      source_ref: 'evt-1',
    });
    // Inferred and hidden edges that would make shorter paths.
    entity('meet', 'Meeting');
    entity('task', 'Task');
    relate('dan', 'ben', 'met_at', { source: 'inferred' });
    relate('dan', 'ben', 'knows', { source: 'inferred' });
    relate('dan', 'meet', 'participated_in');
    relate('ben', 'meet', 'participated_in');
    relate('task', 'ben', 'task_for');
    relate('dan', 'task', 'task_for');
    relate('ana', 'ben', 'colleague_of', { source: 'gmail' });
    relate('dan', 'cleo', 'knows', { source: 'calendar' });

    const after = await find();
    expect(after).toEqual(before);
  });

  it('answers within 1 s on 10,000 contacts', async () => {
    seedTenThousand();

    const started = performance.now();
    const result = await search.findAllPaths({ to_entity_id: 'p-5003' });
    const elapsed = performance.now() - started;

    expect(result.success).toBe(true);
    expect(result.data!.found).toBe(true);
    expect(result.data!.paths.length).toBeGreaterThan(0);
    expect(result.data!.paths.length).toBeLessThanOrEqual(5);
    expect(result.data!.paths.every((p) => p.introductions <= 4)).toBe(true);
    expect(elapsed).toBeLessThan(1000);
  }, 60_000);
  it('answers "no path" within 1 s when the target is out of reach of 10,000 contacts', async () => {
    seedTenThousand();
    // An island of 2,000 linked contacts with no marked origin in it.
    const insert = db.transaction(() => {
      const ent = db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, 'Contact', ?, '{}', 1)`
      );
      const rel = db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, source, is_current)
         VALUES (?, ?, ?, 'colleague_of', '{}', 'manual', 1)`
      );
      for (let i = 0; i < 2000; i++) ent.run(`island-${i}`, `island-${i}`);
      for (let i = 0; i < 2000; i++) {
        rel.run(`isl-a-${i}`, `island-${i}`, `island-${(i + 1) % 2000}`);
        rel.run(`isl-b-${i}`, `island-${i}`, `island-${(i + 37) % 2000}`);
      }
    });
    insert();

    const { data, elapsed } = await timedFind('island-0');

    expect(data.found).toBe(false);
    expect(data.no_origins).toBe(false);
    expect(data.paths).toEqual([]);
    expect(elapsed).toBeLessThan(1000);
  }, 60_000);

  it('answers within 1 s through a 2,000-employee company, 3 to 4 introductions away', async () => {
    const insert = db.transaction(() => {
      const ent = db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, '{}', 1)`
      );
      const rel = db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, source, is_current)
         VALUES (?, ?, ?, ?, ?, 'manual', 1)`
      );
      ent.run('hub', 'Company', 'hub');
      for (let i = 0; i < 2000; i++) {
        ent.run(`h-${i}`, 'Contact', `h-${i}`);
        rel.run(
          `hw-${i}`,
          `h-${i}`,
          'hub',
          'works_at',
          JSON.stringify({ is_current: true })
        );
      }
      for (const id of ['c-1', 'c-2', 'far']) ent.run(id, 'Contact', id);
      // The only way out of the company: h-1999 -> c-1 -> c-2 -> far.
      rel.run('hc-1', 'h-1999', 'c-1', 'knows', '{}');
      rel.run('hc-2', 'c-1', 'c-2', 'knows', '{}');
      rel.run('hc-3', 'c-2', 'far', 'knows', '{}');
    });
    insert();
    mark('h-0', 'h-400', 'h-800', 'h-1200', 'h-1600');

    const { data, elapsed } = await timedFind('far');

    expect(data.found).toBe(true);
    expect(data.paths.length).toBeGreaterThan(0);
    for (const p of data.paths) {
      expect(p.introductions).toBeGreaterThanOrEqual(3);
      expect(p.introductions).toBeLessThanOrEqual(4);
      expect(p.path.slice(-4)).toEqual(['h-1999', 'c-1', 'c-2', 'far']);
      expect(['h-0', 'h-400', 'h-800', 'h-1200', 'h-1600']).toContain(
        p.path[0]
      );
    }
    expect(elapsed).toBeLessThan(1000);
  }, 60_000);
});
