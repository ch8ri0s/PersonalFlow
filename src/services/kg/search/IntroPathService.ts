// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.4 — the one intro-path finder: who could introduce the user to a
 * contact. `kg:search:findPath` / `findAllPaths` use it (and MCP
 * `find-path` from 95.6), so there is no second path search.
 *
 * - Origins: the contacts marked "I know them" (95.3), or the one contact
 *   the caller passes as `from_entity_id`.
 * - Edges: the walkable rows of `IntroPathRepository.listPathEdges` (person
 *   relations both ways, current `works_at` as a shared-employer hop). A
 *   shared-employer hop (Ana → Acme → Ben) is one introduction.
 * - A path has at most 4 introductions and never passes through another
 *   marked contact: the user would ask that closer person instead.
 * - Ranking: fewer introductions, then a lower sum of relation-type weights
 *   ({@link INTRO_RELATION_WEIGHTS}), then the origin's most recent
 *   `last_interaction_at` (empty last), then the path's id order.
 *   `relationship_scores` is never read; the result is deterministic.
 *
 * Search: a breadth-first pass from the target gives each node its fewest
 * introductions to the target; a depth-first pass from the origins then
 * only steps where the path can still finish within the budget, one
 * introduction count at a time, so shorter paths are all found before
 * longer ones and the candidate cap never drops a shorter path.
 */
import type { Relation } from '../RelationshipService.types';
import type {
  IntroPath,
  IntroPathQuery,
  IntroPathsResult,
  PathResult,
} from '../SearchService.types';
import type { PersonRelationType } from '../../../shared/relations/personRelationTypes';
import type {
  IntroPathEdgeRow,
  IntroPathRecencyRow,
} from '../../../repositories/relation/IntroPathRepository';

/** The reads the finder needs (`IntroPathRepository`). */
export interface IntroPathStore {
  listMarkedContactIds(): string[];
  listPathEdges(): IntroPathEdgeRow[];
  lastInteractionAt(ids: readonly string[]): IntroPathRecencyRow[];
}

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

export const MAX_INTRODUCTIONS = 4;
export const MAX_INTRO_PATHS = 5;
/** Best candidates kept for ranking before the top paths are sliced. */
export const INTRO_CANDIDATE_CAP = 500;
/** Depth-first steps per call, a guard on pathological graphs. */
const MAX_SEARCH_STEPS = 200_000;

interface Step {
  to: string;
  relation: Relation;
  /** Introductions this step adds (0 into a company, 1 otherwise). */
  cost: number;
  weight: number;
}

interface Graph {
  adjacency: Map<string, Step[]>;
  companies: Set<string>;
}

interface Candidate extends IntroPath {
  recency: string | null;
}

