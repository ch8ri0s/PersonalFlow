// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.1 — the sealed consent backfill.
 *
 * This module writes `granted: true` Consent entities on the user's BEHALF,
 * which is the exact anti-pattern `extensionCaptureConsent.test.ts` guards
 * against. It is legitimate only because (a) `source: 'grandfathered'` keeps
 * the audit trail honest, (b) it never overwrites a real user grant, and (c) a
 * user who never connected anything gets NOTHING. Each of those is pinned
 * below; treat a failure here as a privacy defect, not a flaky test.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Story 89.1: these suites pin the backfill with the AD-31 list inactive;
// the 'Gmail hidden' test switches it on.
vi.mock('../../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);

import {
  setHiddenSources,
  resetHiddenSources,
} from '../../../helpers/hiddenSourcesMock';
import { logger } from '../../../../src/utils/logger';
import {
  buildConsentBackfillDeps,
  startConsentBackfill,
} from '../../../../src/electron/initialization/consent-backfill-wiring';
import {
  scheduleConsentBackfill,
  reportConsentBackfillUnavailable,
  runConsentBackfill,
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_BACKFILL_FAILURE_COUNT_KEY,
  CONSENT_BACKFILL_FAILURE_MARKER,
  CONSENT_BACKFILL_FAILURE_THRESHOLD,
} from '../../../../src/electron/initialization/consent-backfill';
import { AuditLogService } from '../../../../src/services/kg/privacy/AuditLogService';
import { ConsentService } from '../../../../src/services/kg/privacy/ConsentService';
import { createFakeEntityStore } from '../../../helpers/fakeEntityStore';

const MAC_LAST_IMPORT_KEY = 'macContacts.lastImportAt';
const MAC_WRITE_BACK_KEY = 'macContacts.writeBackEnabled';

function createFakeSettings(initial: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(initial));
  return {
    store,
    getSetting: vi.fn(async (key: string) => ({
      success: true,
      data: store.has(key) ? store.get(key) : null,
    })),
    setSetting: vi.fn(async (options: { key: string; value: unknown }) => {
      store.set(options.key, options.value);
      return { success: true, data: { key: options.key } };
    }),
  };
}

/**
 * Minimal db for the REAL ConsentService: grant/revoke run inside
 * `TransactionManager.withTransaction`, which drives these primitives.
 */
function createConsentDb() {
  return {
    isConnected: () => true,
    beginTransaction: () => undefined,
    commit: () => undefined,
    rollback: () => undefined,
  };
}

/** Entity store holding zero or more connected Integration entities. */
function createFakeIntegrations(providers: string[] = []) {
  return createFakeEntityStore(
    providers.map((provider, index) => ({
      id: `integration-${index}`,
      type: 'Integration',
      properties: { provider, status: 'connected' },
    }))
  );
}

function createConsentSpy(overrides: Partial<{ grantConsent: any }> = {}) {
  return {
    grantConsent: vi.fn(async () => ({ success: true, data: {} })),
    ...overrides,
  };
}

beforeEach(() => {
  setHiddenSources([]);
});

