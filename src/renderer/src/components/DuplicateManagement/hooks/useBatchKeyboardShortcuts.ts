// SPDX-License-Identifier: EUPL-1.2
 
/* Keyboard handler uses switch statement which inherently increases cyclomatic complexity */

/**
 * useBatchKeyboardShortcuts Hook
 *
 * Handles keyboard shortcuts for batch review navigation:
 * - N: Next group
 * - P: Previous group
 * - S: Skip current group
 * - D: Dismiss current group
 * - Escape: Back to list
 */

import { useEffect } from 'react';
import type { DuplicateGroup } from '../../../../../contracts/dedup/duplicate-detection.contract';
import type { BatchSession } from '../../../hooks/domain/useDuplicateDetection';

interface UseBatchKeyboardShortcutsProps {
  isLoading: boolean;
  batchSession: BatchSession | null;
  isFirst: boolean;
  isLast: boolean;
  currentBatchGroup: DuplicateGroup | null;
  nextBatchGroup: () => void;
  previousBatchGroup: () => void;
  handleSkip: () => void;
  handleDismiss: () => void;
  handleBack: () => void;
}

export const useBatchKeyboardShortcuts = ({
  isLoading,
  batchSession,
  isFirst,
  isLast,
  currentBatchGroup,
  nextBatchGroup,
  previousBatchGroup,
  handleSkip,
  handleDismiss,
  handleBack,
}: UseBatchKeyboardShortcutsProps): void => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Don't intercept when typing in form fields
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      ) {
        return;
      }

      // Don't handle shortcuts when loading or no session
      if (isLoading || !batchSession) return;

      switch (event.key.toLowerCase()) {
        case 'n':
          if (!isLast) nextBatchGroup();
          break;
        case 'p':
          if (!isFirst) previousBatchGroup();
          break;
        case 's':
          if (currentBatchGroup) handleSkip();
          break;
        case 'd':
          if (currentBatchGroup) handleDismiss();
          break;
        case 'escape':
          handleBack();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isLoading,
    batchSession,
    isFirst,
    isLast,
    currentBatchGroup,
    nextBatchGroup,
    previousBatchGroup,
    handleSkip,
    handleDismiss,
    handleBack,
  ]);
};
