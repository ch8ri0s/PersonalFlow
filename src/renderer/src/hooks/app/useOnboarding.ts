// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';
import { userDirectClient } from '../../ipc/clients';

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

/**
 * Set of setState callbacks from all mounted useOnboarding instances.
 * When one instance mutates the cache, it notifies all others so they
 * pick up the new value without a fresh IPC call.
 */
const listeners = new Set<(s: OnboardingState) => void>();

/** Broadcast updated cache to every mounted hook instance */
function notifyListeners() {
  if (!cachedStatus) return;
  const next: OnboardingState = { ...cachedStatus, loading: false };
  listeners.forEach((fn) => fn(next));
}

/** Reset the module-level cache (for tests only) */
export function _resetOnboardingCache(): void {
  cachedStatus = null;
  listeners.clear();
}

export function useOnboarding() {
  const [state, setState] = useState<OnboardingState>(
    cachedStatus ? { ...cachedStatus, loading: false } : DEFAULT_STATE
  );

  // Subscribe this instance so it receives cross-instance updates
  useEffect(() => {
    listeners.add(setState);
    return () => {
      listeners.delete(setState);
    };
  }, []);

  const fetchStatus = useCallback(async () => {
    if (cachedStatus) {
      setState({ ...cachedStatus, loading: false });
      return;
    }
    try {
      const result = await userDirectClient.getOnboarding();
      if (result.success && result.data) {
        const data = result.data as { completed: boolean; step: number };
        cachedStatus = {
          isCompleted: data.completed,
          currentStep: data.step,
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
      const result = await userDirectClient.updateOnboarding(
        state.currentStep,
        true
      );
      if (result.success) {
        cachedStatus = { isCompleted: true, currentStep: state.currentStep };
        notifyListeners();
      }
    } catch {
      // Best-effort — callers handle navigation regardless
    }
  }, [state.currentStep]);

  const updateStep = useCallback(async (step: number) => {
    try {
      const result = await userDirectClient.updateOnboarding(step, false);
      if (result.success) {
        cachedStatus = { isCompleted: state.isCompleted, currentStep: step };
        notifyListeners();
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