describe('runConsentBackfill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Story 89.1 / AD-31 — a hidden source is never marked connected.
  it('does not grandfather a hidden gmail, still grandfathers Mac Contacts and seals', async () => {
    resetHiddenSources();
    const settings = createFakeSettings({
      [MAC_LAST_IMPORT_KEY]: '2026-01-01T00:00:00.000Z',
    });
    const store = createFakeIntegrations(['gmail']);
    const consentService = createConsentSpy();

    await runConsentBackfill({
      entityService: store.entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).not.toHaveBeenCalledWith(
      'gmail',
      undefined,
      'grandfathered'
    );
    expect(store.entityService.queryEntities).not.toHaveBeenCalledWith({
      type: 'Integration',
      properties: { provider: 'gmail', status: 'connected' },
    });
    expect(consentService.grantConsent).toHaveBeenCalledTimes(1);
    expect(consentService.grantConsent).toHaveBeenCalledWith(
      'mac_contacts',
      undefined,
      'grandfathered'
    );
    expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
  });

  // AC8 — the seal short-circuits: ONE settings read, nothing else.
  it('does no work at all beyond the seal read once sealed', async () => {
    const settings = createFakeSettings({
      [CONSENT_BACKFILL_SEAL_KEY]: true,
    });
    const store = createFakeIntegrations(['gmail']);
    const consentService = createConsentSpy();

    await runConsentBackfill({
      entityService: store.entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(settings.getSetting).toHaveBeenCalledTimes(1);
    expect(settings.getSetting).toHaveBeenCalledWith(CONSENT_BACKFILL_SEAL_KEY);
    expect(settings.setSetting).not.toHaveBeenCalled();
    expect(store.entityService.queryEntities).not.toHaveBeenCalled();
    expect(consentService.grantConsent).not.toHaveBeenCalled();
  });

  // AC5 — Gmail is grandfathered when the Integration entity says connected.
  it('grandfathers gmail when a connected Integration entity exists', async () => {
    const settings = createFakeSettings();
    const store = createFakeIntegrations(['gmail']);
    const consentService = createConsentSpy();

    await runConsentBackfill({
      entityService: store.entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).toHaveBeenCalledWith(
      'gmail',
      undefined,
      'grandfathered'
    );
    expect(store.entityService.queryEntities).toHaveBeenCalledWith({
      type: 'Integration',
      properties: { provider: 'gmail', status: 'connected' },
    });
    expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
  });

  it('does not grandfather gmail when no connected Integration entity exists', async () => {
    const settings = createFakeSettings();
    const store = createFakeIntegrations([]);
    const consentService = createConsentSpy();

    await runConsentBackfill({
      entityService: store.entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).not.toHaveBeenCalled();
  });

  it('does not seal when the Gmail activation query fails', async () => {
    const settings = createFakeSettings();
    const consentService = createConsentSpy();

    await runConsentBackfill({
      entityService: {
        queryEntities: vi.fn(async () => ({
          success: false,
          error: 'database unavailable',
        })),
      } as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).not.toHaveBeenCalled();
    expect(settings.store.has(CONSENT_BACKFILL_SEAL_KEY)).toBe(false);
    expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(1);
  });

  // AC6 — Mac Contacts is grandfathered only on import evidence (DW-164, epic
  // FR32b). The write-back toggle has no disclosure, audit entry or Consent
  // entity of its own, so it must never mint a read consent.
  describe('AC6 — mac_contacts grandfathered only on import evidence (DW-164)', () => {
    it.each([
      ['on', { [MAC_WRITE_BACK_KEY]: true }],
      ['off', { [MAC_WRITE_BACK_KEY]: false }],
      ['absent', {}],
    ])(
      'grandfathers mac_contacts on a recorded import with the toggle %s',
      async (_label, toggle) => {
        const settings = createFakeSettings({
          ...toggle,
          [MAC_LAST_IMPORT_KEY]: '2026-08-01T00:00:00.000Z',
        });
        const consentService = createConsentSpy();

        await runConsentBackfill({
          entityService: createFakeIntegrations([]).entityService as any,
          settingsService: settings as any,
          consentService: consentService as any,
        });

        expect(consentService.grantConsent).toHaveBeenCalledTimes(1);
        expect(consentService.grantConsent).toHaveBeenCalledWith(
          'mac_contacts',
          undefined,
          'grandfathered'
        );
        expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
      }
    );

    it.each([
      ['absent', {}],
      ['null', { [MAC_LAST_IMPORT_KEY]: null }],
      ['empty', { [MAC_LAST_IMPORT_KEY]: '' }],
    ])(
      'writes nothing for a toggle-only user (lastImportAt %s), seals, and never reads the toggle',
      async (_label, lastImport) => {
        const settings = createFakeSettings({
          [MAC_WRITE_BACK_KEY]: true,
          ...lastImport,
        });
        const consentService = createConsentSpy();

        await runConsentBackfill({
          entityService: createFakeIntegrations([]).entityService as any,
          settingsService: settings as any,
          consentService: consentService as any,
        });

        expect(consentService.grantConsent).not.toHaveBeenCalled();
        expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
        expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(0);
        expect(settings.getSetting).toHaveBeenCalledWith(MAC_LAST_IMPORT_KEY);
        expect(settings.getSetting).not.toHaveBeenCalledWith(
          MAC_WRITE_BACK_KEY
        );
      }
    );
  });

  // Epic 62 retro item 22 — only a parseable timestamp is activation evidence.
  // Junk is "no evidence", not a failure: the run must still seal, or the
  // absence-allows branch would stay open for every integration.
  //
  // Every run seeds the write-back toggle ON (DW-164), so each no-evidence row
  // also proves the toggle cannot rescue a missing or junk import.
  describe('macContacts.lastImportAt evidence (retro item 22)', () => {
    async function runWithLastImport(seed: Record<string, unknown>) {
      const settings = createFakeSettings({
        [MAC_WRITE_BACK_KEY]: true,
        ...seed,
      });
      const consentService = createConsentSpy();
      await runConsentBackfill({
        entityService: createFakeIntegrations([]).entityService as any,
        settingsService: settings as any,
        consentService: consentService as any,
      });
      return { settings, consentService };
    }

    it('grandfathers mac_contacts on a valid ISO timestamp', async () => {
      const { settings, consentService } = await runWithLastImport({
        [MAC_LAST_IMPORT_KEY]: '2026-03-17T10:00:00.000Z',
      });

      expect(consentService.grantConsent).toHaveBeenCalledWith(
        'mac_contacts',
        undefined,
        'grandfathered'
      );
      expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it.each([
      ['malformed', 'yesterday'],
      ['whitespace-only', '   '],
      // V8's Date.parse accepts every one of these on its own.
      ['numeric', '0'],
      ['numeric', '1'],
      ['numeric', '-1'],
      ['year-only', '2026'],
      ['loosely parseable', 'abc 2'],
      ['out-of-range ISO-shaped', '2026-13-45T00:00:00.000Z'],
    ])(
      'writes no Mac Contacts consent from a %s value even with write-back on, still seals, and warns',
      async (_label, value) => {
        const { settings, consentService } = await runWithLastImport({
          [MAC_LAST_IMPORT_KEY]: value,
        });

        expect(consentService.grantConsent).not.toHaveBeenCalled();
        expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
        expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(0);
        expect(logger.warn).toHaveBeenCalledWith(
          expect.stringContaining(MAC_LAST_IMPORT_KEY)
        );
        expect(logger.warn).not.toHaveBeenCalledWith(
          expect.stringContaining(value)
        );
      }
    );

    it('treats an empty value as no evidence, still seals, and stays quiet', async () => {
      const { settings, consentService } = await runWithLastImport({
        [MAC_LAST_IMPORT_KEY]: '',
      });

      expect(consentService.grantConsent).not.toHaveBeenCalled();
      expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it.each([
      ['null', { [MAC_LAST_IMPORT_KEY]: null }],
      ['a number', { [MAC_LAST_IMPORT_KEY]: 123 }],
      ['absent', {}],
    ])(
      'treats a %s value as no evidence without a warning',
      async (_label, seed) => {
        const { settings, consentService } = await runWithLastImport(seed);

        expect(consentService.grantConsent).not.toHaveBeenCalled();
        expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
        expect(logger.warn).not.toHaveBeenCalled();
      }
    );

    // DW-164 inverts the old "write-back rescues a malformed import" rule.
    it('does not grandfather on write-back when lastImportAt is malformed', async () => {
      const { settings, consentService } = await runWithLastImport({
        [MAC_LAST_IMPORT_KEY]: 'yesterday',
        [MAC_WRITE_BACK_KEY]: true,
      });

      expect(consentService.grantConsent).not.toHaveBeenCalled();
      expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
      expect(settings.getSetting).not.toHaveBeenCalledWith(MAC_WRITE_BACK_KEY);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining(MAC_LAST_IMPORT_KEY)
      );
      expect(logger.warn).not.toHaveBeenCalledWith(
        expect.stringContaining('yesterday')
      );
    });
  });

  // DW-164 — the toggle no longer short-circuits ahead of the read check, so a
  // failed lastImportAt read fails the run even with write-back on.
  it('does not seal or grandfather when the lastImportAt read fails, even with write-back on', async () => {
    const settings = createFakeSettings({ [MAC_WRITE_BACK_KEY]: true });
    const consentService = createConsentSpy();
    settings.getSetting.mockImplementation(async (key: string) => {
      if (key === MAC_LAST_IMPORT_KEY) {
        return { success: false, error: 'database unavailable' } as any;
      }
      return {
        success: true,
        data: settings.store.has(key) ? settings.store.get(key) : null,
      };
    });

    await runConsentBackfill({
      entityService: createFakeIntegrations([]).entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).not.toHaveBeenCalled();
    expect(settings.store.has(CONSENT_BACKFILL_SEAL_KEY)).toBe(false);
    expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(1);
  });

  // DW-164 — the toggle is never consulted, so even a toggle read rigged to
  // fail cannot fail a run that has real import evidence.
  it('grandfathers and seals on import evidence even when a toggle read would fail', async () => {
    const settings = createFakeSettings({
      [MAC_LAST_IMPORT_KEY]: '2026-08-01T00:00:00.000Z',
    });
    settings.getSetting.mockImplementation(async (key: string) => {
      if (key === MAC_WRITE_BACK_KEY) {
        return { success: false, error: 'database unavailable' } as any;
      }
      return {
        success: true,
        data: settings.store.has(key) ? settings.store.get(key) : null,
      };
    });
    const consentService = createConsentSpy();

    await runConsentBackfill({
      entityService: createFakeIntegrations([]).entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).toHaveBeenCalledWith(
      'mac_contacts',
      undefined,
      'grandfathered'
    );
    expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
    expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(0);
    expect(settings.getSetting).not.toHaveBeenCalledWith(MAC_WRITE_BACK_KEY);
  });

  // AC7 — NFR-S10 "silent until activated": a fresh install earns nothing but
  // is still sealed, so it never re-runs and never opens the capture gate.
  it('grandfathers an unconnected user into nothing, and still seals', async () => {
    const settings = createFakeSettings();
    const store = createFakeIntegrations([]);
    const consentService = createConsentSpy();

    await runConsentBackfill({
      entityService: store.entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).not.toHaveBeenCalled();
    expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
  });

  // AC10 — partial failure leaves the seal unset so the next startup retries.
  it('leaves the seal unset when one integration write throws', async () => {
    const settings = createFakeSettings({
      [MAC_LAST_IMPORT_KEY]: '2026-08-01T00:00:00.000Z',
    });
    const store = createFakeIntegrations(['gmail']);
    const consentService = {
      grantConsent: vi.fn(async (integration: string) => {
        if (integration === 'mac_contacts') throw new Error('write failed');
        return { success: true, data: {} };
      }),
    };

    await runConsentBackfill({
      entityService: store.entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).toHaveBeenCalledWith(
      'gmail',
      undefined,
      'grandfathered'
    );
    expect(consentService.grantConsent).toHaveBeenCalledWith(
      'mac_contacts',
      undefined,
      'grandfathered'
    );
    expect(settings.store.has(CONSENT_BACKFILL_SEAL_KEY)).toBe(false);
  });

  it('treats a failed ServiceResult as a failure, not a success', async () => {
    const settings = createFakeSettings();
    const store = createFakeIntegrations(['gmail']);
    const consentService = {
      grantConsent: vi.fn(async () => ({ success: false, error: 'db down' })),
    };

    await runConsentBackfill({
      entityService: store.entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(settings.store.has(CONSENT_BACKFILL_SEAL_KEY)).toBe(false);
  });

  // AC13 — a throw here would abort the whole service bootstrap and leave
  // EVERY IPC handler unregistered.
  it('never rejects, even when the settings service itself throws', async () => {
    const settings = {
      getSetting: vi.fn(async () => {
        throw new Error('settings exploded');
      }),
      setSetting: vi.fn(async () => {
        throw new Error('settings exploded');
      }),
    };
    const store = createFakeIntegrations(['gmail']);

    await expect(
      runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: createConsentSpy() as any,
      })
    ).resolves.toBeUndefined();
  });

  // AC11 — repeated failure is surfaced.
  describe('failure counter (AC11)', () => {
    const failingConsent = () => ({
      grantConsent: vi.fn(async () => {
        throw new Error('write failed');
      }),
    });

    it('increments the persisted count on each failed run', async () => {
      const settings = createFakeSettings();
      const store = createFakeIntegrations(['gmail']);

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: failingConsent() as any,
      });
      expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(1);

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: failingConsent() as any,
      });
      expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(2);
    });

    it('retries quietly below the threshold', async () => {
      const settings = createFakeSettings();
      const store = createFakeIntegrations(['gmail']);

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: failingConsent() as any,
      });

      expect(logger.error).not.toHaveBeenCalled();
    });

    it('logs at error with a greppable marker on the third consecutive failure', async () => {
      const settings = createFakeSettings({
        [CONSENT_BACKFILL_FAILURE_COUNT_KEY]: 2,
      });
      const store = createFakeIntegrations(['gmail']);

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: failingConsent() as any,
      });

      expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(3);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(CONSENT_BACKFILL_FAILURE_MARKER),
        expect.anything()
      );
    });

    it('resets the count to zero on a successful run', async () => {
      const settings = createFakeSettings({
        [CONSENT_BACKFILL_FAILURE_COUNT_KEY]: 2,
      });
      const store = createFakeIntegrations([]);

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: createConsentSpy() as any,
      });

      expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(0);
    });

    it('does not seal when the successful-run counter reset fails', async () => {
      const settings = createFakeSettings({
        [CONSENT_BACKFILL_FAILURE_COUNT_KEY]: 2,
      });
      settings.setSetting.mockImplementation(
        async (options: { key: string; value: unknown }) => {
          if (
            options.key === CONSENT_BACKFILL_FAILURE_COUNT_KEY &&
            options.value === 0
          ) {
            return { success: false, error: 'reset failed' } as any;
          }
          settings.store.set(options.key, options.value);
          return { success: true, data: { key: options.key } };
        }
      );

      await runConsentBackfill({
        entityService: createFakeIntegrations([]).entityService as any,
        settingsService: settings as any,
        consentService: createConsentSpy() as any,
      });

      expect(settings.store.has(CONSENT_BACKFILL_SEAL_KEY)).toBe(false);
      expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(3);
    });

    it.each([-1, 1.5, '3', {}])(
      'preserves a malformed counter %j instead of replacing the streak',
      async (malformed) => {
        const settings = createFakeSettings({
          [CONSENT_BACKFILL_FAILURE_COUNT_KEY]: malformed,
        });
        const store = createFakeIntegrations(['gmail']);

        await runConsentBackfill({
          entityService: store.entityService as any,
          settingsService: settings as any,
          consentService: failingConsent() as any,
        });

        expect(settings.setSetting).not.toHaveBeenCalled();
        expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(
          malformed
        );
        expect(logger.error).toHaveBeenCalledWith(
          expect.stringContaining(CONSENT_BACKFILL_FAILURE_MARKER),
          expect.anything()
        );
      }
    );

    it('reads a counter whose payload has no data at all as 0', async () => {
      const settings = createFakeSettings();
      settings.getSetting.mockImplementation(async (key: string) =>
        key === CONSENT_BACKFILL_FAILURE_COUNT_KEY
          ? ({ success: true } as any)
          : {
              success: true,
              data: settings.store.has(key) ? settings.store.get(key) : null,
            }
      );

      await runConsentBackfill({
        entityService: createFakeIntegrations(['gmail']).entityService as any,
        settingsService: settings as any,
        consentService: failingConsent() as any,
      });

      expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(1);
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('does not overwrite the counter when its read fails', async () => {
      const settings = createFakeSettings();
      settings.getSetting.mockImplementation(async (key: string) => {
        if (key === CONSENT_BACKFILL_FAILURE_COUNT_KEY) {
          return { success: false, error: 'counter unreadable' } as any;
        }
        return {
          success: true,
          data: settings.store.has(key) ? settings.store.get(key) : null,
        };
      });

      await runConsentBackfill({
        entityService: createFakeIntegrations(['gmail']).entityService as any,
        settingsService: settings as any,
        consentService: failingConsent() as any,
      });

      expect(settings.setSetting).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(CONSENT_BACKFILL_FAILURE_MARKER),
        expect.anything()
      );
    });
  });

  // AC9 + AC14 — end-to-end against the REAL ConsentService and a store that
  // genuinely filters.
  describe('against the real ConsentService', () => {
    it('is idempotent when the seal never gets written (retry path)', async () => {
      const store = createFakeEntityStore([
        {
          id: 'integration-gmail',
          type: 'Integration',
          properties: { provider: 'gmail', status: 'connected' },
        },
      ]);
      const auditLogService = new AuditLogService(
        { isConnected: () => true } as any,
        store.entityService as any
      );
      const logEventSpy = vi.spyOn(auditLogService, 'logEvent');
      const consentService = new ConsentService(
        createConsentDb() as any,
        store.entityService as any,
        auditLogService as any
      );
      // Seal writes fail, so the second run really does re-enter the work.
      const settings = {
        getSetting: vi.fn(async () => ({ success: true, data: null })),
        setSetting: vi.fn(async () => ({ success: false, error: 'nope' })),
      };

      const deps = {
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: consentService as any,
      };
      await runConsentBackfill(deps);
      await runConsentBackfill(deps);

      const consentRows = store.entities.filter((e) => e.type === 'Consent');
      expect(consentRows).toHaveLength(1);
      expect(consentRows[0].properties).toMatchObject({
        integration_type: 'gmail',
        granted: true,
        source: 'grandfathered',
      });
      // Exactly one audit entry — the second run verifies it and writes none.
      expect(logEventSpy).toHaveBeenCalledTimes(1);
    });

    it('audits the grandfathered grant distinguishably from a user grant', async () => {
      const store = createFakeEntityStore([
        {
          id: 'integration-gmail',
          type: 'Integration',
          properties: { provider: 'gmail', status: 'connected' },
        },
      ]);
      const auditLogService = {
        logEvent: vi.fn(async () => ({ success: true })),
      };
      const consentService = new ConsentService(
        createConsentDb() as any,
        store.entityService as any,
        auditLogService as any
      );
      const settings = createFakeSettings();

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: consentService as any,
      });

      expect(auditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        'Consent grandfathered for gmail',
        expect.objectContaining({
          integration: 'gmail',
          metadata_json: expect.stringContaining('"action":"grandfather"'),
        })
      );
    });

    it('never overwrites an existing user grant', async () => {
      const store = createFakeEntityStore([
        {
          id: 'integration-gmail',
          type: 'Integration',
          properties: { provider: 'gmail', status: 'connected' },
        },
        {
          id: 'user-consent',
          type: 'Consent',
          properties: {
            integration_type: 'gmail',
            granted: true,
            scopes: ['read_emails'],
            source: 'user_granted',
            granted_at: '2026-01-01T00:00:00.000Z',
          },
        },
      ]);
      const consentService = new ConsentService(
        createConsentDb() as any,
        store.entityService as any
      );
      const settings = createFakeSettings();

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: consentService as any,
      });

      expect(store.entityService.createEntity).not.toHaveBeenCalled();
      expect(store.entityService.updateEntity).not.toHaveBeenCalled();
      expect(
        store.entities.find((e) => e.id === 'user-consent')!.properties
      ).toMatchObject({
        source: 'user_granted',
        granted_at: '2026-01-01T00:00:00.000Z',
      });
      expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
    });

    // Epic 62 retro item 23 — the strict `getConsent` must not leak into the
    // grandfather branch: one corrupt row would otherwise block the seal for
    // EVERY integration, a wider fail-open than the row itself.
    it('still completes and seals over a corrupt Consent row, which the gates then read as unavailable', async () => {
      const store = createFakeEntityStore([
        {
          id: 'integration-gmail',
          type: 'Integration',
          properties: { provider: 'gmail', status: 'connected' },
        },
        {
          id: 'corrupt-consent',
          type: 'Consent',
          properties: { integration_type: 'gmail', granted: 'x', scopes: [] },
        },
      ]);
      const consentService = new ConsentService(
        createConsentDb() as any,
        store.entityService as any
      );
      const settings = createFakeSettings();

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: consentService as any,
      });

      expect(store.entityService.createEntity).not.toHaveBeenCalled();
      expect(store.entityService.updateEntity).not.toHaveBeenCalled();
      expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
      const read = await consentService.getConsent('gmail');
      expect(read.success).toBe(false);
    });
  });

  it.each(['true', 1, {}])(
    'does not treat a malformed seal payload %j as sealed (retro item 23)',
    async (sealData) => {
      const settings = createFakeSettings({
        [CONSENT_BACKFILL_SEAL_KEY]: sealData,
      });
      const store = createFakeIntegrations(['gmail']);
      const consentService = createConsentSpy();

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: consentService as any,
      });

      expect(consentService.grantConsent).toHaveBeenCalledWith(
        'gmail',
        undefined,
        'grandfathered'
      );
      expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
    }
  );

  // AC14 — deps assemble from the host ConsentService on the Services bag
  // (ElectronAdapter.privacy), not a second handler-local construction.
  describe('buildConsentBackfillDeps', () => {
    const hostConsent = { id: 'host-consent' } as any;
    const services = () => ({
      kgEntityService: createFakeEntityStore().entityService,
      kgSettingsService: createFakeSettings(),
      consentService: hostConsent,
    });

    it('reuses the injected host ConsentService', () => {
      const deps = buildConsentBackfillDeps(services() as any);

      expect(deps).not.toBeNull();
      expect(deps!.consentService).toBe(hostConsent);
    });

    it.each(['kgEntityService', 'kgSettingsService', 'consentService'])(
      'returns null when %s is missing',
      (missing) => {
        const bag: Record<string, unknown> = services();
        bag[missing] = null;

        expect(buildConsentBackfillDeps(bag as any)).toBeNull();
      }
    );
  });

  describe('scheduleConsentBackfill', () => {
    it('does not await the run and swallows its failure', async () => {
      const settings = {
        getSetting: vi.fn(async () => {
          throw new Error('boom');
        }),
        setSetting: vi.fn(async () => ({ success: true, data: {} })),
      };

      expect(() =>
        scheduleConsentBackfill({
          entityService: createFakeEntityStore().entityService as any,
          settingsService: settings as any,
          consentService: createConsentSpy() as any,
        })
      ).not.toThrow();

      await new Promise((resolve) => setImmediate(resolve));
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining('Consent backfill scheduled')
      );
    });
  });
});

