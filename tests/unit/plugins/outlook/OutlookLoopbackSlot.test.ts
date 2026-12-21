// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * OutlookLoopbackSlot — when Outlook may treat the host's single loopback
 * server as its own (and so stop or replace it).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { OutlookLoopbackSlot } from '../../../../src/plugins/outlook/services/oauth/OutlookLoopbackSlot';
import {
  LOOPBACK_BUSY_MESSAGE,
  LOOPBACK_SERVER_TIMEOUT_MS,
} from '../../../../src/shared/oauthLoopback';

const REDIRECT_URI = 'http://127.0.0.1:50123/callback';

function makeSlot(live = true) {
  const oauth = {
    startLoopbackServer: vi.fn().mockResolvedValue(REDIRECT_URI),
    stopLoopbackServer: vi.fn(),
  };
  const state = { live };
  const slot = new OutlookLoopbackSlot(oauth as never, () => state.live);
  return { slot, oauth, state };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('OutlookLoopbackSlot', () => {
  it('holds the server it started while an attempt is live and the auto-stop has not fired', async () => {
    vi.useFakeTimers();
    const { slot, state } = makeSlot();
    expect(slot.holds()).toBe(false);

    await slot.acquire(vi.fn());

    expect(slot.holds()).toBe(true);
    state.live = false;
    expect(slot.holds()).toBe(false);
    state.live = true;
    vi.advanceTimersByTime(LOOPBACK_SERVER_TIMEOUT_MS - 1);
    expect(slot.holds()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(slot.holds()).toBe(false);
  });

  it('after a successful callback the host stopped the server: no longer ours, nothing stopped', async () => {
    const { slot, oauth } = makeSlot();
    await slot.acquire(vi.fn());

    slot.markStoppedByHost();

    // Even with a live attempt, the slot may now be another flow's.
    expect(slot.holds()).toBe(false);
    expect(oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('stop() stops the host server and gives up ownership', async () => {
    const { slot, oauth } = makeSlot();
    await slot.acquire(vi.fn());

    slot.stop();

    expect(oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(slot.holds()).toBe(false);
  });

  it('replaces its own busy server once, but never one it does not hold', async () => {
    const own = makeSlot();
    await own.slot.acquire(vi.fn());
    own.oauth.startLoopbackServer
      .mockRejectedValueOnce(new Error(LOOPBACK_BUSY_MESSAGE))
      .mockResolvedValueOnce(REDIRECT_URI);
    const releaseStale = vi.fn();

    expect(await own.slot.acquire(releaseStale)).toBe(REDIRECT_URI);
    expect(releaseStale).toHaveBeenCalledTimes(1);
    expect(own.oauth.stopLoopbackServer).toHaveBeenCalledTimes(1);

    const other = makeSlot();
    other.oauth.startLoopbackServer.mockRejectedValueOnce(
      new Error(LOOPBACK_BUSY_MESSAGE)
    );
    const untouched = vi.fn();

    await expect(other.slot.acquire(untouched)).rejects.toThrow(
      LOOPBACK_BUSY_MESSAGE
    );
    expect(untouched).not.toHaveBeenCalled();
    expect(other.oauth.stopLoopbackServer).not.toHaveBeenCalled();
  });
});
