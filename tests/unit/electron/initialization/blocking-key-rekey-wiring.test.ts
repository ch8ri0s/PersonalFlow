// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-299 — startup wiring of the blocking-key re-key: builds the
 * stored-state key service from the factory when the service bag is
 * complete, otherwise reports the skip. Never throws into bootstrap.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const schedule = vi.fn();
const report = vi.fn(async () => undefined);
vi.mock('../../../../src/electron/initialization/blocking-key-rekey', () => ({
  scheduleBlockingKeyRekey: (...args: unknown[]) => schedule(...args),
  reportBlockingKeyRekeyUnavailable: (...args: unknown[]) => report(...args),
}));

const factory = vi.fn(() => ({ kind: 'stored-state-service' }));
vi.mock(
  '../../../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService',
  () => ({
    createStoredStateBlockingKeyService: (...args: unknown[]) =>
      factory(...args),
  })
);

import { logger } from '../../../../src/utils/logger';
import { startBlockingKeyRekey } from '../../../../src/electron/initialization/blocking-key-rekey-wiring';

describe('startBlockingKeyRekey (DW-299)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('schedules the job on the factory-built stored-state service', () => {
    const db = { name: 'db' };
    const settings = { getSetting: vi.fn(), setSetting: vi.fn() };

    startBlockingKeyRekey({ db, kgSettingsService: settings });

    expect(factory).toHaveBeenCalledWith(db);
    expect(schedule).toHaveBeenCalledWith({
      blockingKeyService: { kind: 'stored-state-service' },
      settingsService: settings,
    });
    expect(report).not.toHaveBeenCalled();
  });

  it('reports a missing database as a skipped run, with the settings service', () => {
    const settings = { getSetting: vi.fn(), setSetting: vi.fn() };

    startBlockingKeyRekey({ kgSettingsService: settings });

    expect(schedule).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(['db'], settings);
  });

  it('reports with no settings service when both are missing', () => {
    startBlockingKeyRekey({});

    expect(report).toHaveBeenCalledWith(['db', 'kgSettingsService'], null);
  });

  it('never throws when building the service fails', () => {
    factory.mockImplementationOnce(() => {
      throw new Error('no db');
    });

    expect(() =>
      startBlockingKeyRekey({ db: {}, kgSettingsService: {} })
    ).not.toThrow();
    expect(schedule).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      'Blocking-key re-key could not be scheduled',
      { error: 'no db' }
    );
  });

  it('swallows a rejected skip report', async () => {
    report.mockRejectedValueOnce(new Error('log down'));

    expect(() => startBlockingKeyRekey({})).not.toThrow();
    await vi.waitFor(() =>
      expect(logger.warn).toHaveBeenCalledWith(
        'Blocking-key re-key skip could not be reported',
        { error: 'log down' }
      )
    );
  });
});
