// SPDX-License-Identifier: EUPL-1.2
import { useState } from 'react';

export function useNetworkState() {
  const [refreshKey, setRefreshKey] = useState<number>(0);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);

  const refresh = () => {
    setRefreshKey((k) => k + 1);
  };

  return {
    refreshKey,
    refresh,
    selectedEntityId,
    setSelectedEntityId,
  };
}
