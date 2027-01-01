// SPDX-License-Identifier: EUPL-1.2
/**
 * Stories 95.4 / 95.5 — the one intro-path finder: who could introduce the
 * user to a contact, or to someone at an organisation. `kg:search:findPath`
 * / `findAllPaths` use it (and MCP `find-path` from 95.6), so there is no
 * second path search.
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
 * - Company target (95.5): the targets are its current employees the user
 *   does not know yet. A path ends at the first employee it reaches and
 *   never passes through the company or another employee; there is one best
 *   path per employee. Known employees never start a path and are returned
 *   apart, most recently contacted first.
 *
 * - Agent scope (95.6): `findPaths(query, scope)` passes the scope to every
 *   store read, so an entity outside it is never walked, never an origin,
 *   never a target and never returned. Nothing is filtered afterwards.
 *
 * Search: a breadth-first pass from the targets gives each node its fewest
 * introductions to a target; a depth-first pass from the origins then only
 * steps where the path can still finish within the budget, one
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
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import type {
  IntroPathEdgeRow,
  IntroPathRecencyRow,
} from '../../../repositories/relation/IntroPathRepository';
import {
  CandidateHeap,
  INTRO_CANDIDATE_CAP,
  buildIntroGraph,
  byRecency,
  compareIntroPaths,
  compareOrigins,
  distancesToTargets,
  employeesOf,
  type Candidate,
  type Graph,
} from './introPathGraph';

export {
  INTRO_CANDIDATE_CAP,
  INTRO_RELATION_WEIGHTS,
  SHARED_EMPLOYER_WEIGHT,
} from './introPathGraph';

/**
 * The reads the finder needs (`IntroPathRepository`). With a scope, each
 * returns only the entities (and edges between them) in it.
 */
export interface IntroPathStore {
  listMarkedContactIds(scope?: AgentReadScope): string[];
  listPathEdges(scope?: AgentReadScope): IntroPathEdgeRow[];
  lastInteractionAt(
    ids: readonly string[],
    scope?: AgentReadScope
  ): IntroPathRecencyRow[];
  /** `type` of a live entity, or null. */
  entityTypeOf(id: string): string | null;
}

export const MAX_INTRODUCTIONS = 4;
export const MAX_INTRO_PATHS = 5;
/** Depth-first steps per call, a guard on pathological graphs. */
const MAX_SEARCH_STEPS = 200_000;

/** Where the walk keeps its candidates. */
interface CandidateSink {
  offer(candidate: Candidate): void;
  ranked(): Candidate[];
  /** Paths kept so far (distinct targets for a company). */
  readonly size: number;
}

/**
 * Story 95.5 — one best candidate per target (employee), kept as it is
 * offered, so one well-connected employee never crowds out the others.
 */
class BestPerTarget implements CandidateSink {
  private readonly best = new Map<string, Candidate>();

  get size(): number {
    return this.best.size;
  }

  offer(candidate: Candidate): void {
    const target = candidate.path.at(-1);
    if (target === undefined) return;
    const kept = this.best.get(target);
    if (!kept || compareIntroPaths(candidate, kept) < 0) {
      this.best.set(target, candidate);
    }
  }

  ranked(): Candidate[] {
    const heap = new CandidateHeap(INTRO_CANDIDATE_CAP);
    for (const candidate of this.best.values()) heap.offer(candidate);
    return heap.ranked();
  }
}

