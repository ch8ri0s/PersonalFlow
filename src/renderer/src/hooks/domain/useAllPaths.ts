// SPDX-License-Identifier: EUPL-1.2
/**
 * useAllPaths — ranked intro paths to one contact.
 *
 * Story 3.7 (alternate paths), reworked by Story 95.4: the search starts
 * from the target. Without an origin, main (`IntroPathService`) starts from
 * the contacts marked "I know them" and answers with up to 5 ranked paths,
 * the person to ask first, and whether the target is already known or
 * nobody is marked yet. A shared-employer hop lists the company between two
 * people and counts as one introduction. Story 95.5: the target may be a
 * company; each path then ends at one of its employees, and the employees
 * the user already knows come back apart (`knownEmployees`, at most
 * {@link MAX_KNOWN_EMPLOYEES_SHOWN} resolved; `knownEmployeeCount` is all).
 */

import { useState, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { entityDirectClient, searchClient } from '../../ipc/clients';
import type { IntroPathsResponse } from '../../ipc/operations/contactOperations';
import type {
  PathEntity,
  PathRelation,
} from '../../components/shared/ConnectionPath';

/**
 * Single path with entities and relations
 */
export interface PathData {
  path: string[];
  relations: Array<{
    id: string;
    fromEntityId: string;
    toEntityId: string;
    relationType: string;
    properties?: Record<string, unknown>;
  }>;
  /** Introductions on the path (a shared-employer hop counts once). */
  introductions?: number;
}

/**
 * Options for the useAllPaths hook
 */
export interface UseAllPathsOptions {
  /** Most introductions per path (1–4, default: 4) */
  maxDepth?: number;
  /** Maximum number of paths to return (1–5, default: 5) */
  maxPaths?: number;
}

/**
 * Return type for useAllPaths hook
 */
export interface UseAllPathsResult {
  /** All paths found, best first */
  allPaths: PathData[];
  /** Currently selected path index */
  selectedPathIndex: number;
  /** Total number of paths found */
  totalPathsFound: number;
  /** Whether paths were found */
  found: boolean;
  /** The person to ask first (origin of the best path) */
  askFirstId: string | null;
  /** The target is already known personally */
  alreadyKnown: boolean;
  /** Nobody is marked "I know them" yet */
  noOrigins: boolean;
  /** Story 95.5 — the target is a contact or a company */
  targetKind: 'contact' | 'company';
  /** Company target: employees the user already knows, best first */
  knownEmployees: PathEntity[];
  /** Company target: how many employees the user knows (all of them) */
  knownEmployeeCount: number;
  /** Company target with no current employee */
  noEmployees: boolean;
  /** A search has answered (successfully or not) */
  searched: boolean;
  /** Loading state */
  isLoading: boolean;
  /** Error message if any */
  error: string | null;
  /** Current path's entities (resolved from entity IDs) */
  entities: PathEntity[];
  /** Current path's relations (transformed for display) */
  relations: PathRelation[];
  /** Introductions on the current path */
  degreeOfSeparation: number;
  /** Introductions per path, in rank order */
  pathLengths: number[];
  /** Search for paths to a target, optionally from one origin */
  searchPaths: (toEntityId: string, fromEntityId?: string) => Promise<void>;
  /** Select a specific path by index */
  selectPath: (index: number) => void;
  /** Clear all results */
  clear: () => void;
}

interface ProjectedEntity {
  id: string;
  entityType?: string;
  type?: string;
  displayName?: string;
  firstName?: string;
  lastName?: string;
  name?: string;
  properties?: Record<string, unknown>;
}

/** Introductions of a path: the server count, else one per relation. */
function introductionsOf(path: PathData): number {
  return path.introductions ?? path.relations.length;
}

/** Ids reached through `works_at` as the employer: the companies. */
function companyIds(path: PathData): Set<string> {
  return new Set(
    path.relations
      .filter((rel) => rel.relationType === 'works_at')
      .map((rel) => rel.toEntityId)
  );
}

/** `kg:entity:getBatch` projects contacts and companies; read either shape. */
function toPathEntity(
  entity: ProjectedEntity,
  isCompany: boolean,
  t: TFunction
): PathEntity {
  const props = entity.properties ?? {};
  const prop = (key: string): string =>
    typeof props[key] === 'string' ? props[key] : '';
  const firstName = entity.firstName || prop('first_name');
  const lastName = entity.lastName || prop('last_name');
  const name =
    entity.displayName ||
    `${firstName} ${lastName}`.trim() ||
    entity.name ||
    prop('name') ||
    t('introPaths.unnamed');
  return {
    id: entity.id,
    type: isCompany ? 'Company' : 'Contact',
    name,
    firstName: firstName || undefined,
  };
}

/**
 * Resolve ids to display entities, in the given order, in one batch read.
 * `companies` names the ids that are companies.
 */
const resolveIds = async (
  ids: string[],
  companies: ReadonlySet<string>,
  t: TFunction
): Promise<PathEntity[]> => {
  const placeholder = (id: string): PathEntity => ({
    id,
    type: companies.has(id) ? 'Company' : 'Contact',
    name: t('introPaths.unnamed'),
  });
  if (ids.length === 0) return [];
  try {
    const result = await entityDirectClient.getBatch({ ids });
    if (!result.success || !result.data) return ids.map(placeholder);
    const byId = new Map<string, PathEntity>();
    for (const entity of result.data as ProjectedEntity[]) {
      byId.set(entity.id, toPathEntity(entity, companies.has(entity.id), t));
    }
    return ids.map((id) => byId.get(id) ?? placeholder(id));
  } catch {
    return ids.map(placeholder);
  }
};

/** Resolve a path's ids to display entities, in path order. */
const resolveEntities = (path: PathData, t: TFunction): Promise<PathEntity[]> =>
  resolveIds(path.path, companyIds(path), t);

/** Known employees resolved and shown on the card; the rest are counted. */
export const MAX_KNOWN_EMPLOYEES_SHOWN = 5;

/**
 * The first path's entities and the first known employees (Story 95.5),
 * from the same batch read: only the ids the card shows.
 */
async function resolveFirstAndKnown(
  first: PathData | undefined,
  knownIds: string[],
  t: TFunction
): Promise<{ first: PathEntity[]; known: PathEntity[] }> {
  const pathIds = first?.path ?? [];
  const all = await resolveIds(
    [...pathIds, ...knownIds.slice(0, MAX_KNOWN_EMPLOYEES_SHOWN)],
    first ? companyIds(first) : new Set(),
    t
  );
  return {
    first: all.slice(0, pathIds.length),
    known: all.slice(pathIds.length),
  };
}

interface SearchState {
  allPaths: PathData[];
  totalPathsFound: number;
  found: boolean;
  askFirstId: string | null;
  alreadyKnown: boolean;
  noOrigins: boolean;
  targetKind: 'contact' | 'company';
  knownEmployees: PathEntity[];
  knownEmployeeCount: number;
  noEmployees: boolean;
  searched: boolean;
}

const EMPTY_STATE: SearchState = {
  allPaths: [],
  totalPathsFound: 0,
  found: false,
  askFirstId: null,
  alreadyKnown: false,
  noOrigins: false,
  targetKind: 'contact',
  knownEmployees: [],
  knownEmployeeCount: 0,
  noEmployees: false,
  searched: false,
};

/** The settled state of one answer (the client delivers camelCase). */
function toSearchState(
  data: IntroPathsResponse,
  known: PathEntity[]
): SearchState {
  return {
    allPaths: data.paths,
    totalPathsFound: data.totalPathsFound,
    found: data.found,
    askFirstId: data.askFirstId ?? null,
    alreadyKnown: data.alreadyKnown === true,
    noOrigins: data.noOrigins === true,
    targetKind: data.targetKind === 'company' ? 'company' : 'contact',
    knownEmployees: known,
    knownEmployeeCount: data.knownEmployeeIds?.length ?? 0,
    noEmployees: data.noEmployees === true,
    searched: true,
  };
}

/**
 * Hook for finding and displaying ranked intro paths
 */
export const useAllPaths = (
  options: UseAllPathsOptions = {}
): UseAllPathsResult => {
  const { maxDepth = 4, maxPaths = 5 } = options;
  const { t } = useTranslation();

  const [state, setState] = useState<SearchState>(EMPTY_STATE);
  const [selectedPathIndex, setSelectedPathIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolvedEntities, setResolvedEntities] = useState<
    Map<number, PathEntity[]>
  >(new Map());
  /** Only the latest search may write its answer. */
  const seq = useRef(0);
  /**
   * The paths on screen, set with every answer. A path resolve writes only
   * while the paths it was picked from are still the current ones: a
   * `kg:change` refresh may replace them while it runs.
   */
  const allPathsRef = useRef<PathData[]>(EMPTY_STATE.allPaths);
  const commitState = useCallback((next: SearchState): void => {
    allPathsRef.current = next.allPaths;
    setState(next);
  }, []);

  const searchPaths = useCallback(
    async (toEntityId: string, fromEntityId?: string): Promise<void> => {
      if (!toEntityId) {
        setError(t('introPaths.errors.targetRequired'));
        return;
      }
      if (fromEntityId && fromEntityId === toEntityId) {
        setError(t('introPaths.errors.sameEntity'));
        return;
      }
      const mine = ++seq.current;
      setIsLoading(true);
      setError(null);
      try {
        const result = await searchClient.findAllPaths({
          from_entity_id: fromEntityId,
          to_entity_id: toEntityId,
          max_depth: maxDepth,
          max_paths: maxPaths,
        });
        if (mine !== seq.current) return;
        const data = result.success ? result.data : undefined;
        if (!data) {
          commitState({ ...EMPTY_STATE, searched: true });
          setError(t('introPaths.errors.searchFailed'));
          return;
        }
        const { first, known } = await resolveFirstAndKnown(
          data.paths[0],
          data.knownEmployeeIds ?? [],
          t
        );
        if (mine !== seq.current) return;
        setSelectedPathIndex(0);
        setResolvedEntities(new Map(first.length ? [[0, first]] : []));
        commitState(toSearchState(data, known));
      } catch {
        if (mine !== seq.current) return;
        commitState({ ...EMPTY_STATE, searched: true });
        setError(t('introPaths.errors.searchFailed'));
      } finally {
        if (mine === seq.current) setIsLoading(false);
      }
    },
    [maxDepth, maxPaths, t, commitState]
  );

  /**
   * Select a specific path by index and resolve its entities if needed
   */
  const selectPath = useCallback(
    async (index: number): Promise<void> => {
      if (index < 0 || index >= state.allPaths.length) return;
      setSelectedPathIndex(index);
      if (resolvedEntities.has(index)) return;
      // Newer paths own the indexes now: drop this late resolve.
      const pickedFrom = state.allPaths;
      const pathEntities = await resolveEntities(pickedFrom[index], t);
      if (allPathsRef.current !== pickedFrom) return;
      setResolvedEntities((prev) => new Map(prev).set(index, pathEntities));
    },
    [state.allPaths, resolvedEntities, t]
  );

  const clear = useCallback((): void => {
    seq.current++;
    commitState(EMPTY_STATE);
    setSelectedPathIndex(0);
    setError(null);
    setIsLoading(false);
    setResolvedEntities(new Map());
  }, [commitState]);

  const entities = useMemo(
    (): PathEntity[] => resolvedEntities.get(selectedPathIndex) || [],
    [resolvedEntities, selectedPathIndex]
  );

  const current = state.allPaths[selectedPathIndex];

  const relations = useMemo(
    (): PathRelation[] =>
      current
        ? current.relations.map((rel) => ({
            id: rel.id,
            fromEntityId: rel.fromEntityId,
            toEntityId: rel.toEntityId,
            relationType: rel.relationType,
            properties: rel.properties,
          }))
        : [],
    [current]
  );

  const pathLengths = useMemo(
    () => state.allPaths.map(introductionsOf),
    [state.allPaths]
  );

  return {
    ...state,
    selectedPathIndex,
    isLoading,
    error,
    entities,
    relations,
    degreeOfSeparation: current ? introductionsOf(current) : 0,
    pathLengths,
    searchPaths,
    selectPath,
    clear,
  };
};

export default useAllPaths;