/**
 * Epic 62 retro item 22 — a startup that cannot run the backfill used to skip
 * it silently, so FR29's counter never moved and Diagnostics never learned.
 * A missing service is now a failed run on the same counter path.
 */
describe('startConsentBackfill (retro item 22)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function servicesWith(
    settings: unknown,
    overrides: Record<string, unknown> = {}
  ) {
    return {
      kgEntityService: createFakeIntegrations([]).entityService,
      kgSettingsService: settings,
      consentService: createConsentSpy(),
      ...overrides,
    } as any;
  }

  it('schedules the backfill when every service is present', async () => {
    const settings = createFakeSettings();

    startConsentBackfill(servicesWith(settings));

    await vi.waitFor(() =>
      expect(settings.store.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true)
    );
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('Consent backfill scheduled')
    );
    expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(0);
    expect(logger.warn).not.toHaveBeenCalledWith(
      'Consent backfill failed; will retry on next startup',
      expect.anything()
    );
  });

  it('records no failure for a healthy startup on a sealed store', async () => {
    const settings = createFakeSettings({ [CONSENT_BACKFILL_SEAL_KEY]: true });

    startConsentBackfill(servicesWith(settings));

    await vi.waitFor(() =>
      expect(settings.getSetting).toHaveBeenCalledWith(
        CONSENT_BACKFILL_SEAL_KEY
      )
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('Consent backfill scheduled')
    );
    expect(logger.info).not.toHaveBeenCalledWith(
      expect.stringContaining('Consent backfill not needed')
    );
    expect(settings.getSetting).toHaveBeenCalledTimes(1);
    expect(settings.setSetting).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalledWith(
      'Consent backfill failed; will retry on next startup',
      expect.anything()
    );
  });

  // A sealed store needs no backfill, and nothing resets the counter on that
  // path: counting these skips would build a permanent false warning.
  it.each(['kgEntityService', 'consentService'])(
    'does not count a startup without %s against a sealed store',
    async (missing) => {
      const settings = createFakeSettings({
        [CONSENT_BACKFILL_SEAL_KEY]: true,
      });
      const services = servicesWith(settings);
      services[missing] = null;

      startConsentBackfill(services);

      await vi.waitFor(() =>
        expect(logger.info).toHaveBeenCalledWith(
          expect.stringContaining('Consent backfill not needed')
        )
      );
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining(missing)
      );
      expect(settings.setSetting).not.toHaveBeenCalled();
      expect(settings.store.has(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(
        false
      );
      expect(logger.error).not.toHaveBeenCalled();
    }
  );

  it.each(['kgEntityService', 'consentService'])(
    'counts a startup without %s as a failed run, without running the backfill',
    async (missing) => {
      const settings = createFakeSettings();
      const consentService = createConsentSpy();
      const services = servicesWith(settings, { consentService });
      services[missing] = null;

      startConsentBackfill(services);

      await vi.waitFor(() =>
        expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(1)
      );
      expect(settings.store.has(CONSENT_BACKFILL_SEAL_KEY)).toBe(false);
      expect(consentService.grantConsent).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        'Consent backfill failed; will retry on next startup',
        expect.objectContaining({ error: expect.stringContaining(missing) })
      );
      expect(logger.error).not.toHaveBeenCalled();
    }
  );

  it('logs the marker once a missing service reaches the threshold', async () => {
    const settings = createFakeSettings({
      [CONSENT_BACKFILL_FAILURE_COUNT_KEY]:
        CONSENT_BACKFILL_FAILURE_THRESHOLD - 1,
    });

    startConsentBackfill(servicesWith(settings, { consentService: null }));

    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(CONSENT_BACKFILL_FAILURE_MARKER),
        expect.objectContaining({
          error: expect.stringContaining('consentService'),
          consecutive_failures: CONSENT_BACKFILL_FAILURE_THRESHOLD,
        })
      )
    );
    expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(
      CONSENT_BACKFILL_FAILURE_THRESHOLD
    );
  });

  // Acceptance — three startups without the consent service leave the
  // counter at the threshold the Diagnostics panel warns on.
  it('surfaces three consecutive startups without the consent service', async () => {
    const settings = createFakeSettings();

    for (let startup = 1; startup <= 3; startup += 1) {
      startConsentBackfill(servicesWith(settings, { consentService: null }));
      await vi.waitFor(() =>
        expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(
          startup
        )
      );
    }
  });

  it('logs the marker naming the missing services when settings are missing', async () => {
    const services = servicesWith(null, { consentService: null });

    expect(() => startConsentBackfill(services)).not.toThrow();

    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(
            `^${CONSENT_BACKFILL_FAILURE_MARKER}: .*kgSettingsService, consentService`
          )
        ),
        { missing_services: ['kgSettingsService', 'consentService'] }
      )
    );
  });

  it('logs the marker without writing when the counter is unreadable', async () => {
    const settings = createFakeSettings();
    settings.getSetting.mockImplementation(
      async () => ({ success: false, error: 'counter unreadable' }) as any
    );

    startConsentBackfill(servicesWith(settings, { kgEntityService: null }));

    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(CONSENT_BACKFILL_FAILURE_MARKER),
        expect.objectContaining({
          error: expect.stringContaining('kgEntityService'),
        })
      )
    );
    expect(settings.setSetting).not.toHaveBeenCalled();
  });

  it('never lets a failure to report the skip escape into bootstrap', async () => {
    vi.mocked(logger.error).mockImplementationOnce(() => {
      throw new Error('logger exploded');
    });

    expect(() =>
      startConsentBackfill(servicesWith(undefined, { consentService: null }))
    ).not.toThrow();

    await vi.waitFor(() =>
      expect(logger.warn).toHaveBeenCalledWith(
        'Consent backfill skip could not be reported',
        { error: 'logger exploded' }
      )
    );
  });

  describe('reportConsentBackfillUnavailable', () => {
    it('resolves without a settings service', async () => {
      await expect(
        reportConsentBackfillUnavailable(['kgSettingsService'])
      ).resolves.toBeUndefined();
    });

    it('resolves when the settings service itself throws', async () => {
      const settings = {
        getSetting: vi.fn(async () => {
          throw new Error('settings exploded');
        }),
        setSetting: vi.fn(async () => {
          throw new Error('settings exploded');
        }),
      };

      await expect(
        reportConsentBackfillUnavailable(['consentService'], settings as any)
      ).resolves.toBeUndefined();
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(CONSENT_BACKFILL_FAILURE_MARKER),
        expect.anything()
      );
    });
  });
});
