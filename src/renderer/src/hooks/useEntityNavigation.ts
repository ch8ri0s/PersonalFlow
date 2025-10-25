import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { logger } from '../utils/logger';

interface UseEntityNavigationProps {
  entityType: string;
  currentEntityId?: string;
  basePath: string;
}

interface UseEntityNavigationReturn {
  navigateToPrevious: () => void;
  navigateToNext: () => void;
  hasPrevious: boolean;
  hasNext: boolean;
}

export const useEntityNavigation = ({
  entityType,
  currentEntityId,
  basePath,
}: UseEntityNavigationProps): UseEntityNavigationReturn => {
  const navigate = useNavigate();
  const [entityIds, setEntityIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);

  // Fetch all entity IDs for navigation
  useEffect(() => {
    const fetchEntityIds = async () => {
      try {
        const response = await window.kg.entity.query({
          type: entityType,
          limit: 10000, // Get all entities
        });

        if (response.success && response.data) {
          const ids = response.data.map((entity: any) => entity.id);
          setEntityIds(ids);

          // Find current entity's index
          if (currentEntityId) {
            const idx = ids.indexOf(currentEntityId);
            setCurrentIndex(idx);
          }
        }
      } catch (error) {
        logger.error('Failed to fetch entity IDs for navigation:', { error });
      }
    };

    if (entityType && currentEntityId) {
      fetchEntityIds();
    }
  }, [entityType, currentEntityId]);

  const navigateToPrevious = () => {
    if (currentIndex > 0 && entityIds.length > 0) {
      const previousId = entityIds[currentIndex - 1];
      navigate(`${basePath}/${previousId}`);
    }
  };

  const navigateToNext = () => {
    if (currentIndex < entityIds.length - 1 && entityIds.length > 0) {
      const nextId = entityIds[currentIndex + 1];
      navigate(`${basePath}/${nextId}`);
    }
  };

  const hasPrevious = currentIndex > 0;
  const hasNext = currentIndex < entityIds.length - 1 && currentIndex >= 0;

  return {
    navigateToPrevious,
    navigateToNext,
    hasPrevious,
    hasNext,
  };
};
