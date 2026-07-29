// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphSeed — fetches all entities relevant to the current graph view mode,
 * sorted by updated_at DESC, returning SigmaNodeAttributes-shaped objects.
 *
 * - allRelationships / workRelationships: all Contacts + all Companies
 * - tagLinked: all Contacts + all Tags
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { logger } from '../../utils/logger';
import { ENTITY_COLORS } from '../../components/RelationshipGraph/GraphLegend';
import { getContactDisplayName } from '../../utils/contactUtils';
import { entityDirectClient } from '../../ipc/clients';

/**
 * Wire-format row returned by `kg:entity:getByType` (lightweight mode).
 * Fields are snake_case because this represents the IPC transport layer —
 * callers must transform to camelCase before use in component code.
 */
interface LightweightEntityRow {
  id: string;
  name?: string;
  updated_at?: string;
  properties?: Record<string, unknown>;
}

// Backwards-compat alias — type is only used internally by this module.
type LightweightEntity = LightweightEntityRow;

export interface SigmaNodeAttributes {
  id: string;
  label: string;
  x: number;
  y: number;
  size: number;
  color: string;
  entityType: string;
  isSeed: boolean;
  hiddenNeighborCount: number;
  expanded: boolean;
  loadingNeighbors: boolean;
}

/** Node size by entity type */
export function sigmaNodeSize(entityType: string): number {
  return entityType === 'Company' ? 14 : 10;
}

/** Node color by entity type, falling back to slate */
export function sigmaNodeColor(entityType: string): string {
  return ENTITY_COLORS[entityType as keyof typeof ENTITY_COLORS] ?? '#64748b';
}

/** Read an `updated_at` timestamp tolerating either snake_case or camelCase. */
function pickUpdatedAt(source: Record<string, unknown> | undefined): string {
  if (!source) return '';
  const value = source.updated_at ?? source.updatedAt;
  return typeof value === 'string' ? value : '';
}

