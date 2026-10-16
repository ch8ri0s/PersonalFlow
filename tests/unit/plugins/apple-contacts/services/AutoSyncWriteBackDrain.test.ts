// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  drainWriteBackQueueIfEnabled,
  type AutoSyncWriteBackDrainDeps,
} from '../../../../../src/plugins/apple-contacts/services/AutoSyncWriteBackDrain';
import { logger } from '../../../../../src/utils/logger';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

function makeDeps(
  overrides: Partial<AutoSyncWriteBackDrainDeps> = {}
): AutoSyncWriteBackDrainDeps {
  return {
    settingsService: {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
    },
    appleSyncService: {
      processWriteBackQueue: vi.fn().mockResolvedValue({
        success: true,
        data: { processed: 0, succeeded: 0, failed: 0 },
      }),
    },
    ...overrides,
  };
}

const CONSENT_REFUSAL_ERROR =
  'Privacy consent for mac_contacts is missing or has been withdrawn';

describe('drainWriteBackQueueIfEnabled', () => {
  beforeEach(() => {
    vi.mocked(logger.warn).mockClear();
  });

  it('drains the write-back queue when write-back is enabled', async () => {
    const deps = makeDeps();

    await drainWriteBackQueueIfEnabled(deps);

    expect(deps.settingsService.getSetting).toHaveBeenCalledWith(
      'macContacts.writeBackEnabled'
    );
    expect(deps.appleSyncService.processWriteBackQueue).toHaveBeenCalledOnce();
  });

  it('does not drain the queue when write-back is disabled', async () => {
    const deps = makeDeps({
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: false }),
      },
    });

    await drainWriteBackQueueIfEnabled(deps);

    expect(deps.appleSyncService.processWriteBackQueue).not.toHaveBeenCalled();
  });

  it('does not drain the queue when the setting lookup fails', async () => {
    const deps = makeDeps({
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: false }),
      },
    });

    await drainWriteBackQueueIfEnabled(deps);

    expect(deps.appleSyncService.processWriteBackQueue).not.toHaveBeenCalled();
  });

  it('swallows and logs when the setting lookup throws', async () => {
    const deps = makeDeps({
      settingsService: {
        getSetting: vi.fn().mockRejectedValue(new Error('db down')),
      },
    });

    await expect(drainWriteBackQueueIfEnabled(deps)).resolves.toBeUndefined();
    expect(deps.appleSyncService.processWriteBackQueue).not.toHaveBeenCalled();
  });

  it('swallows and logs when processWriteBackQueue rejects', async () => {
    const deps = makeDeps({
      appleSyncService: {
        processWriteBackQueue: vi.fn().mockRejectedValue(new Error('boom')),
      },
    });

    await expect(drainWriteBackQueueIfEnabled(deps)).resolves.toBeUndefined();
  });

  it('logs a warning (without throwing) when processWriteBackQueue returns success:false', async () => {
    const deps = makeDeps({
      appleSyncService: {
        processWriteBackQueue: vi
          .fn()
          .mockResolvedValue({ success: false, error: 'not configured' }),
      },
    });

    await expect(drainWriteBackQueueIfEnabled(deps)).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      'Auto-sync: write-back queue drain failed',
      { error: 'not configured', code: undefined }
    );
  });

  it('DW-166: carries the refusal code into the warning when the drain is refused for consent', async () => {
    const deps = makeDeps({
      appleSyncService: {
        processWriteBackQueue: vi.fn().mockResolvedValue({
          success: false,
          error: CONSENT_REFUSAL_ERROR,
          code: 'CONSENT_REQUIRED',
        }),
      },
    });

    await expect(drainWriteBackQueueIfEnabled(deps)).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      'Auto-sync: write-back queue drain failed',
      { error: CONSENT_REFUSAL_ERROR, code: 'CONSENT_REQUIRED' }
    );
  });
});
