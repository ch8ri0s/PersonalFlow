// SPDX-License-Identifier: EUPL-1.2
/**
 * Stories 95.4 / 95.5 — the pure parts of the intro-path finder
 * (`IntroPathService`): the weight table, the undirected graph, the
 * distances to the target set, the ranking and the bounded candidate heap.
 * No reads and no imports from the service, so it stays a leaf.
 */
import type { Relation } from '../RelationshipService.types';
import type { IntroPath } from '../SearchService.types';
import type { PersonRelationType } from '../../../shared/relations/personRelationTypes';
import type { IntroPathEdgeRow } from '../../../repositories/relation/IntroPathRepository';

/** Relation-type weights: strong 1, medium 2, weak 3. */
export const INTRO_RELATION_WEIGHTS: Readonly<
  Record<PersonRelationType, number>
> = {
  family_of: 1,
  colleague_of: 1,
  reports_to: 1,
  manages: 1,
  knows: 2,
  mentored_by: 2,
  introduced_by: 2,
  referred_by: 2,
  classmate_of: 3,
  neighbor_of: 3,
};

/** Weight of a shared-employer hop (weak). */
export const SHARED_EMPLOYER_WEIGHT = 3;

/** Best candidates kept for ranking before the top paths are sliced. */
export const INTRO_CANDIDATE_CAP = 500;

export interface Step {
  to: string;
  relation: Relation;
  /** Introductions this step adds (0 into a company, 1 otherwise). */
  cost: number;
  weight: number;
}

export interface Graph {
  adjacency: Map<string, Step[]>;
  companies: Set<string>;
}

export interface Candidate extends IntroPath {
  recency: string | null;
}

