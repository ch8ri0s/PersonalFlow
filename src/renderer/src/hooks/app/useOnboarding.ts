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

// ---------------------------------------------------------------------------
// localStorage cache — eliminates the loading spinner for returning users
// by providing an instant cached value while the IPC call validates in bg.
// ---------------------------------------------------------------------------

const ONBOARDING_CACHE_KEY = 'personalflow:onboarding_status';

type CachedOnboardingStatus = { isCompleted: boolean; currentStep: number };

function getCachedOnboardingStatus(): CachedOnboardingStatus | null {
  try {
    const cached = localStorage.getItem(ONBOARDING_CACHE_KEY);
    if (!cached) return null;
    return JSON.parse(cached) as CachedOnboardingStatus;
  } catch {
    return null;
  }
}

function setCachedOnboardingStatus(status: CachedOnboardingStatus): void {
  try {
    localStorage.setItem(ONBOARDING_CACHE_KEY, JSON.stringify(status));
  } catch {
    // localStorage full or unavailable — non-critical
  }
}

// ---------------------------------------------------------------------------
// Module-level in-memory cache (per-session, shared across hook instances)
// ---------------------------------------------------------------------------

/** Module-level cache so the IPC call only fires once per session */
let cachedStatus: CachedOnboardingStatus | null = null;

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

/** Update both in-memory and localStorage caches, then broadcast */
function updateCache(status: CachedOnboardingStatus): void {
  cachedStatus = status;
  setCachedOnboardingStatus(status);
  notifyListeners();
}

/** Reset the module-level cache (for tests only) */
export function _resetOnboardingCache(): void {
  cachedStatus = null;
  listeners.clear();
  try {
    localStorage.removeItem(ONBOARDING_CACHE_KEY);
  } catch {
    // Ignore — may not have localStorage in test env
  }
}

export function useOnboarding() {
  const [state, setState] = useState<OnboardingState>(() => {
    // 1. In-memory cache (fastest — same session)
    if (cachedStatus) return { ...cachedStatus, loading: false };
    // 2. localStorage cache (fast — cross-session, eliminates spinner)
    const localCached = getCachedOnboardingStatus();
    if (localCached) {
      cachedStatus = localCached;
      return { ...localCached, loading: false };
    }
    // 3. No cache — show loading while IPC resolves
    return DEFAULT_STATE;
  });

  // Subscribe this instance so it receives cross-instance updates
  useEffect(() => {
    listeners.add(setState);
    return () => {
      listeners.delete(setState);
    };
  }, []);

  const fetchStatus = useCallback(async () => {
    // Always re-fetch on mount, even on a cache hit. The cache exists to
    // give the FIRST render a synchronous value (see the useState
    // initializer above) — it's not authoritative. Without this re-fetch
    // the cache becomes permanent: server-side changes (a dev-time
    // onboarding reset, a future cross-device sync, anything that
    // mutates the User entity outside this renderer) never propagate
    // until the user clears localStorage by hand.
    try {
      const result = await userDirectClient.getOnboarding();
      if (result.success && result.data) {
        const data = result.data as { completed: boolean; step: number };
        updateCache({
          isCompleted: data.completed,
          currentStep: data.step,
        });
      } else {
        updateCache({ isCompleted: false, currentStep: 0 });
      }
    } catch {
      updateCache({ isCompleted: false, currentStep: 0 });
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
        updateCache({ isCompleted: true, currentStep: state.currentStep });
      }
    } catch {
      // Best-effort — callers handle navigation regardless
    }
  }, [state.currentStep]);

  const updateStep = useCallback(async (step: number) => {
    try {
      const result = await userDirectClient.updateOnboarding(step, false);
      if (result.success) {
        updateCache({ isCompleted: state.isCompleted, currentStep: step });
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
