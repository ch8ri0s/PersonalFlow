// SPDX-License-Identifier: EUPL-1.2
/**
 * useConfirmationModal - Hook for confirmation modal using Zustand store
 *
 * This is a drop-in replacement for the context-based confirmation modal.
 * Uses the uiStore for state management.
 */

import { useCallback } from 'react';
import { useUIStore, ConfirmationOptions } from '../../stores';

interface UseConfirmationModalReturn {
  confirm: (options: ConfirmationOptions) => void;
}

/**
 * Hook to trigger confirmation modals
 * Uses Zustand store instead of React Context
 */
export const useConfirmationModal = (): UseConfirmationModalReturn => {
  const openConfirmation = useUIStore((state) => state.openConfirmation);

  const confirm = useCallback(
    (options: ConfirmationOptions) => {
      openConfirmation(options);
    },
    [openConfirmation]
  );

  return { confirm };
};
