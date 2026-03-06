// SPDX-License-Identifier: EUPL-1.2
/**
 * useFormVariantState - State management for FormVariant
 *
 * Uses existing useStreamlinedContactForm and useStreamlinedWorkflow hooks
 * for compatibility with existing form components.
 */

import { useState, useCallback, useEffect } from 'react';
import {
  useStreamlinedContactForm,
  useStreamlinedWorkflow,
} from '../../../hooks';
import type { UseStreamlinedContactFormReturn } from '../../../hooks/domain/useStreamlinedContactForm';
import type { UseStreamlinedWorkflowReturn } from '../../../hooks/domain/useStreamlinedWorkflow';
import type { StreamlinedContactData } from '../../../types/streamlinedContact';

// =============================================================================
// Types
// =============================================================================

export interface UseFormVariantStateParams {
  initialData: Partial<StreamlinedContactData>;
  displayMode: 'simple' | 'background' | 'full';
}

export interface UseFormVariantStateResult {
  formHook: UseStreamlinedContactFormReturn;
  workflowHook: UseStreamlinedWorkflowReturn;
  isEditMode: boolean;
  setIsEditMode: (value: boolean) => void;
  resetAll: () => void;
}

// =============================================================================
// Hook
// =============================================================================

export function useFormVariantState({
  initialData,
  displayMode,
}: UseFormVariantStateParams): UseFormVariantStateResult {
  const [isEditMode, setIsEditMode] = useState(false);

  const formHook = useStreamlinedContactForm({
    initialData,
    mode: displayMode,
  });

  const workflowHook = useStreamlinedWorkflow();

  const resetAll = useCallback(() => {
    formHook.resetForm();
    workflowHook.resetWorkflow();
  }, [formHook, workflowHook]);

  return {
    formHook,
    workflowHook,
    isEditMode,
    setIsEditMode,
    resetAll,
  };
}

// =============================================================================
// Auto-proceed timer effect (for background mode)
// =============================================================================

export function useConfirmationAutoProceeed(
  confirmationTimer: number | null,
  onProceed: () => void
): void {
  useEffect(() => {
    if (confirmationTimer === 0) {
      onProceed();
    }
  }, [confirmationTimer, onProceed]);
}
