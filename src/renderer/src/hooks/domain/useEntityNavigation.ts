// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { entityDirectClient } from '../../ipc/clients';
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

interface NavigationData {
  previousId?: string;
  nextId?: string;
  currentPosition?: number;
  totalItems?: number;
}

export const useEntityNavigation = ({
  entityType,
  currentEntityId,
  basePath,
}: UseEntityNavigationProps): UseEntityNavigationReturn => {
  const navigate = useNavigate();
  const [navData, setNavData] = useState<NavigationData>({});
  const [isLoading, setIsLoading] = useState(false);

  // Fetch prev/next IDs and position info in a single efficient call
  useEffect(() => {
    const fetchNavigationInfo = async () => {
      if (!entityType || !currentEntityId) {
        return;
      }

      setIsLoading(true);
      try {
        const response = await entityDirectClient.navigation({
          currentId: currentEntityId,
          type: entityType,
        });

        if (response.success && response.data) {
          setNavData({
            previousId: response.data.previousId,
            nextId: response.data.nextId,
            currentPosition: response.data.currentPosition,
            totalItems: response.data.totalItems,
          });
        } else {
          setNavData({});
          if (!response.success) {
            logger.error('Failed to fetch navigation info:', {
              error: response.error,
              code: response.code,
            });
          }
        }
      } catch (error) {
        logger.error('Error fetching entity navigation:', { error });
        setNavData({});
      } finally {
        setIsLoading(false);
      }
    };

    fetchNavigationInfo();
  }, [entityType, currentEntityId]);

  const navigateToPrevious = () => {
    if (navData.previousId) {
      navigate(`${basePath}/${navData.previousId}`);
    }
  };

  const navigateToNext = () => {
    if (navData.nextId) {
      navigate(`${basePath}/${navData.nextId}`);
    }
  };

  return {
    navigateToPrevious,
    navigateToNext,
    hasPrevious: !!navData.previousId,
    hasNext: !!navData.nextId,
    isLoading,
    currentPosition: navData.currentPosition,
    totalItems: navData.totalItems,
  };
};
