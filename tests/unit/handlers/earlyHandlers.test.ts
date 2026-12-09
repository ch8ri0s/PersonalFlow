// SPDX-License-Identifier: EUPL-1.2
/**
 * The pre-init `kg:user:getOnboarding` handler (Story 93.1, AD-32): it calls
 * the same leaf reader as `UserService.getOnboardingStatus`, and a read error
 * answers `not_started`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { handlers, getDatabase } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  getDatabase: vi.fn(),
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel: string, fn: (...args: unknown[]) => unknown) => {
      handlers.set(channel, fn);
    }),
  },
}));

vi.mock('../../../src/main/initialization/InitializationManager', () => ({
  default: { getInstance: () => ({ getDatabase }) },
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { registerEarlyOnboardingHandler } from '../../../src/electron/handlers/earlyHandlers';

const invoke = () =>
  handlers.get('kg:user:getOnboarding')!() as Promise<{
    success: boolean;
    data: unknown;
  }>;

describe('registerEarlyOnboardingHandler', () => {
  beforeEach(() => {
    handlers.clear();
    getDatabase.mockReset();
  });

  it('registers nothing when the early database is not open', () => {
    getDatabase.mockReturnValue(null);
    registerEarlyOnboardingHandler();
    expect(handlers.has('kg:user:getOnboarding')).toBe(false);
  });

  it('answers the reader output for the stored row', async () => {
    const all = vi.fn().mockResolvedValue([{ completed: 0, step: 2 }]);
    getDatabase.mockReturnValue({ all });
    registerEarlyOnboardingHandler();

    await expect(invoke()).resolves.toEqual({
      success: true,
      data: { state: 'in_progress', step: 2, completed: false },
    });
    expect(all).toHaveBeenCalledWith(expect.any(String), []);
  });

  it('answers completed for a completed install', async () => {
    getDatabase.mockReturnValue({
      all: vi.fn().mockResolvedValue([{ completed: 1, step: 2 }]),
    });
    registerEarlyOnboardingHandler();

    await expect(invoke()).resolves.toEqual({
      success: true,
      data: { state: 'completed', step: 3, completed: true },
    });
  });

  it('answers not_started on a read error', async () => {
    getDatabase.mockReturnValue({
      all: vi.fn().mockRejectedValue(new Error('database is locked')),
    });
    registerEarlyOnboardingHandler();

    await expect(invoke()).resolves.toEqual({
      success: true,
      data: { state: 'not_started', step: 1, completed: false },
    });
  });
});
