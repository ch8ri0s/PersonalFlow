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

export function useOnboarding() {
  const [state, setState] = useState<OnboardingState>(DEFAULT_STATE);

  const fetchStatus = useCallback(async () => {
    try {
      const result = await window.kg.user.getOnboarding();
      if (result.success && result.data) {
        setState({
          isCompleted: result.data.completed,
          currentStep: result.data.step,
          loading: false,
        });
      } else {
        setState({ isCompleted: false, currentStep: 0, loading: false });
      }
    } catch {
      setState({ isCompleted: false, currentStep: 0, loading: false });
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
        setState((prev) => ({ ...prev, currentStep: step }));
      }
    } catch {
      // Best-effort — step tracking is non-critical
    }
  }, []);

  return {
    isCompleted: state.isCompleted,
    currentStep: state.currentStep,
    loading: state.loading,
    completeOnboarding,
    updateStep,
  };
}
