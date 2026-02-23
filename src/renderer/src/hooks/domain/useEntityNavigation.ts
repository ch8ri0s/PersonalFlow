// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { logger } from '../../utils/logger';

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
  isLoading: boolean;
  currentPosition?: number;
  totalItems?: number;
}

interface NavigationInfo {
  previousId?: string;
  nextId?: string;
}

interface PositionInfo {
  currentPosition: number;
  totalItems: number;
}

export const useEntityNavigation = ({
  entityType,
  currentEntityId,
  basePath,
}: UseEntityNavigationProps): UseEntityNavigationReturn => {
  const navigate = useNavigate();
  const [navigationInfo, setNavigationInfo] = useState<NavigationInfo>({});
  const [positionInfo, setPositionInfo] = useState<PositionInfo | undefined>(
    undefined
  );
  const [isLoading, setIsLoading] = useState(false);

  // Fetch adjacent entity IDs using cursor-based navigation
  useEffect(() => {
    const fetchNavigationInfo = async () => {
      if (!entityType || !currentEntityId) {
        return;
      }

      setIsLoading(true);
      try {
        // Use efficient navigation endpoint that only fetches prev/next IDs
        const response = await window.kg.entity.navigation({
          currentId: currentEntityId,
          type: entityType,
        });

        if (response.success && response.data) {
          setNavigationInfo({
            previousId: response.data.previousId,
            nextId: response.data.nextId,
          });
        } else {
          // Clear navigation if request fails
          setNavigationInfo({});
          if (!response.success) {
            logger.error('Failed to fetch navigation info:', {
              error: response.error,
              code: response.code,
            });
          }
        }
      } catch (error) {
        logger.error('Error fetching entity navigation:', { error });
        setNavigationInfo({});
      } finally {
        setIsLoading(false);
      }
    };

    fetchNavigationInfo();
  }, [entityType, currentEntityId]);

  // Fetch position information separately (only IDs for efficiency)
  useEffect(() => {
    const fetchPositionInfo = async () => {
      if (!entityType || !currentEntityId) {
        return;
      }

      try {
        // Fetch entity IDs for position calculation
        const response = await window.kg.entity.query({
          type: entityType,
          limit: 10000,
        });

        if (response.success && response.data?.entities) {
          const ids = response.data.entities.map((entity: any) => entity.id);
          const currentIndex = ids.indexOf(currentEntityId);

          if (currentIndex !== -1) {
            setPositionInfo({
              currentPosition: currentIndex + 1, // 1-based for display
              totalItems: ids.length,
            });
          } else {
            setPositionInfo(undefined);
          }
        }
      } catch (error) {
        logger.error('Error fetching position info:', { error });
        setPositionInfo(undefined);
      }
    };

    fetchPositionInfo();
  }, [entityType, currentEntityId]);

  const navigateToPrevious = () => {
    if (navigationInfo.previousId) {
      navigate(`${basePath}/${navigationInfo.previousId}`);
    }
  };

  const navigateToNext = () => {
    if (navigationInfo.nextId) {
      navigate(`${basePath}/${navigationInfo.nextId}`);
    }
  };

  const hasPrevious = !!navigationInfo.previousId;
  const hasNext = !!navigationInfo.nextId;

  return {
    navigateToPrevious,
    navigateToNext,
    hasPrevious,
    hasNext,
    isLoading,
    currentPosition: positionInfo?.currentPosition,
    totalItems: positionInfo?.totalItems,
  };
};
