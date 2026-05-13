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
        data: { completed: true, step: 2 },
      });

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.isCompleted).toBe(true);
      expect(result.current.currentStep).toBe(2);
    });
  });

  describe('New user (onboarding not completed)', () => {
    it('exposes isCompleted=false when onboarding is not done', async () => {
      window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
        success: true,
        data: { completed: false, step: 0 },
      });

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.isCompleted).toBe(false);
      expect(result.current.currentStep).toBe(0);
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

      expect(window.kg.user.updateOnboarding).toHaveBeenCalledWith(
        expect.any(Number),
        true
      );
      expect(result.current.isCompleted).toBe(true);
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
      expect(result.current.currentStep).toBe(0);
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
      expect(result.current.currentStep).toBe(0);
    });

    it('handles network exception gracefully', async () => {
      window.kg.user.getOnboarding = vi
        .fn()
        .mockRejectedValue(new Error('Network error'));

      const { result } = renderHook(() => useOnboarding());

      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(result.current.isCompleted).toBe(false);
      expect(result.current.currentStep).toBe(0);
    });
  });
});
