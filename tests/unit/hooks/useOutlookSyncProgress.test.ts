/**
 * @vitest-environment happy-dom
 *
 * useOutlookSyncProgress — Story 54.5, the app-root listener for background
 * Outlook syncs: a finished run that completed (or a reauth skip) reloads the
 * Outlook card through the completion store; anything else stays silent.
 */
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  refreshesOutlookCard,
  useOutlookSyncProgress,
} from '../../../src/renderer/src/hooks/app/useOutlookSyncProgress';
import {
  resetOutlookSyncCompletionStore,
  subscribeToOutlookSyncCompletion,
} from '../../../src/renderer/src/hooks/app/outlookSyncCompletionStore';
import { OUTLOOK_SYNC_PROGRESS_EVENT } from '../../../src/shared/ipcChannelAllowlist';

describe('useOutlookSyncProgress', () => {
  let handler: ((data?: unknown) => void) | undefined;
  let unsubscribe: ReturnType<typeof vi.fn>;
  let on: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    resetOutlookSyncCompletionStore();
    handler = undefined;
    unsubscribe = vi.fn();
    on = vi.fn((channel: string, cb: (data?: unknown) => void) => {
      if (channel === OUTLOOK_SYNC_PROGRESS_EVENT) handler = cb;
      return unsubscribe;
    });
    Object.defineProperty(globalThis, 'kg', {
      value: { on },
      writable: true,
      configurable: true,
    });
  });

  it('subscribes to outlook:sync:progress and unsubscribes on unmount', () => {
    const { unmount } = renderHook(() => useOutlookSyncProgress());
    expect(on).toHaveBeenCalledWith(
      'outlook:sync:progress',
      expect.any(Function)
    );
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ phase: 'finished', trigger: 'interval', status: 'completed' }, 1],
    [
      {
        phase: 'finished',
        trigger: 'focus',
        status: 'skipped',
        reason: 'reauth',
      },
      1,
    ],
    [
      {
        phase: 'finished',
        trigger: 'focus',
        status: 'skipped',
        reason: 'not_connected',
      },
      0,
    ],
    [{ phase: 'finished', trigger: 'interval', status: 'failed' }, 0],
    [{ phase: 'started', trigger: 'interval' }, 0],
    [{ phase: 'unknown' }, 0],
    [undefined, 0],
  ])('%j reloads the card %i time(s)', (event, times) => {
    const published = vi.fn();
    subscribeToOutlookSyncCompletion(published);
    renderHook(() => useOutlookSyncProgress());
    handler?.(event);
    expect(published).toHaveBeenCalledTimes(times);
  });

  it('is inert without a kg bridge', () => {
    Object.defineProperty(globalThis, 'kg', {
      value: undefined,
      writable: true,
      configurable: true,
    });
    const { unmount } = renderHook(() => useOutlookSyncProgress());
    expect(() => unmount()).not.toThrow();
  });

  it('refreshesOutlookCard only for completed runs and reauth skips', () => {
    expect(refreshesOutlookCard({ phase: 'started' })).toBe(false);
    expect(
      refreshesOutlookCard({ phase: 'finished', status: 'completed' })
    ).toBe(true);
  });
});
