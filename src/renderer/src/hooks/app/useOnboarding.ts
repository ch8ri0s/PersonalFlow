// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';

export interface OnboardingState {
  isCompleted: boolean;
  currentStep: number;
  loading: boolean;
}

const DEFAULT_STATE: OnboardingState = {
  isCompleted: false,
  currentStep: 0,
  loading: true,
};

/** Module-level cache so the IPC call only fires once per session */
let cachedStatus: { isCompleted: boolean; currentStep: number } | null = null;

/** Reset the module-level cache (for tests only) */
export function _resetOnboardingCache(): void {
  cachedStatus = null;
}

export function useOnboarding() {
  const [state, setState] = useState<OnboardingState>(
    cachedStatus ? { ...cachedStatus, loading: false } : DEFAULT_STATE
  );

  const fetchStatus = useCallback(async () => {
    if (cachedStatus) {
      setState({ ...cachedStatus, loading: false });
      return;
    }
    try {
      const result = await window.kg.user.getOnboarding();
      if (result.success && result.data) {
        cachedStatus = {
          isCompleted: result.data.completed,
          currentStep: result.data.step,
        };
        setState({ ...cachedStatus, loading: false });
      } else {
        cachedStatus = { isCompleted: false, currentStep: 0 };
        setState({ ...cachedStatus, loading: false });
      }
    } catch {
      cachedStatus = { isCompleted: false, currentStep: 0 };
      setState({ ...cachedStatus, loading: false });
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const completeOnboarding = useCallback(async () => {
    try {
      const result = await window.kg.user.updateOnboarding(
        state.currentStep,
        true
      );
      if (result.success) {
        cachedStatus = { isCompleted: true, currentStep: state.currentStep };
        setState((prev) => ({ ...prev, isCompleted: true }));
      }
    } catch {
      // Best-effort — callers handle navigation regardless
    }
  }, [state.currentStep]);

  const updateStep = useCallback(async (step: number) => {
    try {
      const result = await window.kg.user.updateOnboarding(step, false);
      if (result.success) {
        cachedStatus = { isCompleted: state.isCompleted, currentStep: step };
        setState((prev) => ({ ...prev, currentStep: step }));
      }
    } catch {
      // Best-effort — step tracking is non-critical
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    isCompleted: state.isCompleted,
    currentStep: state.currentStep,
    loading: state.loading,
    completeOnboarding,
    updateStep,
  };
}