interface Search {
  graph: Graph;
  targets: ReadonlySet<string>;
  dist: Map<string, number>;
  blocked: ReadonlySet<string>;
  candidates: CandidateSink;
  recency: Map<string, string | null>;
  steps: number;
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
  if (search.targets.has(at.node)) {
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
    if (!search.targets.has(v) && search.blocked.has(v)) continue;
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

type ResultFlags = Pick<
  IntroPathsResult,
  'already_known' | 'no_origins' | 'target_kind'
> &
  Partial<Pick<IntroPathsResult, 'known_employee_ids' | 'no_employees'>>;

function emptyResult(flags: ResultFlags): IntroPathsResult {
  return {
    paths: [],
    found: false,
    totalPathsFound: 0,
    ask_first_id: null,
    known_employee_ids: [],
    no_employees: false,
    ...flags,
  };
}

interface Targeting {
  targets: ReadonlySet<string>;
  /** Never walked through (and never a target). */
  blocked: ReadonlySet<string>;
  origins: string[];
  candidates: CandidateSink;
  /** Extra ids whose recency is read with the origins'. */
  alsoRecency: readonly string[];
}

interface Walked {
  ranked: Candidate[];
  recency: Map<string, string | null>;
}

export class IntroPathService {
  constructor(private readonly store: IntroPathStore) {}

  /**
   * Up to `max_paths` ranked intro paths to `to_entity_id`; with `scope`
   * (Story 95.6, MCP `find-path`) over the in-scope graph only.
   */
  findPaths(query: IntroPathQuery, scope?: AgentReadScope): IntroPathsResult {
    const company =
      query.from_entity_id !== query.to_entity_id &&
      this.store.entityTypeOf(query.to_entity_id) === 'Company';
    return company
      ? this.findCompanyPaths(query, scope)
      : this.findContactPaths(query, scope);
  }

  /** Story 95.4 — a contact target, unchanged. */
  private findContactPaths(
    query: IntroPathQuery,
    scope: AgentReadScope | undefined
  ): IntroPathsResult {
    const target = query.to_entity_id;
    const marked = new Set(this.store.listMarkedContactIds(scope));
    const origins = query.from_entity_id ? [query.from_entity_id] : [...marked];
    const kind = { target_kind: 'contact' } as const;

    if (
      query.from_entity_id === target ||
      (!query.from_entity_id && marked.has(target))
    ) {
      return emptyResult({ ...kind, already_known: true, no_origins: false });
    }
    if (origins.length === 0) {
      return emptyResult({ ...kind, already_known: false, no_origins: true });
    }

    const graph = buildIntroGraph(this.store.listPathEdges(scope));
    const walked = this.walkAll(query, graph, scope, {
      targets: new Set([target]),
      blocked: new Set<string>([...marked, ...origins]),
      origins,
      candidates: new CandidateHeap(INTRO_CANDIDATE_CAP),
      alsoRecency: [],
    });
    return this.toResult(query, walked?.ranked ?? [], {
      ...kind,
      already_known: false,
      no_origins: false,
    });
  }

  /** Story 95.5 — a company target: its current employees. */
  private findCompanyPaths(
    query: IntroPathQuery,
    scope: AgentReadScope | undefined
  ): IntroPathsResult {
    const company = query.to_entity_id;
    const marked = new Set(this.store.listMarkedContactIds(scope));
    const origins = query.from_entity_id ? [query.from_entity_id] : [...marked];
    const graph = buildIntroGraph(this.store.listPathEdges(scope));
    const employees = employeesOf(graph, company);
    const kind = { target_kind: 'company' } as const;
    const noOrigins = origins.length === 0;

    if (employees.length === 0) {
      return emptyResult({
        ...kind,
        already_known: false,
        no_origins: noOrigins,
        no_employees: true,
      });
    }
    if (noOrigins) {
      return emptyResult({ ...kind, already_known: false, no_origins: true });
    }

    const blocked = new Set<string>([...marked, ...origins, company]);
    const known = employees.filter((id) => blocked.has(id));
    const walked = this.walkAll(query, graph, scope, {
      targets: new Set(employees.filter((id) => !blocked.has(id))),
      blocked,
      origins: origins.filter((id) => !known.includes(id)),
      candidates: new BestPerTarget(),
      alsoRecency: known,
    });
    const recency = walked?.recency ?? this.readRecency(known, scope);
    return this.toResult(query, walked?.ranked ?? [], {
      ...kind,
      already_known: false,
      no_origins: false,
      known_employee_ids: byRecency(known, recency),
    });
  }

  private readRecency(
    ids: readonly string[],
    scope: AgentReadScope | undefined
  ): Map<string, string | null> {
    if (ids.length === 0) return new Map();
    return new Map(
      this.store
        .lastInteractionAt(ids, scope)
        .map((row) => [row.id, row.last_interaction_at ?? null])
    );
  }

  /**
   * Distances, then the walk from every reachable origin, one budget at a
   * time. Null when no origin can reach a target (recency then unread).
   */
  private walkAll(
    query: IntroPathQuery,
    graph: Graph,
    scope: AgentReadScope | undefined,
    targeting: Targeting
  ): Walked | null {
    const maxDepth = clampInt(query.max_depth, MAX_INTRODUCTIONS);
    const maxPaths = clampInt(query.max_paths, MAX_INTRO_PATHS);
    const { targets, blocked, candidates } = targeting;
    const dist = distancesToTargets(graph, targets, blocked, maxDepth);
    const reachable = targeting.origins.filter(
      (id) => dist.has(id) && !targets.has(id)
    );
    if (reachable.length === 0) return null;

    const recency = this.readRecency(
      [...reachable, ...targeting.alsoRecency],
      scope
    );
    const search: Search = {
      graph,
      targets,
      dist,
      blocked,
      candidates,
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
    return { ranked: search.candidates.ranked(), recency };
  }

  private toResult(
    query: IntroPathQuery,
    ranked: Candidate[],
    flags: ResultFlags
  ): IntroPathsResult {
    const maxPaths = clampInt(query.max_paths, MAX_INTRO_PATHS);
    const paths: IntroPath[] = ranked
      .slice(0, maxPaths)
      .map(({ path, relations, introductions, weight }) => ({
        path,
        relations,
        introductions,
        weight,
      }));
    return {
      ...emptyResult(flags),
      paths,
      found: paths.length > 0,
      totalPathsFound: ranked.length,
      ask_first_id: paths[0]?.path[0] ?? null,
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
