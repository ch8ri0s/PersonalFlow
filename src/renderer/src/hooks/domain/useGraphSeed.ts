// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphSeed — fetches the top 20 contacts + top 5 companies
 * sorted by updated_at DESC, returning SigmaNodeAttributes-shaped objects.
 */

import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../utils/logger';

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

/** Entity colors matching GraphLegend ENTITY_COLORS */
const SEED_COLORS: Record<string, string> = {
  Contact: '#3b82f6',
  Company: '#f59e0b',
};

function getUpdatedAt(entity: any): number {
  const raw = entity.updated_at || entity.properties?.updated_at || '';
  if (!raw) return 0;
  const ts = new Date(raw).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

function entityToLabel(entity: any, entityType: string): string {
  if (entityType === 'Contact') {
    const first = entity.firstName || entity.properties?.first_name || '';
    const last = entity.lastName || entity.properties?.last_name || '';
    return (
      entity.displayName ||
      `${first} ${last}`.trim() ||
      entity.name ||
      `Contact ${entity.id.slice(0, 8)}`
    );
  }
  return entity.name || `${entityType} ${entity.id.slice(0, 8)}`;
}

function toSigmaNode(entity: any, entityType: string): SigmaNodeAttributes {
  return {
    id: entity.id,
    label: entityToLabel(entity, entityType),
    x: Math.random() * 100,
    y: Math.random() * 100,
    size: entityType === 'Company' ? 14 : 10,
    color: SEED_COLORS[entityType] || '#64748b',
    entityType,
    isSeed: true,
    hiddenNeighborCount: 0,
    expanded: false,
    loadingNeighbors: false,
  };
}

export function useGraphSeed() {
  const [seedNodes, setSeedNodes] = useState<SigmaNodeAttributes[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSeed = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [contactsResult, companiesResult] = await Promise.all([
        window.kg.entity.getByType({ type: 'Contact', lightweight: true }),
        window.kg.entity.getByType({ type: 'Company', lightweight: true }),
      ]);

      const contactEntities =
        contactsResult.data?.entities || contactsResult.data || [];
      const companyEntities =
        companiesResult.data?.entities || companiesResult.data || [];

      const contacts = Array.isArray(contactEntities) ? contactEntities : [];
      const companies = Array.isArray(companyEntities) ? companyEntities : [];

      // Sort by updated_at DESC
      const sortedContacts = [...contacts].sort(
        (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
      );
      const sortedCompanies = [...companies].sort(
        (a, b) => getUpdatedAt(b) - getUpdatedAt(a)
      );

      const topContacts = sortedContacts.slice(0, 20);
      const topCompanies = sortedCompanies.slice(0, 5);

      const nodes: SigmaNodeAttributes[] = [
        ...topContacts.map((e) => toSigmaNode(e, 'Contact')),
        ...topCompanies.map((e) => toSigmaNode(e, 'Company')),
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
  }, []);

  useEffect(() => {
    fetchSeed();
  }, [fetchSeed]);

  return { seedNodes, isLoading, error, refetch: fetchSeed };
}
