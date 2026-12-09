/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  useOnboarding,
  _resetOnboardingCache,
} from '../../../src/renderer/src/hooks/app/useOnboarding';

describe('useOnboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetOnboardingCache();

    // Default: returning user (onboarding completed)
    window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
      success: true,
      data: { completed: true, step: 0 },
    });
    window.kg.user.updateOnboarding = vi.fn().mockResolvedValue({
      success: true,
      data: { completed: true, step: 0 },
    });
  });

  describe('Initial loading state', () => {
    it('starts in loading state', () => {
      const { result } = renderHook(() => useOnboarding());
      expect(result.current.loading).toBe(true);
    });

    it('fetches onboarding status on mount', async () => {
      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(window.kg.user.getOnboarding).toHaveBeenCalledTimes(1);
    });
  });

  describe('Returning user (onboarding completed)', () => {
    it('exposes isCompleted=true when onboarding is done', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { state: 'completed', step: 3, completed: true },
      });

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.isCompleted).toBe(true);
      expect(result.current.currentStep).toBe(3);
      expect(result.current.status).toEqual({
        state: 'completed',
        step: 3,
        completed: true,
      });
    });
  });

  describe('New user (onboarding not completed)', () => {
    it('exposes not_started at step 1 for a fresh install', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { state: 'not_started', step: 1, completed: false },
      });

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.isCompleted).toBe(false);
      expect(result.current.currentStep).toBe(1);
      expect(result.current.status.state).toBe('not_started');
    });

    it('exposes in_progress at the stored step on a relaunch', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { state: 'in_progress', step: 2, completed: false },
      });

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.status).toEqual({
        state: 'in_progress',
        step: 2,
        completed: false,
      });
    });

    it('maps a legacy payload without state by the reader rules', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: false, step: 0 },
      });

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.status).toEqual({
        state: 'not_started',
        step: 1,
        completed: false,
      });
    });

    it('treats an in_progress state with an out-of-range step as not started', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { state: 'in_progress', step: 7, completed: false },
      });

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.status.state).toBe('not_started');
      expect(result.current.currentStep).toBe(1);
    });
  });

  describe('completeOnboarding()', () => {
    it('calls updateOnboarding with completed=true and updates state', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: false, step: 0 },
      });
      window.kg.user.updateOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: true, step: 0 },
      });

      const { result } = renderHook(() => useOnboarding());
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => {
        await result.current.completeOnboarding();
      });

      expect(window.kg.user.updateOnboarding).toHaveBeenCalledWith(3, true);
      expect(result.current.isCompleted).toBe(true);
      expect(result.current.currentStep).toBe(3);
    });
  });

  describe('updateStep()', () => {
    it('calls updateOnboarding with the new step and updates currentStep', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: false, step: 0 },
      });
      window.kg.user.updateOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: false, step: 1 },
      });

      const { result } = renderHook(() => useOnboarding());
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => {
        await result.current.updateStep(1);
      });

      expect(window.kg.user.updateOnboarding).toHaveBeenCalledWith(1, false);
      expect(result.current.currentStep).toBe(1);
    });
  });

  describe('Cache revalidation (stale-while-revalidate)', () => {
    it('re-fires the IPC on mount even when the localStorage cache is populated', async () => {
      // Simulate a returning user whose previous session left a cached value
      // claiming onboarding is complete. The new server-side state says
      // it's been reset (e.g. dev-time `updateOnboarding(0, false)` or a
      // cross-device sync). The hook MUST re-fetch and surface the new
      // value, otherwise the cache becomes a permanent override.
      localStorage.setItem(
        'personalflow:onboarding_status',
        JSON.stringify({ isCompleted: true, currentStep: 2 })
      );
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: false, step: 0 },
      });

      const { result } = renderHook(() => useOnboarding());

      // Synchronous initial render uses the cache (fast path) — no spinner
      expect(result.current.loading).toBe(false);
      expect(result.current.isCompleted).toBe(true);

      // After the IPC settles, the cache is overwritten with the fresh value
      await waitFor(() => expect(result.current.isCompleted).toBe(false));
      expect(window.kg.user.getOnboarding).toHaveBeenCalledTimes(1);
      expect(result.current.currentStep).toBe(1);
      expect(result.current.status.state).toBe('not_started');
    });

    it('accepts an older cache entry without `state`', () => {
      localStorage.setItem(
        'personalflow:onboarding_status',
        JSON.stringify({ isCompleted: false, currentStep: 2 })
      );
      window.kg.user.getOnboarding = vi.fn(() => new Promise(() => undefined));

      const { result } = renderHook(() => useOnboarding());

      expect(result.current.loading).toBe(false);
      expect(result.current.status).toEqual({
        state: 'in_progress',
        step: 2,
        completed: false,
      });
    });
  });

  describe('Error handling', () => {
    it('handles failed IPC call gracefully', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: false,
        error: 'Service unavailable',
      });

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      // Defaults to not completed on error
      expect(result.current.isCompleted).toBe(false);
      expect(result.current.currentStep).toBe(1);
    });

    it('handles network exception gracefully', async () => {
      window.kg.user.getOnboarding = vi
        .fn()
        .mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.isCompleted).toBe(false);
      expect(result.current.currentStep).toBe(1);
    });
  });

  describe('recordStep() (Story 93.1 resume)', () => {
    const mountWith = async (data: unknown) => {
      window.kg.user.getOnboarding = vi
        .fn()
        .mockResolvedValue({ success: true, data });
      const hook = renderHook(() => useOnboarding());
      await waitFor(() => expect(hook.result.current.loading).toBe(false));
      return hook;
    };

    it('records a step that differs from the stored one', async () => {
      window.kg.user.updateOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { state: 'in_progress', step: 2, completed: false },
      });
      const { result } = await mountWith({
        state: 'in_progress',
        step: 1,
        completed: false,
      });

      await act(async () => {
        await result.current.recordStep(2);
      });

      expect(window.kg.user.updateOnboarding).toHaveBeenCalledWith(2, false);
      expect(result.current.status).toEqual({
        state: 'in_progress',
        step: 2,
        completed: false,
      });
    });

    it('records step 1 on a fresh install (not started → in progress)', async () => {
      window.kg.user.updateOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { state: 'in_progress', step: 1, completed: false },
      });
      const { result } = await mountWith({
        state: 'not_started',
        step: 1,
        completed: false,
      });

      await act(async () => {
        await result.current.recordStep(1);
      });

      expect(window.kg.user.updateOnboarding).toHaveBeenCalledWith(1, false);
      expect(result.current.status.state).toBe('in_progress');
    });

    it('skips the write when the step is already the stored in-progress step', async () => {
      const { result } = await mountWith({
        state: 'in_progress',
        step: 2,
        completed: false,
      });

      await act(async () => {
        await result.current.recordStep(2);
      });

      expect(window.kg.user.updateOnboarding).not.toHaveBeenCalled();
    });

    it('never records once onboarding is completed', async () => {
      const { result } = await mountWith({
        state: 'completed',
        step: 3,
        completed: true,
      });

      await act(async () => {
        await result.current.recordStep(1);
      });

      expect(window.kg.user.updateOnboarding).not.toHaveBeenCalled();
      expect(result.current.isCompleted).toBe(true);
    });

    it('writes once while the same record is in flight (StrictMode double effect)', async () => {
      let resolveWrite: (value: unknown) => void = () => undefined;
      window.kg.user.updateOnboarding = vi.fn(
        () =>
          new Promise((resolve) => {
            resolveWrite = resolve;
          })
      );
      const { result } = await mountWith({
        state: 'in_progress',
        step: 1,
        completed: false,
      });

      await act(async () => {
        const first = result.current.recordStep(3);
        const second = result.current.recordStep(3);
        // Writes are queued: the call starts on a later microtask.
        await vi.waitFor(() =>
          expect(window.kg.user.updateOnboarding).toHaveBeenCalled()
        );
        resolveWrite({
          success: true,
          data: { state: 'in_progress', step: 3, completed: false },
        });
        await Promise.all([first, second]);
      });

      expect(window.kg.user.updateOnboarding).toHaveBeenCalledTimes(1);
      expect(result.current.currentStep).toBe(3);
    });

    it('keeps the cached status when the write fails', async () => {
      window.kg.user.updateOnboarding = vi
        .fn()
        .mockRejectedValue(new Error('rate limited'));
      const { result } = await mountWith({
        state: 'in_progress',
        step: 1,
        completed: false,
      });

      await act(async () => {
        await result.current.recordStep(2);
      });

      expect(result.current.currentStep).toBe(1);
    });

    it('a step record in flight never lands after the completion', async () => {
      const resolvers: Array<(value: unknown) => void> = [];
      window.kg.user.updateOnboarding = vi.fn(
        () =>
          new Promise((resolve) => {
            resolvers.push(resolve);
          })
      );
      const { result } = await mountWith({
        state: 'in_progress',
        step: 2,
        completed: false,
      });

      await act(async () => {
        const record = result.current.recordStep(3);
        await vi.waitFor(() => expect(resolvers).toHaveLength(1));
        const complete = result.current.completeOnboarding();
        await Promise.resolve();
        // The completion has not been sent while the record is pending.
        expect(window.kg.user.updateOnboarding).toHaveBeenCalledTimes(1);
        resolvers[0]({
          success: true,
          data: { state: 'in_progress', step: 3, completed: false },
        });
        await vi.waitFor(() => expect(resolvers).toHaveLength(2));
        resolvers[1]({
          success: true,
          data: { state: 'completed', step: 3, completed: true },
        });
        await Promise.all([record, complete]);
      });

      expect(window.kg.user.updateOnboarding).toHaveBeenNthCalledWith(
        1,
        3,
        false
      );
      expect(window.kg.user.updateOnboarding).toHaveBeenNthCalledWith(
        2,
        3,
        true
      );
      expect(result.current.isCompleted).toBe(true);
    });

    it('writes nothing after a failed read, and keeps the last known status', async () => {
      localStorage.setItem(
        'personalflow:onboarding_status',
        JSON.stringify({
          isCompleted: true,
          currentStep: 3,
          state: 'completed',
        })
      );
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: false,
        error: 'database is locked',
      });
      window.kg.user.updateOnboarding = vi.fn();
      const { result } = renderHook(() => useOnboarding());
      await waitFor(() =>
        expect(window.kg.user.getOnboarding).toHaveBeenCalled()
      );

      await act(async () => {
        await result.current.recordStep(1);
      });

      expect(window.kg.user.updateOnboarding).not.toHaveBeenCalled();
      expect(result.current.isCompleted).toBe(true);
    });

    it('writes nothing when the read throws and no status is known', async () => {
      window.kg.user.getOnboarding = vi
        .fn()
        .mockRejectedValue(new Error('IPC down'));
      window.kg.user.updateOnboarding = vi.fn();
      const { result } = renderHook(() => useOnboarding());
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => {
        await result.current.recordStep(1);
      });

      expect(window.kg.user.updateOnboarding).not.toHaveBeenCalled();
      expect(result.current.status.state).toBe('not_started');
    });

    it('drops a step record queued behind the completion', async () => {
      window.kg.user.updateOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { state: 'completed', step: 3, completed: true },
      });
      const { result } = await mountWith({
        state: 'in_progress',
        step: 3,
        completed: false,
      });

      await act(async () => {
        const complete = result.current.completeOnboarding();
        const update = result.current.updateStep(2);
        await Promise.all([complete, update]);
      });

      expect(window.kg.user.updateOnboarding).toHaveBeenCalledTimes(1);
      expect(window.kg.user.updateOnboarding).toHaveBeenCalledWith(3, true);
      expect(result.current.isCompleted).toBe(true);
    });
  });
});
