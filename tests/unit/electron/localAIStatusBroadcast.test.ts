// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.2 AC: a local AI status change reaches the main window as
 * `ai:localAIStatusChanged` with the new status.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const hoisted = vi.hoisted(() => ({
  getMainWindow: vi.fn(),
}));

vi.mock('../../../src/electron/windowManager', () => ({
  getMainWindow: hoisted.getMainWindow,
}));
vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { broadcastLocalAIStatusChanged } from '../../../src/electron/main/localAIStatusBroadcast';
import {
  LOCAL_AI_STATUS_CHANGED_EVENT,
  isIpcEventChannelAllowed,
} from '../../../src/shared/ipcChannelAllowlist';
import { AIProviderManager } from '../../../src/services/ai/AIProviderManager';
import { LocalAIStatusService } from '../../../src/services/ai/LocalAIStatusService';
import {
  SUPPORTED_MAC,
  makeLocalAIStatus,
} from '../../helpers/fakeLocalAIStatus';

function fakeWindow(destroyed = false) {
  return {
    isDestroyed: () => destroyed,
    webContents: { send: vi.fn() },
  };
}

describe('broadcastLocalAIStatusChanged', () => {
  beforeEach(() => hoisted.getMainWindow.mockReset());

  it('sends the status on the allowlisted event channel', () => {
    const window = fakeWindow();
    hoisted.getMainWindow.mockReturnValue(window);
    const status = makeLocalAIStatus('model_missing');

    broadcastLocalAIStatusChanged(status);

    expect(LOCAL_AI_STATUS_CHANGED_EVENT).toBe('ai:localAIStatusChanged');
    expect(isIpcEventChannelAllowed(LOCAL_AI_STATUS_CHANGED_EVENT)).toBe(true);
    expect(window.webContents.send).toHaveBeenCalledWith(
      'ai:localAIStatusChanged',
      status
    );
  });

  it('is a no-op without a live window and never throws', () => {
    hoisted.getMainWindow.mockReturnValue(null);
    expect(() =>
      broadcastLocalAIStatusChanged(makeLocalAIStatus('ready'))
    ).not.toThrow();

    const destroyed = fakeWindow(true);
    hoisted.getMainWindow.mockReturnValue(destroyed);
    broadcastLocalAIStatusChanged(makeLocalAIStatus('ready'));
    expect(destroyed.webContents.send).not.toHaveBeenCalled();

    const throwing = fakeWindow();
    throwing.webContents.send.mockImplementation(() => {
      throw new Error('gone');
    });
    hoisted.getMainWindow.mockReturnValue(throwing);
    expect(() =>
      broadcastLocalAIStatusChanged(makeLocalAIStatus('ready'))
    ).not.toThrow();
  });

  it('end to end: a cache refresh that changes the state reaches the window', async () => {
    const window = fakeWindow();
    hoisted.getMainWindow.mockReturnValue(window);
    let version: string | null = '9.9.9';
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('/api/version')) {
        if (version === null) throw new TypeError('fetch failed');
        return new Response(JSON.stringify({ version }));
      }
      return new Response(
        JSON.stringify({ models: [{ name: 'qwen3.5:4b-q4_K_M', size: 3e9 }] })
      );
    });
    const status = new LocalAIStatusService({
      fetch: fetch as unknown as typeof globalThis.fetch,
      os: SUPPORTED_MAC,
      exists: () => true,
      env: {},
      ttlMs: 30_000,
      refreshIntervalMs: 60_000,
    });
    const manager = new AIProviderManager({} as any, {}, undefined, status);
    manager.onLocalAIStatusChange(broadcastLocalAIStatusChanged);

    await manager.getLocalAIStatus();
    version = null;
    await manager.getLocalAIStatus({ recheck: true });

    const sent = window.webContents.send.mock.calls.map((c) => [
      c[0],
      c[1].state,
    ]);
    expect(sent).toEqual([
      ['ai:localAIStatusChanged', 'ready'],
      ['ai:localAIStatusChanged', 'not_running'],
    ]);
  });
});