function parseProperties(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function toRelation(row: IntroPathEdgeRow): Relation {
  return {
    id: row.id,
    from_entity_id: row.from_entity_id,
    to_entity_id: row.to_entity_id,
    relation_type: row.relation_type,
    properties: parseProperties(row.properties),
  };
}

function personWeight(type: string): number {
  return INTRO_RELATION_WEIGHTS[type as PersonRelationType] ?? 3;
}

/** Plain code-unit comparison (never locale-aware). */
export function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** Most recent first, empty (never contacted) last. */
export function compareRecency(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  // Newer first: the later timestamp sorts before the earlier one.
  const [newer, older] = [b, a];
  return compareStrings(newer, older);
}

/** Keep one step per neighbour: the lowest weight, then the lowest id. */
function addStep(
  adjacency: Map<string, Map<string, Step>>,
  from: string,
  step: Step
): void {
  let byNeighbour = adjacency.get(from);
  if (!byNeighbour) {
    byNeighbour = new Map();
    adjacency.set(from, byNeighbour);
  }
  const existing = byNeighbour.get(step.to);
  if (
    !existing ||
    step.weight < existing.weight ||
    (step.weight === existing.weight &&
      compareStrings(step.relation.id, existing.relation.id) < 0)
  ) {
    byNeighbour.set(step.to, step);
  }
}

/** Undirected adjacency, each list sorted by (weight, neighbour id). */
export function buildIntroGraph(rows: IntroPathEdgeRow[]): Graph {
  const draft = new Map<string, Map<string, Step>>();
  const companies = new Set<string>();
  for (const row of rows) {
    const relation = toRelation(row);
    const a = row.from_entity_id;
    const b = row.to_entity_id;
    if (a === b) continue;
    if (row.edge_kind === 'employer') {
      companies.add(b);
      addStep(draft, a, { to: b, relation, cost: 0, weight: 0 });
      addStep(draft, b, {
        to: a,
        relation,
        cost: 1,
        weight: SHARED_EMPLOYER_WEIGHT,
      });
      continue;
    }
    const weight = personWeight(row.relation_type);
    addStep(draft, a, { to: b, relation, cost: 1, weight });
    addStep(draft, b, { to: a, relation, cost: 1, weight });
  }
  const adjacency = new Map<string, Step[]>();
  for (const [node, byNeighbour] of draft) {
    adjacency.set(
      node,
      [...byNeighbour.values()].sort(
        (x, y) => x.weight - y.weight || compareStrings(x.to, y.to)
      )
    );
  }
  return { adjacency, companies };
}

/**
 * Fewest introductions from each node to the nearest target, within
 * `maxDepth`. Every target is seeded at distance 0 (one for a contact, the
 * unknown employees for a company). Walks backwards: stepping into a
 * company costs nothing, into a person one. Blocked nodes (marked contacts,
 * origins, a target company) get a distance but are not expanded, since a
 * path never passes through them.
 */
export function distancesToTargets(
  graph: Graph,
  targets: ReadonlySet<string>,
  blocked: ReadonlySet<string>,
  maxDepth: number
): Map<string, number> {
  const dist = new Map<string, number>();
  for (const target of targets) dist.set(target, 0);
  // Buckets by distance: a 0-cost step stays in the current bucket.
  const buckets: string[][] = [[...targets]];
  const expandable = (v: string, d: number): boolean =>
    dist.get(v) === d && (targets.has(v) || !blocked.has(v));
  for (let d = 0; d <= maxDepth; d++) {
    const bucket = buckets[d] ?? [];
    // for...of also visits nodes a 0-cost step pushes onto this bucket.
    for (const v of bucket) {
      if (!expandable(v, d)) continue;
      // A predecessor u steps into v: cost 0 when v is a company.
      const next = d + (graph.companies.has(v) ? 0 : 1);
      if (next <= maxDepth) relaxPredecessors(graph, v, next, dist, buckets);
    }
  }
  return dist;
}

/** Give each neighbour of `v` distance `next` when that is shorter. */
function relaxPredecessors(
  graph: Graph,
  v: string,
  next: number,
  dist: Map<string, number>,
  buckets: string[][]
): void {
  for (const step of graph.adjacency.get(v) ?? []) {
    const known = dist.get(step.to);
    if (known !== undefined && known <= next) continue;
    dist.set(step.to, next);
    const bucket = buckets[next] ?? [];
    bucket.push(step.to);
    buckets[next] = bucket;
  }
}

/** Ranking: introductions, weight, origin recency (empty last), ids. */
export function compareIntroPaths(a: Candidate, b: Candidate): number {
  if (a.introductions !== b.introductions) {
    return a.introductions - b.introductions;
  }
  if (a.weight !== b.weight) return a.weight - b.weight;
  const byRecent = compareRecency(a.recency, b.recency);
  if (byRecent !== 0) return byRecent;
  const length = Math.min(a.path.length, b.path.length);
  for (let i = 0; i < length; i++) {
    const order = compareStrings(a.path[i], b.path[i]);
    if (order !== 0) return order;
  }
  return a.path.length - b.path.length;
}

/**
 * The best {@link INTRO_CANDIDATE_CAP} candidates by {@link compareIntroPaths}:
 * a binary heap with the worst kept candidate on top, replaced when a
 * better one arrives. Walk order never decides which paths survive.
 */
export class CandidateHeap {
  private readonly items: Candidate[] = [];

  constructor(private readonly cap: number) {}

  get size(): number {
    return this.items.length;
  }

  offer(candidate: Candidate): void {
    if (this.items.length < this.cap) {
      this.items.push(candidate);
      this.siftUp(this.items.length - 1);
      return;
    }
    if (compareIntroPaths(candidate, this.items[0]) >= 0) return;
    this.items[0] = candidate;
    this.siftDown(0);
  }

  /** The kept candidates, best first. */
  ranked(): Candidate[] {
    return [...this.items].sort(compareIntroPaths);
  }

  /** `a` ranks after `b`: it belongs nearer the top. */
  private worse(a: number, b: number): boolean {
    return compareIntroPaths(this.items[a], this.items[b]) > 0;
  }

  private swap(a: number, b: number): void {
    [this.items[a], this.items[b]] = [this.items[b], this.items[a]];
  }

  private siftUp(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.worse(i, parent)) return;
      this.swap(i, parent);
      i = parent;
    }
  }

  private siftDown(index: number): void {
    let i = index;
    for (;;) {
      const left = 2 * i + 1;
      const right = left + 1;
      let top = i;
      if (left < this.items.length && this.worse(left, top)) top = left;
      if (right < this.items.length && this.worse(right, top)) top = right;
      if (top === i) return;
      this.swap(i, top);
      i = top;
    }
  }
}

/** Origin walk order: nearest first, then most recent (empty last), then id. */
export function compareOrigins(
  a: string,
  b: string,
  dist: ReadonlyMap<string, number>,
  recency: ReadonlyMap<string, string | null>
): number {
  const byDistance = (dist.get(a) ?? 0) - (dist.get(b) ?? 0);
  if (byDistance !== 0) return byDistance;
  const byRecent = compareRecency(
    recency.get(a) ?? null,
    recency.get(b) ?? null
  );
  return byRecent || compareStrings(a, b);
}

/**
 * Story 95.5 — the current employees of `company`: its `employer` steps in
 * the graph (only current `works_at` rows from live contacts make one).
 */
export function employeesOf(graph: Graph, company: string): string[] {
  if (!graph.companies.has(company)) return [];
  return (graph.adjacency.get(company) ?? []).map((step) => step.to);
}

/** Ids by `last_interaction_at`, most recent first (empty last), then id. */
export function byRecency(
  ids: readonly string[],
  recency: ReadonlyMap<string, string | null>
): string[] {
  return [...ids].sort(
    (a, b) =>
      compareRecency(recency.get(a) ?? null, recency.get(b) ?? null) ||
      compareStrings(a, b)
  );
}
