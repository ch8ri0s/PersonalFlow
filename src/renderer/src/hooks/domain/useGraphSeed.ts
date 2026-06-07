// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphSeed — fetches all entities relevant to the current graph view mode,
 * sorted by updated_at DESC, returning SigmaNodeAttributes-shaped objects.
 *
 * - allRelationships / workRelationships: all Contacts + all Companies
 * - tagLinked: all Contacts + all Tags
 */

import { useState, useEffect, useCallback } from 'react';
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
  entityType: 'Contact' | 'Company' | string;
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
  if (result && result.success === false) {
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

/** Approximate initial Y positions (Sigma Y-up: positive = top of screen).
 * runLayeredLayout will recompute final Y and X based on actual node counts.
 * These just prevent a jarring initial jump from circle to layered layout. */
const TAG_MODE_Y_BANDS: Record<string, number> = {
  Tag: 15000,
  Contact: 0,
  Company: -15000,
};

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
    // Pre-position at the correct Y band. runLayeredLayout will refine X
    // spacing after seed edges load, but having correct Y from the start
    // avoids a jarring jump from circle to bands.
    y = TAG_MODE_Y_BANDS[entityType] ?? TAG_MODE_Y_BANDS['Contact'];
    // Spread evenly across X using the same 60-unit gap as runLayeredLayout
    const bandWidth = Math.max(bandTotal - 1, 1) * 60;
    x = bandTotal > 1 ? -(bandWidth / 2) + index * 60 : 0;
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
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSeed = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const isTagMode = viewMode === 'tagLinked';

      if (isTagMode) {
        // Tag mode: fetch all 3 types for the layered layout
        // Tags (top) → Contacts (middle) → Companies (bottom)
        const [contactsResult, tagsResult, companiesResult] = await Promise.all(
          [
            entityDirectClient.getByType({
              type: 'Contact',
              lightweight: true,
            }),
            entityDirectClient.getByType({ type: 'Tag', lightweight: true }),
            entityDirectClient.getByType({
              type: 'Company',
              lightweight: true,
            }),
          ]
        );

        const contacts = unwrapEntities(contactsResult);
        const tags = unwrapEntities(tagsResult);
        const companies = unwrapEntities(companiesResult);

        const sortedContacts = [...contacts].sort(
          (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
        );
        const sortedTags = [...tags].sort(
          (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
        );
        const sortedCompanies = [...companies].sort(
          (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
        );

        const nodes: SigmaNodeAttributes[] = [
          ...sortedTags.map((e, i) =>
            toSigmaNode(e, 'Tag', i, sortedTags.length, true)
          ),
          ...sortedContacts.map((e, i) =>
            toSigmaNode(e, 'Contact', i, sortedContacts.length, true)
          ),
          ...sortedCompanies.map((e, i) =>
            toSigmaNode(e, 'Company', i, sortedCompanies.length, true)
          ),
        ];

        setSeedNodes(nodes);
      } else if (viewMode === 'workRelationships') {
        // Work mode: company-centered — seed only Companies.
        // Contacts appear when a Company node is expanded (clicked).
        const companiesResult = await entityDirectClient.getByType({
          type: 'Company',
          lightweight: true,
        });

        const companies = unwrapEntities(companiesResult);

        const sortedCompanies = [...companies].sort(
          (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
        );

        const nodes: SigmaNodeAttributes[] = sortedCompanies.map((e, i) =>
          toSigmaNode(e, 'Company', i, sortedCompanies.length, false)
        );

        setSeedNodes(nodes);
      } else {
        // All mode: contacts + companies, circular spread
        const [contactsResult, companiesResult] = await Promise.all([
          entityDirectClient.getByType({ type: 'Contact', lightweight: true }),
          entityDirectClient.getByType({ type: 'Company', lightweight: true }),
        ]);

        const contacts = unwrapEntities(contactsResult);
        const companies = unwrapEntities(companiesResult);

        const sortedContacts = [...contacts].sort(
          (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
        );
        const sortedCompanies = [...companies].sort(
          (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
        );

        const total = sortedContacts.length + sortedCompanies.length;
        const nodes: SigmaNodeAttributes[] = [
          ...sortedContacts.map((e, i) =>
            toSigmaNode(e, 'Contact', i, total, false)
          ),
          ...sortedCompanies.map((e, i) =>
            toSigmaNode(e, 'Company', sortedContacts.length + i, total, false)
          ),
        ];

        setSeedNodes(nodes);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to fetch seed data';
      logger.error('useGraphSeed: fetch failed', { error: message });
      setError(message);
      setSeedNodes([]);
    } finally {
      setIsLoading(false);
    }
  }, [viewMode]);

  useEffect(() => {
    if (!enabled) return;
    fetchSeed();
  }, [fetchSeed, enabled]);

  return { seedNodes, isLoading, error, refetch: fetchSeed };
}
