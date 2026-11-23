// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock(
  '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthGrantSafety',
  () => ({ releaseFailedAttempt: vi.fn() })
);

import {
  GmailOAuthAbandonTimers,
  endTimedOutAttempt,
  type GmailAttemptTimeoutDeps,
} from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthAbandonTimer';
import { releaseFailedAttempt } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthGrantSafety';
import { LOOPBACK_SERVER_TIMEOUT_MS } from '../../../../../../src/shared/oauthLoopback';
import {
  GMAIL_OAUTH_TIMEOUT_CODE,
  GMAIL_OAUTH_TIMEOUT_ERROR,
} from '../../../../../../src/shared/ipcChannelAllowlist';
import { logger } from '../../../../../../src/utils/logger';

const attempt = {
  integrationId: 'integration-123456789',
  state: 'state-1',
  wasConnected: false,
};

function makeDeps(): GmailAttemptTimeoutDeps {
  return {
    safety: {} as GmailAttemptTimeoutDeps['safety'],
    events: {
      emitFailed: vi.fn(),
    } as unknown as GmailAttemptTimeoutDeps['events'],
  };
}

describe('gmailOAuthAbandonTimer (DW-277)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  describe('endTimedOutAttempt', () => {
    it('emits the timeout failure when the attempt was still live', async () => {
      vi.mocked(releaseFailedAttempt).mockResolvedValue(true);
      const deps = makeDeps();

      await endTimedOutAttempt(deps, attempt);

      expect(deps.events.emitFailed).toHaveBeenCalledWith({
        integration_id: attempt.integrationId,
        oauth_state: attempt.state,
        error: GMAIL_OAUTH_TIMEOUT_ERROR,
        code: GMAIL_OAUTH_TIMEOUT_CODE,
      });
      expect(logger.info).toHaveBeenCalledWith(
        'Gmail OAuth attempt abandoned (no callback)',
        { integration_id: 'integrat...' }
      );
    });

    it('emits nothing when the attempt was no longer live', async () => {
      vi.mocked(releaseFailedAttempt).mockResolvedValue(false);
      const deps = makeDeps();

      await endTimedOutAttempt(deps, attempt);

      expect(deps.events.emitFailed).not.toHaveBeenCalled();
    });
  });

  describe('GmailOAuthAbandonTimers', () => {
    it('remembers the armed attempt until it is cleared', () => {
      const timers = new GmailOAuthAbandonTimers(makeDeps);
      timers.arm(attempt);
      expect(timers.attemptFor('state-1')).toBe(attempt);
      timers.clear('state-1');
      expect(timers.attemptFor('state-1')).toBeUndefined();
    });

    it('clearAll cancels every pending timer', async () => {
      vi.mocked(releaseFailedAttempt).mockResolvedValue(true);
      const deps = makeDeps();
      const timers = new GmailOAuthAbandonTimers(() => deps);
      timers.arm(attempt);
      timers.arm({ ...attempt, state: 'state-2' });

      timers.clearAll();
      await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);

      expect(releaseFailedAttempt).not.toHaveBeenCalled();
      expect(timers.attemptFor('state-2')).toBeUndefined();
    });

    it('logs a failed timeout cleanup with the integration id, never throws', async () => {
      vi.mocked(releaseFailedAttempt).mockRejectedValue(new Error('boom'));
      const timers = new GmailOAuthAbandonTimers(makeDeps);
      timers.arm(attempt);

      await vi.advanceTimersByTimeAsync(LOOPBACK_SERVER_TIMEOUT_MS);
      await vi.waitFor(() => expect(logger.error).toHaveBeenCalled());

      expect(logger.error).toHaveBeenCalledWith(
        'Gmail OAuth timeout cleanup failed',
        { integration_id: 'integrat...', error: 'boom' }
      );
      expect(timers.attemptFor('state-1')).toBeUndefined();
    });
  });
});
