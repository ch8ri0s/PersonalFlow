// SPDX-License-Identifier: EUPL-1.2
/**
 * outlookClient — Story 54.2. The REAL client (not a camelCase mock): the
 * `outlook:sync` / `outlook:getSyncStatus` handlers answer in snake_case,
 * and the bridge must hand the renderer camelCase — the card's "last sync"
 * (`last_completed_at` → `lastCompletedAt`), the in-flight join
 * (`in_progress` → `inProgress`) and the set-aside notice
 * (`quarantined_new` → `quarantinedNew`) depend on it.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { outlookClient } from '../../../src/renderer/src/ipc/clients';

const invoke = vi.fn();

beforeEach(() => {
  invoke.mockReset();
  Object.defineProperty(globalThis, 'window', {
    value: { kg: { invoke, on: vi.fn(), off: vi.fn() } },
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  Object.defineProperty(globalThis, 'window', {
    value: {},
    writable: true,
    configurable: true,
  });
});

describe('outlookClient', () => {
  it('getSyncStatus: calls outlook:getSyncStatus with an empty payload and returns camelCase', async () => {
    invoke.mockResolvedValue({
      success: true,
      data: {
        last_completed_at: '2026-10-09T08:00:00.000Z',
        in_progress: true,
      },
    });

    const result = await outlookClient.getSyncStatus();

    expect(invoke).toHaveBeenCalledWith('outlook:getSyncStatus', {});
    expect(result).toEqual({
      success: true,
      data: {
        lastCompletedAt: '2026-10-09T08:00:00.000Z',
        inProgress: true,
      },
    });
  });

  it('sync: calls outlook:sync with an empty payload and returns camelCase', async () => {
    invoke.mockResolvedValue({
      success: true,
      data: {
        status: 'completed',
        applied: 4,
        conflicts: 0,
        skipped: 1,
        failed: 1,
        aborted: false,
        quarantined_new: 1,
      },
    });

    const result = await outlookClient.sync();

    expect(invoke).toHaveBeenCalledWith('outlook:sync', {});
    expect(result.data).toEqual({
      status: 'completed',
      applied: 4,
      conflicts: 0,
      skipped: 1,
      failed: 1,
      aborted: false,
      quarantinedNew: 1,
    });
  });

  it('sync: a skip keeps its snake_case reason VALUE (only keys are converted)', async () => {
    invoke.mockResolvedValue({
      success: true,
      data: { status: 'skipped', reason: 'not_connected' },
    });

    expect((await outlookClient.sync()).data).toEqual({
      status: 'skipped',
      reason: 'not_connected',
    });
  });

  it('getAppRegistration: returns the entered registration in camelCase', async () => {
    invoke.mockResolvedValue({
      success: true,
      data: {
        client_id_source: 'user',
        client_id: '11111111-2222-3333-4444-555555555555',
      },
    });

    const result = await outlookClient.getAppRegistration();

    expect(invoke).toHaveBeenCalledWith('outlook:getAppRegistration', {});
    expect(result.data).toEqual({
      clientIdSource: 'user',
      clientId: '11111111-2222-3333-4444-555555555555',
    });
  });

  it('setAppRegistration: sends a snake_case payload and returns camelCase', async () => {
    invoke.mockResolvedValue({
      success: true,
      data: { client_id_source: 'user' },
    });

    const result = await outlookClient.setAppRegistration({
      clientId: '11111111-2222-3333-4444-555555555555',
      tenant: 'organizations',
    });

    expect(invoke).toHaveBeenCalledWith('outlook:setAppRegistration', {
      client_id: '11111111-2222-3333-4444-555555555555',
      tenant: 'organizations',
    });
    expect(result).toEqual({
      success: true,
      data: { clientIdSource: 'user' },
    });
  });
});
