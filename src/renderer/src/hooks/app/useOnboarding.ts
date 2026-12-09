// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback, useMemo } from 'react';
import { userDirectClient } from '../../ipc/clients';

/** The onboarding states the backend reader answers (AD-32, Story 93.1). */
export type OnboardingStateName = 'not_started' | 'in_progress' | 'completed';

/** The final onboarding step: step 3, "Setup complete". */
export const ONBOARDING_FINAL_STEP = 3;

/** The status as the backend reader answers it: state + resume step (1–3). */
export interface OnboardingStatus {
  state: OnboardingStateName;
  step: number;
  completed: boolean;
}

export interface OnboardingState {
  isCompleted: boolean;
  currentStep: number;
  state: OnboardingStateName;
  loading: boolean;
}

const NOT_STARTED: CachedOnboardingStatus = {
  isCompleted: false,
  currentStep: 1,
  state: 'not_started',
};

const DEFAULT_STATE: OnboardingState = { ...NOT_STARTED, loading: true };

type CachedOnboardingStatus = {
  isCompleted: boolean;
  currentStep: number;
  state: OnboardingStateName;
};

const STATES: ReadonlySet<string> = new Set<OnboardingStateName>([
  'not_started',
  'in_progress',
  'completed',
]);

/**
 * Normalise a payload or cache entry. A `state` from the reader is trusted;
 * an entry without one (an older localStorage cache, a legacy payload) maps
 * by the reader's own rules: completed → step 3, step 1–3 → in progress,
 * anything else → not started at step 1.
 */
function normalize(raw: {
  state?: unknown;
  completed?: unknown;
  step?: unknown;
}): CachedOnboardingStatus {
  const completed = raw.completed === true;
  const step = typeof raw.step === 'number' ? raw.step : 0;
  const validStep = Number.isInteger(step) && step >= 1 && step <= 3;
  if (typeof raw.state === 'string' && STATES.has(raw.state)) {
    const state = raw.state as OnboardingStateName;
    if (state === 'completed') {
      return { isCompleted: true, currentStep: 3, state };
    }
    return validStep
      ? { isCompleted: false, currentStep: step, state }
      : { ...NOT_STARTED };
  }
  if (completed) {
    return { isCompleted: true, currentStep: 3, state: 'completed' };
  }
  return validStep
    ? { isCompleted: false, currentStep: step, state: 'in_progress' }
    : { ...NOT_STARTED };
}

// ---------------------------------------------------------------------------
// localStorage cache — eliminates the loading spinner for returning users
// by providing an instant cached value while the IPC call validates in bg.
// ---------------------------------------------------------------------------

const ONBOARDING_CACHE_KEY = 'personalflow:onboarding_status';

function getCachedOnboardingStatus(): CachedOnboardingStatus | null {
  try {
    const cached = localStorage.getItem(ONBOARDING_CACHE_KEY);
    if (!cached) return null;
    const parsed = JSON.parse(cached) as {
      isCompleted?: unknown;
      currentStep?: unknown;
      state?: unknown;
    };
    return normalize({
      state: parsed.state,
      completed: parsed.isCompleted,
      step: parsed.currentStep,
    });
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

/** The step whose record is in flight: StrictMode runs effects twice. */
let recordingStep: number | null = null;

/**
 * The latest status read; resolves `true` when it succeeded. A step record
 * waits for it and writes nothing after a failed read: the fallback status
 * is a guess, and recording step 1 from it would un-complete a finished
 * onboarding (`updateOnboarding(1, false)` stores `onboarding_completed: 0`).
 */
let latestRead: Promise<boolean> | null = null;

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
  recordingStep = null;
  latestRead = null;
  writeQueue = Promise.resolve();
  listeners.clear();
  try {
    localStorage.removeItem(ONBOARDING_CACHE_KEY);
  } catch {
    // Ignore — may not have localStorage in test env
  }
}

/**
 * Writes run one at a time, in call order: the backend update is a
 * read-modify-write of the User entity, so a step record `(3, false)` still in
 * flight could otherwise land after the completion `(3, true)` and undo it.
 */
let writeQueue: Promise<unknown> = Promise.resolve();

/** Write `(step, completed)` and cache the status the backend derives. */
function writeOnboarding(step: number, completed: boolean): Promise<boolean> {
  const run = writeQueue.then(() => runOnboardingWrite(step, completed));
  writeQueue = run;
  return run;
}

async function runOnboardingWrite(
  step: number,
  completed: boolean
): Promise<boolean> {
  // A step record queued behind the completion must never un-complete it.
  if (!completed && cachedStatus?.isCompleted) return false;
  try {
    const result = await userDirectClient.updateOnboarding(step, completed);
    if (!result.success) return false;
    updateCache(normalize(result.data ?? { completed, step }));
    return true;
  } catch {
    // Best-effort — step tracking is non-critical
    return false;
  }
}

/**
 * Record that the user entered `step` (Story 93.1 resume). A no-op once
 * onboarding is completed (the DEV `?dev-welcome` bypass must not un-complete
 * it), when that step is already the stored in-progress step, or while the
 * same record is in flight (rate limit 20/min, StrictMode double effects).
 */
async function recordOnboardingStep(step: number): Promise<void> {
  if (latestRead && !(await latestRead)) return;
  const current = cachedStatus;
  if (current?.isCompleted) return;
  if (current?.state === 'in_progress' && current.currentStep === step) return;
  if (recordingStep === step) return;
  recordingStep = step;
  try {
    await writeOnboarding(step, false);
  } finally {
    if (recordingStep === step) recordingStep = null;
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
    const read = (async () => {
      try {
        const result = await userDirectClient.getOnboarding();
        if (result.success && result.data) {
          updateCache(normalize(result.data));
          return true;
        }
      } catch {
        // Falls through to the fallback below
      }
      // A failed read keeps the last known status; with none, not started.
      updateCache(cachedStatus ?? { ...NOT_STARTED });
      return false;
    })();
    latestRead = read;
    await read;
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  /** Step 3's exits: write `(3, true)` — the `onboarding_completed` gate. */
  const completeOnboarding = useCallback(async () => {
    await writeOnboarding(ONBOARDING_FINAL_STEP, true);
  }, []);

  /**
   * Write `(step, false)` unconditionally. The cache takes the status the
   * backend derives from the write, never a value captured at render time.
   */
  const updateStep = useCallback(async (step: number) => {
    await writeOnboarding(step, false);
  }, []);

  const recordStep = useCallback(
    (step: number) => recordOnboardingStep(step),
    []
  );

  const status = useMemo<OnboardingStatus>(
    () => ({
      state: state.state,
      step: state.currentStep,
      completed: state.isCompleted,
    }),
    [state.state, state.currentStep, state.isCompleted]
  );

  return {
    isCompleted: state.isCompleted,
    currentStep: state.currentStep,
    status,
    loading: state.loading,
    completeOnboarding,
    updateStep,
    recordStep,
  };
}
