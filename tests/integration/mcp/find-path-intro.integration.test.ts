// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.6 — MCP `find-path` on a fully migrated SQLite database: the
 * scope check, the real handler over `AgentReadService` (the app's
 * `IntroPathService` read through the agent scope) and the response
 * filter. Every I/O matrix row, with parity against
 * `SearchServiceFacade.findAllPaths` (`kg:search:findAllPaths`) on the same
 * database, and a 1 s budget on 10,000 contacts with the scoped reads.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../../src/database/migrationConfig';
import {
  createDatabaseWrapper,
  createSearchServiceFacade,
} from '../../helpers/facade-factory';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import type { IntroPathsResult } from '../../../src/services/kg/SearchService.types';
import { AgentReadService } from '../../../src/services/kg/agentSurface/AgentReadService';
import { AgentScopeRepository } from '../../../src/repositories/AgentScopeRepository';
import { FIND_PATH } from '../../../src/mcp/catalog/entries';
import { checkScopedArguments } from '../../../src/mcp/catalog/scopeCheck';
import { applyResponseFilter } from '../../../src/mcp/catalog/responseFilter';
import {
  createFindPathHandler,
  toFindPathPayload,
} from '../../../src/mcp/plugins/graph/tools/findPath';
import type { AgentHandlerServices } from '../../../src/mcp/catalog/handlerTypes';

const USER = 'the-user-entity';

let db: BetterSqlite3.Database;
let search: SearchServiceFacade;
let reads: AgentReadService;
let seq = 0;

