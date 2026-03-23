// SPDX-License-Identifier: EUPL-1.2
import { useState, useMemo } from 'react';

export function useNetworkState(tNetwork: (key: string) => string) {
  const [degrees, setDegrees] = useState<number>(2);
  const [selectedRelations, setSelectedRelations] = useState<string[]>([
    'employee_of',
    'colleague_of',
    'interacted_with',
  ]);
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);

  const relationTypeOptions = useMemo(
    () => [
      { value: 'employee_of', label: tNetwork('worksAt') },
      { value: 'colleague_of', label: tNetwork('colleagues') },
      { value: 'manager_of', label: tNetwork('managerOf') },
      { value: 'reports_to', label: tNetwork('reportsTo') },
      { value: 'interacted_with', label: tNetwork('interactedWith') },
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
