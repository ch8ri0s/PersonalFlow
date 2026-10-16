// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * GmailLoopbackAttempts — Disconnect (`cancelFor`) and plugin unload
 * (`cancelAll`) clear abandon timers and release the loopback slot an attempt
 * holds, so no TIMEOUT fires afterwards and another flow is not locked out.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GmailLoopbackAttempts } from '../../../../../../src/plugins/gmail/services/oauth/GmailLoopbackAttempts';
import { GmailOAuthEvents } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthEvents';
import { LOOPBACK_SERVER_TIMEOUT_MS } from '../../../../../../src/shared/oauthLoopback';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

describe('GmailLoopbackAttempts — cancelFor / cancelAll', () => {
  let redirectHandler: {
    startLoopbackServer: ReturnType<typeof vi.fn>;
    stopLoopbackServer: ReturnType<typeof vi.fn>;
    registerCallback: ReturnType<typeof vi.fn>;
    unregisterCallback: ReturnType<typeof vi.fn>;
  };
  let failed: ReturnType<typeof vi.fn>;
  let attempts: GmailLoopbackAttempts;
  let port = 5000;

  beforeEach(() => {
    vi.useFakeTimers();
    redirectHandler = {
      startLoopbackServer: vi.fn(
        async () => `http://127.0.0.1:${port++}/callback`
      ),
      stopLoopbackServer: vi.fn(),
      registerCallback: vi.fn(),
      unregisterCallback: vi.fn(),
    };
    const events = new GmailOAuthEvents();
    failed = vi.fn();
    events.onFailed(failed);
    attempts = new GmailLoopbackAttempts({
      redirectHandler,
      events,
      grantSafety: () =>
        ({
          entityService: {
            updateEntity: vi.fn(async () => ({ success: true })),
          },
          oauthStateStore: { delete: vi.fn(async () => undefined) },
          unregisterCallback: vi.fn(),
          liveStateByIntegration: new Map(),
          cancelledIntegrations: new Set(),
        }) as never,
      handleCallback: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const open = (integrationId: string, state: string) =>
    attempts.open({ integrationId, state, wasConnected: false });

  it('cancelFor clears the integration timer and releases the slot its attempt holds', async () => {
    await open('gmail-1', 'state-a');

    attempts.cancelFor('gmail-1');
    await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);

    expect(redirectHandler.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
  });

  it('cancelFor leaves a slot held by another integration attempt alone', async () => {
    await open('gmail-1', 'state-a');
    // A newer attempt (another integration id) started the running server.
    await open('gmail-2', 'state-b');

    attempts.cancelFor('gmail-1');

    expect(redirectHandler.stopLoopbackServer).not.toHaveBeenCalled();
    // gmail-2's timer still runs.
    await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);
    expect(failed).toHaveBeenCalledWith(
      expect.objectContaining({ oauth_state: 'state-b', code: 'TIMEOUT' })
    );
    expect(failed).toHaveBeenCalledTimes(1);
  });

  it('cancelAll clears every timer and releases the held slot: nothing fires after unload', async () => {
    await open('gmail-1', 'state-a');
    await open('gmail-1', 'state-b');

    attempts.cancelAll();
    await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);

    expect(failed).not.toHaveBeenCalled();
    // Only state-b holds the running server.
    expect(redirectHandler.stopLoopbackServer).toHaveBeenCalledTimes(1);
  });
});
