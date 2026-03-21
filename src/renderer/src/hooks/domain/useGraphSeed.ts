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

interface LightweightEntity {
  id: string;
  name?: string;
  updated_at?: string;
  properties?: Record<string, unknown>;
}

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

function getUpdatedAt(entity: LightweightEntity): number {
  const raw =
    entity.updated_at ||
    (entity.properties?.updated_at as string | undefined) ||
    '';
  if (!raw) return 0;
  const ts = new Date(raw).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

function entityToLabel(entity: LightweightEntity, entityType: string): string {
  if (entityType === 'Contact') {
    return getContactDisplayName(
      (entity.properties ?? entity) as Record<string, unknown>
    );
  }
  return entity.name || `${entityType} ${entity.id.slice(0, 8)}`;
}

function toSigmaNode(
  entity: LightweightEntity,
  entityType: string,
  index: number,
  total: number
): SigmaNodeAttributes {
  // Deterministic initial position — circular spread avoids random layout churn on refetch
  const angle = (2 * Math.PI * index) / Math.max(total, 1);
  return {
    id: entity.id,
    label: entityToLabel(entity, entityType),
    x: 50 + 40 * Math.cos(angle),
    y: 50 + 40 * Math.sin(angle),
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
      // tagLinked mode: contacts + tags (no companies)
      // all/work modes: contacts + companies
      const isTagMode = viewMode === 'tagLinked';
      const secondaryType = isTagMode ? 'Tag' : 'Company';

      const [contactsResult, secondaryResult] = await Promise.all([
        window.kg.entity.getByType({ type: 'Contact', lightweight: true }),
        window.kg.entity.getByType({ type: secondaryType, lightweight: true }),
      ]);

      const contactEntities =
        contactsResult.data?.entities || contactsResult.data || [];
      const secondaryEntities =
        secondaryResult.data?.entities || secondaryResult.data || [];

      const contacts = Array.isArray(contactEntities) ? contactEntities : [];
      const secondary = Array.isArray(secondaryEntities)
        ? secondaryEntities
        : [];

      // Sort by updated_at DESC — no slice, show entire contact base
      const sortedContacts = [...contacts].sort(
        (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
      );
      const sortedSecondary = [...secondary].sort(
        (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
      );

      const total = sortedContacts.length + sortedSecondary.length;
      const nodes: SigmaNodeAttributes[] = [
        ...sortedContacts.map((e, i) => toSigmaNode(e, 'Contact', i, total)),
        ...sortedSecondary.map((e, i) =>
          toSigmaNode(e, secondaryType, sortedContacts.length + i, total)
        ),
      ];

      setSeedNodes(nodes);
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
