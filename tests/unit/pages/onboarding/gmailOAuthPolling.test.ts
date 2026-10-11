// SPDX-License-Identifier: EUPL-1.2
/**
 * pollOAuthStatus — one tick of the Gmail onboarding OAuth poll. Pins the
 * re-entrancy guard, the stale-attempt check, and the three-strikes failure
 * threshold for both failed results and thrown calls.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getStatus } = vi.hoisted(() => ({ getStatus: vi.fn() }));
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  gmailClient: { getStatus: (...args: unknown[]) => getStatus(...args) },
}));

import {
  pollOAuthStatus,
  type OAuthPollOptions,
} from '../../../../src/renderer/src/pages/onboarding/gmailOAuthPolling';

function makeOptions(
  overrides: Partial<OAuthPollOptions> = {}
): OAuthPollOptions & { onConnected: ReturnType<typeof vi.fn> } {
  return {
    attemptId: 'attempt-1',
    activeAttemptRef: { current: 'attempt-1' },
    inFlightRef: { current: false },
    failureCountRef: { current: 0 },
    onConnected: vi.fn(),
    onFailure: vi.fn(),
    fallbackError: 'fallback',
    ...overrides,
  } as OAuthPollOptions & { onConnected: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('pollOAuthStatus', () => {
  it('skips the tick entirely while a previous tick is in flight', async () => {
    const options = makeOptions({ inFlightRef: { current: true } });
    await pollOAuthStatus(options);
    expect(getStatus).not.toHaveBeenCalled();
    expect(options.inFlightRef.current).toBe(true);
  });

  it('fires onConnected once the status reports connected, then releases the guard', async () => {
    getStatus.mockResolvedValue({ success: true, data: { connected: true } });
    const options = makeOptions();
    await pollOAuthStatus(options);
    expect(options.onConnected).toHaveBeenCalledTimes(1);
    expect(options.onFailure).not.toHaveBeenCalled();
    expect(options.inFlightRef.current).toBe(false);
  });

  it('ignores a connected status that belongs to a superseded attempt', async () => {
    getStatus.mockResolvedValue({ success: true, data: { connected: true } });
    const options = makeOptions({ activeAttemptRef: { current: 'attempt-2' } });
    await pollOAuthStatus(options);
    expect(options.onConnected).not.toHaveBeenCalled();
    expect(options.onFailure).not.toHaveBeenCalled();
  });

  it('stays quiet while not yet connected and the check succeeds', async () => {
    getStatus.mockResolvedValue({ success: true, data: { connected: false } });
    const options = makeOptions();
    await pollOAuthStatus(options);
    expect(options.onConnected).not.toHaveBeenCalled();
    expect(options.failureCountRef.current).toBe(0);
  });

  it('surfaces a failed status check only on the third consecutive failure', async () => {
    getStatus.mockResolvedValue({ success: false, error: 'status broke' });
    const options = makeOptions();
    await pollOAuthStatus(options);
    await pollOAuthStatus(options);
    expect(options.onFailure).not.toHaveBeenCalled();
    await pollOAuthStatus(options);
    expect(options.onFailure).toHaveBeenCalledWith('status broke');
    expect(options.failureCountRef.current).toBe(3);
  });

  it('falls back to the default message when a failed result carries no error', async () => {
    getStatus.mockResolvedValue({ success: false });
    const options = makeOptions({ failureCountRef: { current: 2 } });
    await pollOAuthStatus(options);
    expect(options.onFailure).toHaveBeenCalledWith('fallback');
  });

  it('counts a thrown status call as a failure and reports its message at the threshold', async () => {
    getStatus.mockRejectedValue(new Error('ipc down'));
    const options = makeOptions({ failureCountRef: { current: 2 } });
    await pollOAuthStatus(options);
    expect(options.onFailure).toHaveBeenCalledWith('ipc down');
    expect(options.inFlightRef.current).toBe(false);
  });

  it('uses the fallback message when the thrown value is not an Error', async () => {
    getStatus.mockRejectedValue('weird');
    const options = makeOptions({ failureCountRef: { current: 2 } });
    await pollOAuthStatus(options);
    expect(options.onFailure).toHaveBeenCalledWith('fallback');
  });
});