interface Search {
  graph: Graph;
  target: string;
  dist: Map<string, number>;
  blocked: Set<string>;
  candidates: CandidateHeap;
  recency: Map<string, string | null>;
  steps: number;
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
function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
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
 * Fewest introductions from each node to the target, within `maxDepth`.
 * Walks backwards: stepping into a company costs nothing, into a person
 * one. Blocked nodes (marked contacts, origins) get a distance but are not
 * expanded, since a path never passes through them.
 */
export function distancesToTarget(
  graph: Graph,
  target: string,
  blocked: ReadonlySet<string>,
  maxDepth: number
): Map<string, number> {
  const dist = new Map<string, number>([[target, 0]]);
  // Buckets by distance: a 0-cost step stays in the current bucket.
  const buckets: string[][] = [[target]];
  const expandable = (v: string, d: number): boolean =>
    dist.get(v) === d && (v === target || !blocked.has(v));
  for (let d = 0; d <= maxDepth; d++) {
    const bucket = buckets[d] ?? [];
    for (let i = 0; i < bucket.length; i++) {
      const v = bucket[i];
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
    (buckets[next] ??= []).push(step.to);
  }
}

/** Ranking: introductions, weight, origin recency (empty last), ids. */
export function compareIntroPaths(a: Candidate, b: Candidate): number {
  if (a.introductions !== b.introductions) {
    return a.introductions - b.introductions;
  }
  if (a.weight !== b.weight) return a.weight - b.weight;
  if (a.recency !== b.recency) {
    if (a.recency === null) return 1;
    if (b.recency === null) return -1;
    return compareStrings(b.recency, a.recency);
  }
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
class CandidateHeap {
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
function compareOrigins(
  a: string,
  b: string,
  dist: ReadonlyMap<string, number>,
  recency: ReadonlyMap<string, string | null>
): number {
  const byDistance = (dist.get(a) ?? 0) - (dist.get(b) ?? 0);
  if (byDistance !== 0) return byDistance;
  const ra = recency.get(a) ?? null;
  const rb = recency.get(b) ?? null;
  if (ra !== rb) {
    if (ra === null) return 1;
    if (rb === null) return -1;
    return compareStrings(rb, ra);
  }
  return compareStrings(a, b);
}

interface Walk {
  node: string;
  cost: number;
  weight: number;
  path: string[];
  relations: Relation[];
  visited: Set<string>;
}

/** Depth-first walk collecting paths of exactly `budget` introductions. */
function walk(search: Search, budget: number, at: Walk): void {
  if (++search.steps > MAX_SEARCH_STEPS) return;
  if (at.node === search.target) {
    if (at.cost === budget) {
      search.candidates.offer({
        path: [...at.path],
        relations: [...at.relations],
        introductions: at.cost,
        weight: at.weight,
        recency: search.recency.get(at.path[0]) ?? null,
      });
    }
    return;
  }
  for (const step of search.graph.adjacency.get(at.node) ?? []) {
    const v = step.to;
    if (at.visited.has(v)) continue;
    if (v !== search.target && search.blocked.has(v)) continue;
    const remaining = search.dist.get(v);
    const cost = at.cost + step.cost;
    if (remaining === undefined || cost + remaining > budget) continue;
    at.visited.add(v);
    at.path.push(v);
    at.relations.push(step.relation);
    walk(search, budget, {
      ...at,
      node: v,
      cost,
      weight: at.weight + step.weight,
    });
    at.path.pop();
    at.relations.pop();
    at.visited.delete(v);
  }
}

function clampInt(value: number | undefined, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return max;
  return Math.max(1, Math.min(max, Math.trunc(value)));
}

function emptyResult(
  flags: Pick<IntroPathsResult, 'already_known' | 'no_origins'>
): IntroPathsResult {
  return {
    paths: [],
    found: false,
    totalPathsFound: 0,
    ask_first_id: null,
    ...flags,
  };
}

export class IntroPathService {
  constructor(private readonly store: IntroPathStore) {}

  /** Up to `max_paths` ranked intro paths to `to_entity_id`. */
  findPaths(query: IntroPathQuery): IntroPathsResult {
    const target = query.to_entity_id;
    const maxDepth = clampInt(query.max_depth, MAX_INTRODUCTIONS);
    const maxPaths = clampInt(query.max_paths, MAX_INTRO_PATHS);
    const marked = new Set(this.store.listMarkedContactIds());
    const origins = query.from_entity_id ? [query.from_entity_id] : [...marked];

    if (
      query.from_entity_id === target ||
      (!query.from_entity_id && marked.has(target))
    ) {
      return emptyResult({ already_known: true, no_origins: false });
    }
    if (origins.length === 0) {
      return emptyResult({ already_known: false, no_origins: true });
    }

    const graph = buildIntroGraph(this.store.listPathEdges());
    const blocked = new Set<string>([...marked, ...origins]);
    const dist = distancesToTarget(graph, target, blocked, maxDepth);
    const reachable = origins.filter((id) => dist.has(id) && id !== target);
    if (reachable.length === 0) {
      return emptyResult({ already_known: false, no_origins: false });
    }

    const recency = new Map<string, string | null>(
      this.store
        .lastInteractionAt(reachable)
        .map((row) => [row.id, row.last_interaction_at ?? null])
    );
    const search: Search = {
      graph,
      target,
      dist,
      blocked,
      candidates: new CandidateHeap(INTRO_CANDIDATE_CAP),
      recency,
      steps: 0,
    };
    const ordered = [...reachable].sort((a, b) =>
      compareOrigins(a, b, dist, recency)
    );
    for (let budget = 1; budget <= maxDepth; budget++) {
      for (const origin of ordered) {
        if ((dist.get(origin) ?? Infinity) > budget) continue;
        walk(search, budget, {
          node: origin,
          cost: 0,
          weight: 0,
          path: [origin],
          relations: [],
          visited: new Set([origin]),
        });
      }
      if (search.candidates.size >= maxPaths) break;
    }

    const ranked = search.candidates.ranked();
    const paths: IntroPath[] = ranked
      .slice(0, maxPaths)
      .map(({ path, relations, introductions, weight }) => ({
        path,
        relations,
        introductions,
        weight,
      }));
    return {
      paths,
      found: paths.length > 0,
      totalPathsFound: ranked.length,
      ask_first_id: paths[0]?.path[0] ?? null,
      already_known: false,
      no_origins: false,
    };
  }

  /** The best path in the `PathResult` shape. */
  findBestPath(query: IntroPathQuery): PathResult {
    const best = this.findPaths({ ...query, max_paths: 1 }).paths[0];
    return best
      ? { path: best.path, relations: best.relations, found: true }
      : { path: [], relations: [], found: false };
  }
}
