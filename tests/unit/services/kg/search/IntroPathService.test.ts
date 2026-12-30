// SPDX-License-Identifier: EUPL-1.2
/**
 * IntroPathService (Story 95.4): search and ranking over an in-memory store,
 * one test per I/O matrix row plus the depth, cap and tie-break rules.
 */
import { describe, it, expect } from 'vitest';
import {
  IntroPathService,
  INTRO_CANDIDATE_CAP,
  type IntroPathStore,
} from '../../../../../src/services/kg/search/IntroPathService';
import type { IntroPathEdgeRow } from '../../../../../src/repositories/relation/IntroPathRepository';

class FakeStore implements IntroPathStore {
  marked: string[] = [];
  edges: IntroPathEdgeRow[] = [];
  recency: Record<string, string | null> = {};
  reads = { marked: 0, edges: 0, recency: 0 };

  person(id: string, from: string, to: string, type = 'knows'): this {
    this.edges.push({
      id,
      from_entity_id: from,
      to_entity_id: to,
      relation_type: type,
      properties: '{}',
      edge_kind: 'person',
    });
    return this;
  }

  works(id: string, person: string, company: string): this {
    this.edges.push({
      id,
      from_entity_id: person,
      to_entity_id: company,
      relation_type: 'works_at',
      properties: '{"is_current":true}',
      edge_kind: 'employer',
    });
    return this;
  }

  listMarkedContactIds(): string[] {
    this.reads.marked++;
    return [...this.marked];
  }

  listPathEdges(): IntroPathEdgeRow[] {
    this.reads.edges++;
    return [...this.edges];
  }

  lastInteractionAt(ids: readonly string[]) {
    this.reads.recency++;
    return ids.map((id) => ({
      id,
      last_interaction_at: this.recency[id] ?? null,
    }));
  }
}

const paths = (store: FakeStore, to = 'ben', from?: string) =>
  new IntroPathService(store).findPaths({
    to_entity_id: to,
    from_entity_id: from,
  });

const nodes = (store: FakeStore, to = 'ben') =>
  paths(store, to).paths.map((p) => p.path);