function getUpdatedAt(entity: LightweightEntity): number {
  // The direct IPC client camelCase-transforms responses, so the wire key may
  // arrive as either `updated_at` or `updatedAt` — accept both.
  const raw =
    pickUpdatedAt(entity as unknown as Record<string, unknown>) ||
    pickUpdatedAt(entity.properties) ||
    '';
  if (!raw) return 0;
  const ts = new Date(raw).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

/**
 * Unwrap a `getByType` result into an entity array, surfacing backend failures.
 * The direct IPC client turns rejected calls into `{ success: false }` rather
 * than throwing, so callers must check `success` to avoid silently treating an
 * error as "no data".
 */
function unwrapEntities(result: {
  success?: boolean;
  error?: string;
  data?: unknown;
}): LightweightEntity[] {
  if (result?.success === false) {
    throw new Error(result.error || 'Failed to fetch seed entities');
  }
  const data = result?.data as
    | { entities?: unknown }
    | unknown[]
    | undefined
    | null;
  const entities = Array.isArray(data) ? data : (data?.entities ?? []);
  return Array.isArray(entities) ? (entities as LightweightEntity[]) : [];
}

function entityToLabel(entity: LightweightEntity, entityType: string): string {
  if (entityType === 'Contact') {
    return getContactDisplayName(
      (entity.properties ?? entity) as Record<string, unknown>
    );
  }
  return entity.name || `${entityType} ${entity.id.slice(0, 8)}`;
}

/**
 * Two-band seed positions for Tag mode (Story 61.2; Sigma Y-up, positive =
 * top of screen): tag hubs above, contacts below. Story 61.1's third
 * (Company) band is gone — Tag mode is a contact↔tag-hub graph only.
 *
 * These are only a deterministic *starting* configuration: Tag mode now runs
 * the same chunked ForceAtlas2 pipeline Company mode uses, so the bands are
 * kept at the same coordinate scale as Company mode's seed circle (radius 40
 * around (50, 50)) rather than the 15 000-unit bands the retired layered
 * layout needed.
 */
const TAG_MODE_Y_BANDS: Record<string, number> = {
  Tag: 60,
  Contact: -60,
};
/** Horizontal span each Tag-mode band is spread across at seed time. */
const TAG_MODE_BAND_WIDTH = 160;

function toSigmaNode(
  entity: LightweightEntity,
  entityType: string,
  index: number,
  bandTotal: number,
  isTagMode: boolean
): SigmaNodeAttributes {
  let x: number;
  let y: number;

  if (isTagMode) {
    // Pre-position at the correct Y band so the first painted frame already
    // reads as "hubs above, contacts below" before ForceAtlas2 converges.
    y = TAG_MODE_Y_BANDS[entityType] ?? TAG_MODE_Y_BANDS['Contact'];
    x =
      bandTotal > 1
        ? -(TAG_MODE_BAND_WIDTH / 2) +
          (index / (bandTotal - 1)) * TAG_MODE_BAND_WIDTH
        : 0;
  } else {
    // Circular spread — avoids random layout churn on refetch
    const angle = (2 * Math.PI * index) / Math.max(bandTotal, 1);
    x = 50 + 40 * Math.cos(angle);
    y = 50 + 40 * Math.sin(angle);
  }

  return {
    id: entity.id,
    label: entityToLabel(entity, entityType),
    x,
    y,
    size: sigmaNodeSize(entityType),
    color: sigmaNodeColor(entityType),
    entityType,
    isSeed: true,
    hiddenNeighborCount: 0,
    expanded: false,
    loadingNeighbors: false,
  };
}

/** Newest-first by `updated_at`, so the seed order is stable across refetches. */
function sortByUpdatedAtDesc(
  entities: LightweightEntity[]
): LightweightEntity[] {
  return [...entities].sort((a, b) => getUpdatedAt(b) - getUpdatedAt(a));
}

/**
 * Tag mode (Story 61.2): contacts + tag hubs only. Companies are not part of
 * the tag topology — they carry no `tagged_with` edge, so fetching them only
 * cost a query and inflated the camera extent.
 */
async function fetchTagSeedNodes(): Promise<SigmaNodeAttributes[]> {
  const [contactsResult, tagsResult] = await Promise.all([
    entityDirectClient.getByType({ type: 'Contact', lightweight: true }),
    entityDirectClient.getByType({ type: 'Tag', lightweight: true }),
  ]);

  const sortedContacts = sortByUpdatedAtDesc(unwrapEntities(contactsResult));
  const sortedTags = sortByUpdatedAtDesc(unwrapEntities(tagsResult));

  return [
    ...sortedTags.map((e, i) =>
      toSigmaNode(e, 'Tag', i, sortedTags.length, true)
    ),
    ...sortedContacts.map((e, i) =>
      toSigmaNode(e, 'Contact', i, sortedContacts.length, true)
    ),
  ];
}

/**
 * Company mode ('workRelationships', Story 61.1) and the legacy
 * 'allRelationships' both full-load Contacts + Companies on a circular spread.
 * Company mode used to seed Companies only (contacts appeared on click) —
 * Story 61.1 closed that gap, making the two branches identical fetches.
 */
async function fetchWorkSeedNodes(): Promise<SigmaNodeAttributes[]> {
  const [contactsResult, companiesResult] = await Promise.all([
    entityDirectClient.getByType({ type: 'Contact', lightweight: true }),
    entityDirectClient.getByType({ type: 'Company', lightweight: true }),
  ]);

  const sortedContacts = sortByUpdatedAtDesc(unwrapEntities(contactsResult));
  const sortedCompanies = sortByUpdatedAtDesc(unwrapEntities(companiesResult));
  const total = sortedContacts.length + sortedCompanies.length;

  return [
    ...sortedContacts.map((e, i) => toSigmaNode(e, 'Contact', i, total, false)),
    ...sortedCompanies.map((e, i) =>
      toSigmaNode(e, 'Company', sortedContacts.length + i, total, false)
    ),
  ];
}

export type GraphSeedMode =
  | 'allRelationships'
  | 'workRelationships'
  | 'tagLinked';

export function useGraphSeed({
  enabled = true,
  viewMode = 'allRelationships',
}: {
  enabled?: boolean;
  viewMode?: GraphSeedMode;
} = {}) {
  const [seedNodes, setSeedNodes] = useState<SigmaNodeAttributes[]>([]);
  /**
   * The mode `seedNodes` was actually fetched for (Story 61.5), stamped where
   * the fetch resolves — the only place that knows it. Callers compare it with
   * the mode they are rendering: a mismatch means "still loading the incoming
   * mode", and counting the outgoing mode's seeds under the incoming mode's
   * declutter policy would unmount the canvas mid-switch, destroying 61.2's
   * cached positions and 61.4's focus handoff.
   */
  const [seedNodesMode, setSeedNodesMode] = useState<GraphSeedMode | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * Sequence number of the most recently STARTED fetch (Story 61.2). Both
   * branches issue two full-table `getByType` calls, so toggling Companies↔Tags
   * twice in quick succession can land the first mode's nodes after the
   * second's. The graph would then hold one mode's nodes while every consumer
   * (edge allowlist, layout tuning, position-cache key) uses the other's.
   */
  const requestSeqRef = useRef(0);

  const fetchSeed = useCallback(async () => {
    const requestId = ++requestSeqRef.current;
    const isStale = () => requestId !== requestSeqRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const nodes =
        viewMode === 'tagLinked'
          ? await fetchTagSeedNodes()
          : await fetchWorkSeedNodes();
      if (isStale()) return;
      setSeedNodes(nodes);
      setSeedNodesMode(viewMode);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to fetch seed data';
      logger.error('useGraphSeed: fetch failed', { error: message });
      if (isStale()) return;
      setError(message);
      setSeedNodes([]);
      setSeedNodesMode(null);
    } finally {
      if (!isStale()) setIsLoading(false);
    }
  }, [viewMode]);

  useEffect(() => {
    if (!enabled) return;
    fetchSeed();
  }, [fetchSeed, enabled]);

  return { seedNodes, seedNodesMode, isLoading, error, refetch: fetchSeed };
}