function entity(id: string, type = 'Contact', lastInteractionAt?: string) {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, last_interaction_at)
     VALUES (?, ?, ?, '{}', 1, ?)`
  ).run(id, type, id, lastInteractionAt ?? null);
  return id;
}

function relate(from: string, to: string, type: string, properties = {}) {
  const id = `rel-${++seq}`;
  db.prepare(
    `INSERT INTO relations
       (id, from_entity_id, to_entity_id, relation_type, properties, source, is_current)
     VALUES (?, ?, ?, ?, ?, NULL, 1)`
  ).run(id, from, to, type, JSON.stringify(properties));
  return id;
}

const mark = (...ids: string[]) =>
  ids.forEach((id) => relate(USER, id, 'knows'));
const worksAt = (person: string, company: string) =>
  relate(person, company, 'works_at', { is_current: true });
const sensitive = (...ids: string[]) =>
  ids.forEach((id) =>
    db
      .prepare(
        `INSERT INTO entity_sensitivity (entity_id, marked_at) VALUES (?, '2026-12-30')`
      )
      .run(id)
  );

interface ToolAnswer {
  text: string;
  isError: boolean;
  payload: Record<string, any>;
  refs: string[];
}

/** `find-path` as an assistant calls it: scope check, handler, filter. */
async function tool(args: Record<string, unknown>): Promise<ToolAnswer> {
  const scope = reads.buildScope();
  const refused = await checkScopedArguments(FIND_PATH, args, reads, scope);
  const handler = createFindPathHandler({
    agentReadService: reads,
  } as unknown as AgentHandlerServices);
  const raw = refused ?? (await handler(args as never, { scope } as never));
  const result = refused
    ? raw
    : await applyResponseFilter(FIND_PATH, raw as never, {
        redacted_fields: [],
        summaries_only: false,
      });
  const text = result.content[0].text;
  if (result.isError) return { text, isError: true, payload: {}, refs: [] };
  const {
    via: _via,
    entity_refs,
    omitted_fields: _omitted,
    summaries_only: _summaries,
    ...payload
  } = JSON.parse(text);
  return {
    text,
    isError: false,
    payload,
    refs: entity_refs.map((r: { id: string }) => r.id),
  };
}

async function app(query: {
  to_entity_id: string;
  from_entity_id?: string;
}): Promise<IntroPathsResult> {
  const result = await search.findAllPaths(query);
  expect(result.success).toBe(true);
  return result.data!;
}

const entitiesOf = (answer: ToolAnswer) =>
  answer.payload.paths.map((p: { entities: string[] }) => p.entities);

function expectAbsent(answer: ToolAnswer, ...ids: string[]) {
  for (const id of ids) {
    expect(answer.text).not.toContain(`"${id}"`);
    expect(answer.refs).not.toContain(id);
  }
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  search = createSearchServiceFacade(db as never);
  await search.initialize();
  const wrapper = createDatabaseWrapper(db as never);
  reads = new AgentReadService({
    db: wrapper,
    scopeRepository: new AgentScopeRepository(wrapper),
  } as never);
  seq = 0;
  entity(USER, 'User');
  for (const id of ['ana', 'ben', 'cleo', 'dan', 'eve', 'x', 'y']) entity(id);
  entity('acme', 'Company');
});

afterEach(() => {
  db?.close();
  vi.restoreAllMocks();
});

describe('MCP find-path = the app intro paths (Story 95.6)', () => {
  it('Parity: same paths, same order, same ask_first as findAllPaths', async () => {
    db.prepare(
      `UPDATE entities SET last_interaction_at = '2026-01-01' WHERE id = 'ana'`
    ).run();
    mark('ana', 'dan', 'cleo');
    relate('ana', 'x', 'colleague_of');
    relate('x', 'ben', 'family_of');
    relate('dan', 'y', 'knows');
    relate('y', 'ben', 'neighbor_of');
    worksAt('cleo', 'acme');
    worksAt('ben', 'acme');
    relate('eve', 'ben', 'knows');
    relate('dan', 'eve', 'mentored_by');

    const expected = toFindPathPayload(await app({ to_entity_id: 'ben' }));
    const answer = await tool({ to_id: 'ben' });
    expect(answer.payload).toEqual(expected);
    expect(answer.payload.paths.length).toBeGreaterThan(2);
    expect(answer.payload.ask_first).toBe('cleo');
    expect(entitiesOf(answer)[0]).toEqual(['cleo', 'acme', 'ben']);
  });

  it('Parity holds for every max_depth', async () => {
    mark('ana');
    relate('ana', 'x', 'knows');
    relate('x', 'y', 'knows');
    relate('y', 'ben', 'knows');
    for (const max_depth of [1, 2, 3, 4]) {
      const expected = toFindPathPayload(
        (await search.findAllPaths({ to_entity_id: 'ben', max_depth })).data!
      );
      expect((await tool({ to_id: 'ben', max_depth })).payload).toEqual(
        expected
      );
    }
    expect((await tool({ to_id: 'ben', max_depth: 2 })).payload.found).toBe(
      false
    );
  });

  it('Organisation: the same employee paths and known employees as the app', async () => {
    mark('ana', 'cleo');
    relate('ana', 'ben', 'colleague_of');
    worksAt('ben', 'acme');
    worksAt('cleo', 'acme');

    const expected = toFindPathPayload(await app({ to_entity_id: 'acme' }));
    const answer = await tool({ to_id: 'acme' });
    expect(answer.payload).toEqual(expected);
    expect(answer.payload).toMatchObject({
      target_kind: 'company',
      known_employee_ids: ['cleo'],
      ask_first: 'ana',
      no_employees: false,
    });
    expect(entitiesOf(answer)).toEqual([['ana', 'ben']]);
    expect(answer.refs).toEqual(expect.arrayContaining(['ana', 'ben', 'cleo']));
  });

  it('No employees: no_employees for a company nobody works at', async () => {
    mark('ana');
    const answer = await tool({ to_id: 'acme' });
    expect(answer.payload).toMatchObject({
      found: false,
      no_employees: true,
      target_kind: 'company',
    });
  });

  it('from_id: starts at Ana and walks both ways', async () => {
    relate('cleo', 'ana', 'knows');
    relate('ben', 'cleo', 'knows');
    const answer = await tool({ from_id: 'ana', to_id: 'ben' });
    expect(entitiesOf(answer)).toEqual([['ana', 'cleo', 'ben']]);
    expect(answer.payload.ask_first).toBe('ana');
    expect(answer.payload).toEqual(
      toFindPathPayload(
        await app({ from_entity_id: 'ana', to_entity_id: 'ben' })
      )
    );
  });

  it('Sensitive transit: only the route around Cleo; Cleo never returned', async () => {
    mark('ana');
    relate('ana', 'cleo', 'knows');
    relate('cleo', 'ben', 'knows');
    relate('ana', 'dan', 'knows');
    relate('dan', 'eve', 'knows');
    relate('eve', 'ben', 'knows');
    expect((await app({ to_entity_id: 'ben' })).paths[0].path).toEqual([
      'ana',
      'cleo',
      'ben',
    ]);

    sensitive('cleo');
    const answer = await tool({ to_id: 'ben' });
    expect(entitiesOf(answer)).toEqual([['ana', 'dan', 'eve', 'ben']]);
    expectAbsent(answer, 'cleo');
  });

  it('Sensitive origin: a marked but sensitive contact is never ask_first', async () => {
    mark('cleo', 'ana');
    relate('cleo', 'ben', 'knows');
    relate('ana', 'dan', 'knows');
    relate('dan', 'ben', 'knows');
    expect((await app({ to_entity_id: 'ben' })).ask_first_id).toBe('cleo');

    sensitive('cleo');
    const answer = await tool({ to_id: 'ben' });
    expect(answer.payload.ask_first).toBe('ana');
    expect(entitiesOf(answer)).toEqual([['ana', 'dan', 'ben']]);
    expectAbsent(answer, 'cleo');
  });

  it('Sensitive origin only: no_origins when every marked contact is hidden', async () => {
    mark('cleo');
    relate('cleo', 'ben', 'knows');
    sensitive('cleo');
    const answer = await tool({ to_id: 'ben' });
    expect(answer.payload).toMatchObject({ no_origins: true, found: false });
    expectAbsent(answer, 'cleo');
  });

  it('Hidden employer: no hop through Acme; Acme never returned', async () => {
    mark('ana');
    worksAt('ana', 'acme');
    worksAt('ben', 'acme');
    expect((await app({ to_entity_id: 'ben' })).paths[0].path).toEqual([
      'ana',
      'acme',
      'ben',
    ]);

    sensitive('acme');
    const answer = await tool({ to_id: 'ben' });
    expect(answer.payload).toMatchObject({ found: false, paths: [] });
    expectAbsent(answer, 'acme');
  });

  it('Attachment-hidden: a contact attached to a sensitive note is never walked', async () => {
    entity('secret-note', 'Note');
    mark('ana');
    relate('ana', 'cleo', 'knows');
    relate('cleo', 'ben', 'knows');
    relate('secret-note', 'cleo', 'has_note');
    sensitive('secret-note');
    const answer = await tool({ to_id: 'ben' });
    expect(answer.payload.found).toBe(false);
    expectAbsent(answer, 'cleo');
  });

  it('Hidden target: an out-of-scope to_id is not found', async () => {
    mark('ana');
    relate('ana', 'cleo', 'knows');
    sensitive('cleo');
    const answer = await tool({ to_id: 'cleo' });
    expect(answer.isError).toBe(true);
    expect(answer.text).toBe(
      'No PersonalFLOW record with id `cleo` was found.'
    );
    const viaFrom = await tool({ from_id: 'cleo', to_id: 'ana' });
    expect(viaFrom.text).toBe(
      'No PersonalFLOW record with id `cleo` was found.'
    );
  });

  it('No origins: nobody marked in scope', async () => {
    relate('ana', 'ben', 'knows');
    const answer = await tool({ to_id: 'ben' });
    expect(answer.payload).toMatchObject({
      no_origins: true,
      found: false,
      ask_first: null,
      paths: [],
    });
  });

  it('User: the User id is never in the output', async () => {
    mark('ana', 'ben');
    relate('ana', 'cleo', 'knows');
    relate('cleo', 'dan', 'knows');
    for (const args of [
      { to_id: 'dan' },
      { to_id: 'ben' },
      { to_id: 'acme' },
    ]) {
      const answer = await tool(args);
      expectAbsent(answer, USER);
    }
    expect((await tool({ to_id: 'ben' })).payload.already_known).toBe(true);
  });

  it('answers within 1 s on 10,000 contacts with the scoped reads', async () => {
    const count = 10_000;
    db.transaction(() => {
      const ent = db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, ?, '{}', 1)`
      );
      const rel = db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, source, is_current)
         VALUES (?, ?, ?, ?, ?, 'manual', 1)`
      );
      for (let c = 0; c < 50; c++) ent.run(`co-${c}`, 'Company', `co-${c}`);
      for (let i = 0; i < count; i++) ent.run(`p-${i}`, 'Contact', `p-${i}`);
      let r = 0;
      for (let i = 0; i < count; i++) {
        for (const step of [1, 7, 131]) {
          rel.run(
            `bulk-${r++}`,
            `p-${i}`,
            `p-${(i + step) % count}`,
            'knows',
            '{}'
          );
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
      for (let k = 0; k < 100; k++) {
        rel.run(`mk-${k}`, USER, `p-${k * 97}`, 'knows', '{}');
      }
      sensitive('p-500', 'co-3');
    })();

    const started = performance.now();
    const answer = await tool({ to_id: 'p-5000' });
    const elapsed = performance.now() - started;
    expect(answer.payload.found).toBe(true);
    expectAbsent(answer, 'p-500', 'co-3');
    expect(elapsed).toBeLessThan(1000);

    const company = performance.now();
    const org = await tool({ to_id: 'co-7' });
    expect(org.payload.target_kind).toBe('company');
    expect(performance.now() - company).toBeLessThan(1000);
  });
});
