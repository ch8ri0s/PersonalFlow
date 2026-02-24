// SPDX-License-Identifier: EUPL-1.2
import { useEffect } from 'react';
import { findDefaultEntity } from './helpers/bootstrapHelper';

interface UseBootstrapEntityProps {
  selectedEntityId: string | null;
  setSelectedEntityId: (id: string | null) => void;
}

export function useBootstrapEntity({
  selectedEntityId,
  setSelectedEntityId,
}: UseBootstrapEntityProps) {
  useEffect(() => {
    const bootstrapCenter = async () => {
      const entityId = await findDefaultEntity();
      if (entityId) {
        setSelectedEntityId(entityId);
      }
    };

    if (!selectedEntityId) {
      bootstrapCenter();
    }
  }, [selectedEntityId, setSelectedEntityId]);
}
