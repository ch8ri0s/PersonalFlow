// SPDX-License-Identifier: EUPL-1.2
import { useMemo } from 'react';
import type { NetworkAnalysis } from '../types';

interface UseNetworkAnalysisParams {
  entityId?: string;
  relationships: any[];
}

export const useNetworkAnalysis = ({
  entityId,
  relationships,
}: UseNetworkAnalysisParams): NetworkAnalysis | null => {
  return useMemo(() => {
    if (!entityId || relationships.length === 0) {
      return null;
    }

    const totalStrength = relationships.reduce(
      (sum, rel) => sum + rel.strength,
      0
    );
    const avgStrength = totalStrength / relationships.length;

    const keyConnections = relationships
      .filter((rel) => rel.strength > 0.5)
      .map((rel) => ({
        entityName: rel.fromEntity?.name || rel.toEntity?.name || 'Unknown',
        relationshipType: (rel.relationType ?? '').replace(/_/g, ' '),
        strength: rel.strength,
      }))
      .slice(0, 5);

    const centralityScore = Math.min(
      1.0,
      (relationships.length * avgStrength) / 5
    );
    const clusteringCoefficient = relationships.length > 1 ? avgStrength : 0;

    return {
      connectionStrength: avgStrength,
      keyConnections,
      centralityScore,
      clusteringCoefficient,
    };
  }, [entityId, relationships]);
};