describe('IntroPathService', () => {
  it('Direct: one path [Ana, Ben], ask Ana first', () => {
    const store = new FakeStore().person('r1', 'ana', 'ben', 'colleague_of');
    store.marked = ['ana'];

    const result = paths(store);

    expect(result).toMatchObject({
      found: true,
      ask_first_id: 'ana',
      already_known: false,
      no_origins: false,
      totalPathsFound: 1,
    });
    expect(result.paths).toEqual([
      {
        path: ['ana', 'ben'],
        relations: [
          {
            id: 'r1',
            from_entity_id: 'ana',
            to_entity_id: 'ben',
            relation_type: 'colleague_of',
            properties: {},
          },
        ],
        introductions: 1,
        weight: 1,
      },
    ]);
    expect(store.reads).toEqual({ marked: 1, edges: 1, recency: 1 });
  });

  it('Two hops: walks relations in both directions', () => {
    const store = new FakeStore()
      .person('r1', 'cleo', 'ana', 'knows')
      .person('r2', 'ben', 'cleo', 'family_of');
    store.marked = ['ana'];

    expect(nodes(store)).toEqual([['ana', 'cleo', 'ben']]);
    expect(paths(store).paths[0]).toMatchObject({
      introductions: 2,
      weight: 3,
    });
  });

  it('Ranking: a lower weight sum wins at equal length', () => {
    const store = new FakeStore()
      .person('d1', 'dan', 'y', 'knows')
      .person('d2', 'y', 'ben', 'classmate_of')
      .person('a1', 'ana', 'x', 'colleague_of')
      .person('a2', 'x', 'ben', 'family_of');
    store.marked = ['dan', 'ana'];

    const result = paths(store);
    expect(result.paths.map((p) => p.path)).toEqual([
      ['ana', 'x', 'ben'],
      ['dan', 'y', 'ben'],
    ]);
    expect(result.paths.map((p) => p.weight)).toEqual([2, 5]);
    expect(result.ask_first_id).toBe('ana');
  });

  it('Ranking: fewer introductions beat a lower weight', () => {
    const store = new FakeStore()
      .person('a1', 'ana', 'x', 'family_of')
      .person('a2', 'x', 'ben', 'family_of')
      .person('d1', 'dan', 'ben', 'neighbor_of');
    store.marked = ['ana', 'dan'];

    expect(nodes(store)).toEqual([
      ['dan', 'ben'],
      ['ana', 'x', 'ben'],
    ]);
  });

  it('Recency tie: the origin contacted more recently comes first, empty last', () => {
    const store = new FakeStore()
      .person('a1', 'ana', 'x')
      .person('a2', 'x', 'ben')
      .person('d1', 'dan', 'y')
      .person('d2', 'y', 'ben')
      .person('e1', 'eve', 'z')
      .person('e2', 'z', 'ben');
    store.marked = ['eve', 'dan', 'ana'];
    store.recency = {
      ana: '2026-12-01T00:00:00.000Z',
      dan: '2026-06-01T00:00:00.000Z',
    };

    expect(nodes(store).map((p) => p[0])).toEqual(['ana', 'dan', 'eve']);
  });

  it('Stable id order on a full tie', () => {
    const store = new FakeStore()
      .person('a1', 'origin', 'q')
      .person('a2', 'q', 'ben')
      .person('b1', 'origin', 'p')
      .person('b2', 'p', 'ben');
    store.marked = ['origin'];

    expect(nodes(store)).toEqual([
      ['origin', 'p', 'ben'],
      ['origin', 'q', 'ben'],
    ]);
  });

  it('Shared employer: one introduction, weak, company shown as a step', () => {
    const store = new FakeStore()
      .works('w-ana', 'ana', 'acme')
      .works('w-ben', 'ben', 'acme');
    store.marked = ['ana'];

    const result = paths(store);
    expect(result.paths).toHaveLength(1);
    expect(result.paths[0]).toMatchObject({
      path: ['ana', 'acme', 'ben'],
      introductions: 1,
      weight: 3,
    });
    expect(result.paths[0].relations.map((r) => r.id)).toEqual([
      'w-ana',
      'w-ben',
    ]);
  });

  it('Shared employer counts once against the depth limit', () => {
    // ana -acme- p1 - p2 - p3 - ben : 1 + 3 = 4 introductions.
    const store = new FakeStore()
      .works('w1', 'ana', 'acme')
      .works('w2', 'p1', 'acme')
      .person('r1', 'p1', 'p2')
      .person('r2', 'p2', 'p3')
      .person('r3', 'p3', 'ben');
    store.marked = ['ana'];

    const result = paths(store);
    expect(result.paths[0]).toMatchObject({
      path: ['ana', 'acme', 'p1', 'p2', 'p3', 'ben'],
      introductions: 4,
    });
  });

  it('Ended job: no edge, no path through the company', () => {
    // The repository drops a works_at whose is_current is false.
    const store = new FakeStore().works('w-ana', 'ana', 'acme');
    store.marked = ['ana'];

    expect(paths(store)).toMatchObject({ found: false, paths: [] });
  });

  it('Already known: the target is marked', () => {
    const store = new FakeStore().person('r1', 'ana', 'ben');
    store.marked = ['ana', 'ben'];

    expect(paths(store)).toEqual({
      paths: [],
      found: false,
      totalPathsFound: 0,
      ask_first_id: null,
      already_known: true,
      no_origins: false,
    });
    expect(store.reads.edges).toBe(0);
  });

  it('No origins: nobody is marked', () => {
    const store = new FakeStore().person('r1', 'ana', 'ben');

    expect(paths(store)).toMatchObject({
      found: false,
      no_origins: true,
      already_known: false,
    });
    expect(store.reads.edges).toBe(0);
  });

  it('No path: nothing within 4 introductions', () => {
    const store = new FakeStore()
      .person('r1', 'ana', 'p1')
      .person('r2', 'p1', 'p2')
      .person('r3', 'p2', 'p3')
      .person('r4', 'p3', 'p4')
      .person('r5', 'p4', 'ben');
    store.marked = ['ana'];

    expect(paths(store)).toMatchObject({
      found: false,
      no_origins: false,
      already_known: false,
      ask_first_id: null,
    });
  });

  it('finds exactly 4 introductions but no further', () => {
    const store = new FakeStore()
      .person('r1', 'ana', 'p1')
      .person('r2', 'p1', 'p2')
      .person('r3', 'p2', 'p3')
      .person('r4', 'p3', 'ben');
    store.marked = ['ana'];

    expect(nodes(store)).toEqual([['ana', 'p1', 'p2', 'p3', 'ben']]);
    const shallow = new IntroPathService(store).findPaths({
      to_entity_id: 'ben',
      max_depth: 3,
    });
    expect(shallow.found).toBe(false);
  });

  it('Transit known: never passes through another marked contact', () => {
    const store = new FakeStore()
      .person('r1', 'ana', 'cleo')
      .person('r2', 'cleo', 'ben');
    store.marked = ['ana', 'cleo'];

    expect(nodes(store)).toEqual([['cleo', 'ben']]);
  });

  it('with from_entity_id: starts there, still never through a marked contact', () => {
    const store = new FakeStore()
      .person('r1', 'dan', 'cleo')
      .person('r2', 'cleo', 'ben')
      .person('r3', 'dan', 'x')
      .person('r4', 'x', 'y')
      .person('r5', 'y', 'ben');
    store.marked = ['cleo'];

    expect(paths(store, 'ben', 'dan').paths.map((p) => p.path)).toEqual([
      ['dan', 'x', 'y', 'ben'],
    ]);
    expect(paths(store, 'ben', 'ben')).toMatchObject({ already_known: true });
  });

  it('keeps one relation per pair: the strongest, then the lowest id', () => {
    const store = new FakeStore()
      .person('r-b', 'ana', 'ben', 'knows')
      .person('r-a', 'ben', 'ana', 'classmate_of')
      .person('r-c', 'ana', 'ben', 'colleague_of')
      .person('r-0', 'ben', 'ana', 'family_of');
    store.marked = ['ana'];

    const result = paths(store);
    expect(result.paths).toHaveLength(1);
    expect(result.paths[0].relations[0].id).toBe('r-0');
  });

  it('returns at most max_paths ranked paths', () => {
    const store = new FakeStore();
    for (let i = 0; i < 8; i++) store.person(`r${i}`, `o${i}`, 'ben');
    store.marked = Array.from({ length: 8 }, (_, i) => `o${i}`);

    const result = paths(store);
    expect(result.paths.map((p) => p.path[0])).toEqual([
      'o0',
      'o1',
      'o2',
      'o3',
      'o4',
    ]);
    expect(result.totalPathsFound).toBe(8);
    const two = new IntroPathService(store).findPaths({
      to_entity_id: 'ben',
      max_paths: 2,
    });
    expect(two.paths).toHaveLength(2);
  });

  it('never keeps more than the candidate cap', () => {
    const store = new FakeStore();
    const count = INTRO_CANDIDATE_CAP + 50;
    for (let i = 0; i < count; i++) {
      store.person(`a${i}`, 'ana', `m${i}`);
      store.person(`b${i}`, `m${i}`, 'ben');
    }
    store.marked = ['ana'];

    const result = paths(store);
    expect(result.totalPathsFound).toBe(INTRO_CANDIDATE_CAP);
    expect(result.paths).toHaveLength(5);
  });

  it('keeps the best candidates, not the first ones walked', () => {
    // ana is walked first (same distance, no recency, lower id) and yields
    // more than the cap of heavier two-introduction paths.
    const store = new FakeStore();
    for (let i = 0; i < INTRO_CANDIDATE_CAP + 50; i++) {
      store.person(`a${i}`, 'ana', `m${i}`, 'classmate_of');
      store.person(`b${i}`, `m${i}`, 'ben', 'classmate_of');
    }
    store
      .person('z1', 'zed', 'x', 'colleague_of')
      .person('z2', 'x', 'ben', 'family_of');
    store.marked = ['ana', 'zed'];

    const result = paths(store);
    expect(result.paths[0]).toMatchObject({
      path: ['zed', 'x', 'ben'],
      weight: 2,
    });
    expect(result.ask_first_id).toBe('zed');
    expect(result.totalPathsFound).toBe(INTRO_CANDIDATE_CAP);
  });

  it('is deterministic whatever the edge order', () => {
    const build = (reverse: boolean) => {
      const store = new FakeStore()
        .person('a1', 'ana', 'x')
        .person('a2', 'x', 'ben')
        .person('d1', 'dan', 'y')
        .person('d2', 'y', 'ben')
        .works('w1', 'dan', 'acme')
        .works('w2', 'z', 'acme')
        .person('z1', 'z', 'ben');
      store.marked = reverse ? ['dan', 'ana'] : ['ana', 'dan'];
      if (reverse) store.edges.reverse();
      return paths(store);
    };

    expect(build(true)).toEqual(build(false));
  });

  it('findBestPath returns the best path in the PathResult shape', () => {
    const store = new FakeStore().person('r1', 'ana', 'ben', 'colleague_of');
    store.marked = ['ana'];
    const service = new IntroPathService(store);

    expect(service.findBestPath({ to_entity_id: 'ben' })).toMatchObject({
      found: true,
      path: ['ana', 'ben'],
    });
    expect(service.findBestPath({ to_entity_id: 'nobody' })).toEqual({
      path: [],
      relations: [],
      found: false,
    });
  });
});
