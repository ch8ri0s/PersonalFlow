// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * GmailLoopbackSlot — a Gmail attempt stops only a loopback server it started
 * and can still hold (PR #966 review: `rejectAttempt` used to stop whichever
 * server was running, including another flow's).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GmailLoopbackSlot } from '../../../../../../src/plugins/gmail/services/oauth/GmailLoopbackSlot';
import {
  LOOPBACK_BUSY_MESSAGE,
  LOOPBACK_SERVER_TIMEOUT_MS,
} from '../../../../../../src/shared/oauthLoopback';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

describe('GmailLoopbackSlot', () => {
  let clock: number;
  let host: {
    startLoopbackServer: ReturnType<typeof vi.fn>;
    stopLoopbackServer: ReturnType<typeof vi.fn>;
  };
  let slot: GmailLoopbackSlot;

  beforeEach(() => {
    clock = 1_000;
    host = {
      startLoopbackServer: vi
        .fn()
        .mockResolvedValue('http://127.0.0.1:5000/callback'),
      stopLoopbackServer: vi.fn(),
    };
    slot = new GmailLoopbackSlot(host, () => clock);
  });

  it('the attempt that started the server holds it and its release stops it', async () => {
    await slot.acquire('state-a', vi.fn());

    expect(slot.holds('state-a')).toBe(true);
    expect(slot.release('state-a')).toBe(true);
    expect(host.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(slot.holds('state-a')).toBe(false);
  });

  it('another state never holds it', async () => {
    await slot.acquire('state-a', vi.fn());

    expect(slot.release('state-b')).toBe(false);
    expect(host.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('ownership ends at the host auto-stop: a late release stops nothing', async () => {
    await slot.acquire('state-a', vi.fn());
    clock += LOOPBACK_SERVER_TIMEOUT_MS;

    expect(slot.release('state-a')).toBe(false);
    expect(host.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('a newer start takes ownership from the older attempt', async () => {
    await slot.acquire('state-a', vi.fn());
    await slot.acquire('state-b', vi.fn());

    expect(slot.release('state-a')).toBe(false);
    expect(slot.holds('state-b')).toBe(true);
  });

  it('a running server on another URI is not ours, even inside the window', async () => {
    const withUri = {
      ...host,
      getCurrentLoopbackRedirectUri: vi
        .fn()
        .mockReturnValue('http://127.0.0.1:5000/callback'),
    };
    slot = new GmailLoopbackSlot(withUri, () => clock);
    await slot.acquire('state-a', vi.fn());
    expect(slot.holds('state-a')).toBe(true);

    // The host stopped ours and another flow started a new server.
    withUri.getCurrentLoopbackRedirectUri.mockReturnValue(
      'http://127.0.0.1:6000/callback'
    );
    expect(slot.release('state-a')).toBe(false);
    withUri.getCurrentLoopbackRedirectUri.mockReturnValue(null);
    expect(slot.release('state-a')).toBe(false);
    expect(host.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('forget drops ownership without stopping', async () => {
    await slot.acquire('state-a', vi.fn());
    slot.forget('state-a');

    expect(slot.release('state-a')).toBe(false);
    expect(host.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('busy with a server an earlier Gmail attempt holds: releases it and retries once', async () => {
    await slot.acquire('state-a', vi.fn());
    host.startLoopbackServer
      .mockRejectedValueOnce(new Error(LOOPBACK_BUSY_MESSAGE))
      .mockResolvedValueOnce('http://127.0.0.1:5001/callback');
    const releaseStale = vi.fn();

    await expect(slot.acquire('state-b', releaseStale)).resolves.toBe(
      'http://127.0.0.1:5001/callback'
    );

    expect(releaseStale).toHaveBeenCalledWith('state-a');
    expect(host.stopLoopbackServer).toHaveBeenCalledTimes(1);
    expect(slot.holds('state-b')).toBe(true);
  });

  it('busy with another flow (Gmail holds nothing): the busy error propagates, nothing stopped', async () => {
    host.startLoopbackServer.mockRejectedValue(
      new Error(LOOPBACK_BUSY_MESSAGE)
    );
    const releaseStale = vi.fn();

    await expect(slot.acquire('state-a', releaseStale)).rejects.toThrow(
      LOOPBACK_BUSY_MESSAGE
    );

    expect(releaseStale).not.toHaveBeenCalled();
    expect(host.stopLoopbackServer).not.toHaveBeenCalled();
  });

  it('a non-busy start error propagates untouched', async () => {
    await slot.acquire('state-a', vi.fn());
    host.startLoopbackServer.mockRejectedValueOnce(new Error('EADDRINUSE'));
    const releaseStale = vi.fn();

    await expect(slot.acquire('state-b', releaseStale)).rejects.toThrow(
      'EADDRINUSE'
    );
    expect(releaseStale).not.toHaveBeenCalled();
  });

  it('release logs instead of throwing when the host stop fails', async () => {
    await slot.acquire('state-a', vi.fn());
    host.stopLoopbackServer.mockImplementation(() => {
      throw new Error('close failed');
    });

    expect(slot.release('state-a')).toBe(true);
  });
});
