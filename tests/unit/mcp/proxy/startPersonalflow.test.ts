// SPDX-License-Identifier: EUPL-1.2
/** `start-personalflow` (Story 70.5; background launch, Story 70.6 D5). */
import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import {
  ALREADY_RUNNING_MESSAGE,
  NO_APP_BINARY_MESSAGE,
  SPAWN_FAILED_MESSAGE,
  STARTING_MESSAGE,
  BACKGROUND_ARG,
  appLaunchEnv,
  startPersonalflow,
} from '../../../../src/mcp/proxy/startPersonalflow';
import { readAgentErrorCode } from '../../../../src/shared/agentSurface/agentSurfaceTypes';

const ELECTRON = { ...process.versions, electron: '42.0.0' };

function fakeChild(event: 'spawn' | 'error') {
  const child = new EventEmitter() as EventEmitter & { unref: () => void };
  child.unref = vi.fn();
  setImmediate(() =>
    event === 'spawn'
      ? child.emit('spawn')
      : child.emit('error', new Error('ENOENT at /secret/stack'))
  );
  return child as unknown as ChildProcess;
}

describe('startPersonalflow', () => {
  it('reports already running and spawns nothing when a ledger answers', async () => {
    const spawn = vi.fn();
    const result = await startPersonalflow({
      isRunning: async () => true,
      spawn,
      versions: ELECTRON,
    });
    expect(result).toEqual({
      content: [{ type: 'text', text: ALREADY_RUNNING_MESSAGE }],
    });
    expect(spawn).not.toHaveBeenCalled();
  });

  it('spawns the app binary detached with --background, without ELECTRON_RUN_AS_NODE', async () => {
    const spawn = vi.fn(() => fakeChild('spawn'));
    const result = await startPersonalflow({
      isRunning: async () => false,
      spawn,
      execPath: '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
      versions: ELECTRON,
      env: { ELECTRON_RUN_AS_NODE: '1', HOME: '/home/u' },
    });
    expect(result).toEqual({
      content: [{ type: 'text', text: STARTING_MESSAGE }],
    });
    expect(spawn).toHaveBeenCalledWith(
      '/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW',
      ['--background'],
      { detached: true, stdio: 'ignore', env: { HOME: '/home/u' } }
    );
  });

  it('with access off spawns nothing: MCP_DISABLED', async () => {
    const spawn = vi.fn();
    const result = await startPersonalflow({
      isRunning: async () => false,
      isDisabled: () => true,
      spawn,
      versions: ELECTRON,
    });
    expect(readAgentErrorCode(result)).toBe('MCP_DISABLED');
    expect(spawn).not.toHaveBeenCalled();
  });

  it('under plain Node spawns nothing: NOT_AVAILABLE_TO_HOSTS', async () => {
    const spawn = vi.fn();
    const result = await startPersonalflow({
      isRunning: async () => false,
      spawn,
      versions: { ...process.versions, electron: undefined } as never,
    });
    expect(readAgentErrorCode(result)).toBe('NOT_AVAILABLE_TO_HOSTS');
    expect(JSON.stringify(result)).toContain(NO_APP_BINARY_MESSAGE);
    expect(spawn).not.toHaveBeenCalled();
  });

  it('a spawn error is a typed error with no stack or path', async () => {
    const result = await startPersonalflow({
      isRunning: async () => false,
      spawn: vi.fn(() => fakeChild('error')),
      versions: ELECTRON,
    });
    expect(readAgentErrorCode(result)).toBe('LEDGER_NOT_RUNNING');
    expect(JSON.stringify(result)).toContain(SPAWN_FAILED_MESSAGE);
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('a synchronous spawn throw is handled the same way', async () => {
    const result = await startPersonalflow({
      isRunning: async () => false,
      spawn: vi.fn(() => {
        throw new Error('boom');
      }),
      versions: ELECTRON,
    });
    expect(readAgentErrorCode(result)).toBe('LEDGER_NOT_RUNNING');
  });

  it('appLaunchEnv strips only ELECTRON_RUN_AS_NODE', () => {
    expect(appLaunchEnv({ ELECTRON_RUN_AS_NODE: '1', A: 'b' })).toEqual({
      A: 'b',
    });
  });
});

describe('BACKGROUND_ARG (Story 70.6)', () => {
  it('is the flag Electron main reads for a hidden start', async () => {
    const { isBackgroundLaunch } =
      await import('../../../../src/shared/appLaunch');
    expect(BACKGROUND_ARG).toBe('--background');
    expect(isBackgroundLaunch(['/app', BACKGROUND_ARG])).toBe(true);
    expect(isBackgroundLaunch(['/app'])).toBe(false);
  });
});
