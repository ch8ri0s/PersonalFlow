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

import { logger } from '../../../../src/utils/logger';
import { buildConsentBackfillDeps } from '../../../../src/electron/initialization/consent-backfill-wiring';
import {
  scheduleConsentBackfill,
  runConsentBackfill,
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_BACKFILL_FAILURE_COUNT_KEY,
  CONSENT_BACKFILL_FAILURE_MARKER,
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

describe('runConsentBackfill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  // AC6 — Mac Contacts is grandfathered on EITHER signal.
  it.each([
    ['lastImportAt', { [MAC_LAST_IMPORT_KEY]: '2026-08-01T00:00:00.000Z' }],
    ['writeBackEnabled', { [MAC_WRITE_BACK_KEY]: true }],
  ])('grandfathers mac_contacts on the %s signal', async (_label, seed) => {
    const settings = createFakeSettings(seed);
    const store = createFakeIntegrations([]);
    const consentService = createConsentSpy();

    await runConsentBackfill({
      entityService: store.entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).toHaveBeenCalledWith(
      'mac_contacts',
      undefined,
      'grandfathered'
    );
  });

  it('ignores a non-string lastImportAt and a non-true writeBackEnabled', async () => {
    const settings = createFakeSettings({
      [MAC_LAST_IMPORT_KEY]: 0,
      [MAC_WRITE_BACK_KEY]: 'true',
    });
    const store = createFakeIntegrations([]);
    const consentService = createConsentSpy();

    await runConsentBackfill({
      entityService: store.entityService as any,
      settingsService: settings as any,
      consentService: consentService as any,
    });

    expect(consentService.grantConsent).not.toHaveBeenCalled();
  });

  it('does not seal when an inconclusive Mac Contacts signal read fails', async () => {
    const settings = createFakeSettings();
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
      consentService: createConsentSpy() as any,
    });

    expect(settings.store.has(CONSENT_BACKFILL_SEAL_KEY)).toBe(false);
    expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(1);
  });

  it('uses one positive Mac Contacts signal even if the other read fails', async () => {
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
    const settings = createFakeSettings({ [MAC_WRITE_BACK_KEY]: true });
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

    it('preserves a malformed counter instead of replacing the streak', async () => {
      const settings = createFakeSettings({
        [CONSENT_BACKFILL_FAILURE_COUNT_KEY]: -1,
      });
      const store = createFakeIntegrations(['gmail']);

      await runConsentBackfill({
        entityService: store.entityService as any,
        settingsService: settings as any,
        consentService: failingConsent() as any,
      });

      expect(settings.store.get(CONSENT_BACKFILL_FAILURE_COUNT_KEY)).toBe(-1);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining(CONSENT_BACKFILL_FAILURE_MARKER),
        expect.anything()
      );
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
