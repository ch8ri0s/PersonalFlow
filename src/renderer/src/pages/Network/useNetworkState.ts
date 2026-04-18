// SPDX-License-Identifier: EUPL-1.2
import { useState, useMemo } from 'react';

export function useNetworkState(tNetwork: (key: string) => string) {
  const [degrees, setDegrees] = useState<number>(2);
  const [selectedRelations, setSelectedRelations] = useState<string[]>([
    'works_at',
    'tagged_with',
  ]);
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);

  const relationTypeOptions = useMemo(
    () => [
      { value: 'works_at', label: tNetwork('worksAt') },
      { value: 'tagged_with', label: tNetwork('tags') },
      { value: 'reports_to', label: tNetwork('reportsTo') },
      { value: 'manages', label: tNetwork('managerOf') },
      { value: 'colleagues', label: tNetwork('colleagues') },
    ],
    [tNetwork]
  );

  const toggleRelation = (relation: string) => {
    setSelectedRelations((prev) =>
      prev.includes(relation)
        ? prev.filter((r) => r !== relation)
        : [...prev, relation]
    );
  };

  const refresh = () => {
    setRefreshKey((k) => k + 1);
  };

  return {
    degrees,
    setDegrees,
    selectedRelations,
    toggleRelation,
    refreshKey,
    refresh,
    selectedEntityId,
    setSelectedEntityId,
    relationTypeOptions,
  };
}
