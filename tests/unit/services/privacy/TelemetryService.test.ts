// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock performanceMonitor to avoid side effects from BaseService
vi.mock('../../../../src/utils/performanceMonitor', () => ({
  PerformanceMonitor: class {
    exportMetrics() {
      return {};
    }
    reset() {}
  },
  monitoredExecute: vi.fn((_sql: string, fn: () => unknown) => fn()),
}));

import { TelemetryService } from '../../../../src/services/kg/privacy/TelemetryService';
import type { EntityServiceFacade } from '../../../../src/services/kg/EntityServiceFacade';
import type { AuditLogService } from '../../../../src/services/kg/privacy/AuditLogService';
import type { PostHogService } from '../../../../src/services/kg/integrations/PostHogService';
import type { SecureConfigService } from '../../../../src/services/kg/SecureConfigService';
import type { DatabaseService } from '../../../../src/types/services';

// ---------------------------------------------------------------------------
// Helpers to build mocks
// ---------------------------------------------------------------------------

function createMockDb(): DatabaseService {
  return {
    isConnected: vi.fn().mockReturnValue(true),
    initialize: vi.fn().mockResolvedValue(undefined),
    dbGet: vi.fn().mockResolvedValue({}),
  } as unknown as DatabaseService;
}

function createMockEntityService(
  settingEntity: Record<string, unknown> | null = null
): EntityServiceFacade {
  const entities = settingEntity ? [settingEntity] : [];
  return {
    queryEntities: vi.fn().mockResolvedValue({
      success: true,
      data: { entities, total: entities.length, limit: 50, offset: 0 },
    }),
    createEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
    updateEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
  } as unknown as EntityServiceFacade;
}

function createMockAuditLogService(): AuditLogService {
  return {
    logEvent: vi.fn().mockResolvedValue({ success: true }),
  } as unknown as AuditLogService;
}

function createMockPostHogService(): PostHogService {
  let clientLoaded = false;
  const mock = {
    start: vi.fn().mockImplementation(async () => {
      clientLoaded = true;
      return { success: true, data: true };
    }),
    stop: vi.fn().mockImplementation(() => {
      clientLoaded = false;
    }),
    capture: vi.fn(),
    identify: vi.fn(),
    isClientLoaded: vi.fn().mockImplementation(() => clientLoaded),
  } as unknown as PostHogService;
  return mock;
}

function createMockSecureConfigService(
  apiKey: string | null = 'phc_test_key',
  host: string | null = null
): SecureConfigService {
  return {
    getOAuthCredential: vi
      .fn()
      .mockImplementation((_provider: string, field: string) => {
        if (field === 'api_key') return Promise.resolve(apiKey);
        if (field === 'host') return Promise.resolve(host);
        return Promise.resolve(null);
      }),
  } as unknown as SecureConfigService;
}

/** Telemetry-enabled Setting entity returned by queryEntities */
const ENABLED_SETTING = {
  id: 'setting-telemetry-1',
  type: 'Setting',
  name: 'telemetry_enabled',
  properties: {
    key: 'telemetry_enabled',
    value: true,
    opted_in_at: '2026-01-01T00:00:00.000Z',
    opted_out_at: null,
  },
};

const DISABLED_SETTING = {
  id: 'setting-telemetry-1',
  type: 'Setting',
  name: 'telemetry_enabled',
  properties: {
    key: 'telemetry_enabled',
    value: false,
    opted_out_at: '2026-01-01T00:00:00.000Z',
    opted_in_at: null,
  },
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('TelemetryService', () => {
  let db: DatabaseService;
  let entityService: ReturnType<typeof createMockEntityService>;
  let auditLogService: ReturnType<typeof createMockAuditLogService>;
  let postHogService: ReturnType<typeof createMockPostHogService>;
  let secureConfigService: ReturnType<typeof createMockSecureConfigService>;

  beforeEach(() => {
    vi.clearAllMocks();
    db = createMockDb();
    entityService = createMockEntityService();
    auditLogService = createMockAuditLogService();
    postHogService = createMockPostHogService();
    secureConfigService = createMockSecureConfigService();
  });

  // =========================================================================
  // 1. Constructor injection
  // =========================================================================
  describe('constructor injection', () => {
    it('should accept PostHogService and SecureConfigService as optional params', () => {
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );
      expect(service).toBeDefined();
      expect(service.getServiceName()).toBe('TelemetryService');
    });

    it('should work without optional params', () => {
      const service = new TelemetryService(db, entityService);
      expect(service).toBeDefined();
    });
  });

  // =========================================================================
  // 2. setTelemetryEnabled(true) with API key
  // =========================================================================
  describe('setTelemetryEnabled(true) with API key', () => {
    it('should call PostHogService.start with credentials', async () => {
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      const result = await service.setTelemetryEnabled(true);

      expect(result.success).toBe(true);
      expect(result.data?.enabled).toBe(true);
      expect(result.data?.provider_configured).toBe(true);
      expect(postHogService.start).toHaveBeenCalledWith(
        'phc_test_key',
        'https://eu.i.posthog.com',
        { distinctId: expect.any(String) }
      );
    });

    it('should use custom host when configured', async () => {
      secureConfigService = createMockSecureConfigService(
        'phc_test_key',
        'https://eu.posthog.com'
      );
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await service.setTelemetryEnabled(true);

      expect(postHogService.start).toHaveBeenCalledWith(
        'phc_test_key',
        'https://eu.posthog.com',
        { distinctId: expect.any(String) }
      );
    });
  });

  // =========================================================================
  // 3. setTelemetryEnabled(true) without API key
  // =========================================================================
  describe('setTelemetryEnabled(true) without API key', () => {
    it('should NOT call PostHogService.start and report provider_configured: false', async () => {
      secureConfigService = createMockSecureConfigService(null);
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      const result = await service.setTelemetryEnabled(true);

      expect(result.success).toBe(true);
      expect(result.data?.provider_configured).toBe(false);
      expect(postHogService.start).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 4. setTelemetryEnabled(false) when running
  // =========================================================================
  describe('setTelemetryEnabled(false) when running', () => {
    it('should call PostHogService.stop', async () => {
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      // First enable (starts PostHog, sets provider_running = true)
      await service.setTelemetryEnabled(true);
      expect(postHogService.start).toHaveBeenCalledTimes(1);

      // Now disable
      const result = await service.setTelemetryEnabled(false);

      expect(result.success).toBe(true);
      expect(result.data?.enabled).toBe(false);
      expect(postHogService.stop).toHaveBeenCalledTimes(1);
    });
  });

  // =========================================================================
  // 5. setTelemetryEnabled(false) when already stopped
  // =========================================================================
  describe('setTelemetryEnabled(false) when already stopped', () => {
    it('should NOT call PostHogService.stop (no double-stop)', async () => {
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      // Never enabled, so provider_running is false
      const result = await service.setTelemetryEnabled(false);

      expect(result.success).toBe(true);
      expect(result.data?.enabled).toBe(false);
      expect(postHogService.stop).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 6. Boot reconciliation - enabled + key exists
  // =========================================================================
  describe('boot reconciliation - enabled + key exists', () => {
    it('should start PostHog on initialize when telemetry was previously enabled', async () => {
      entityService = createMockEntityService(ENABLED_SETTING);
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await service.initialize();

      expect(postHogService.start).toHaveBeenCalledWith(
        'phc_test_key',
        'https://eu.i.posthog.com',
        { distinctId: expect.any(String) }
      );
    });
  });

  // =========================================================================
  // 7. Boot reconciliation - enabled + no key
  // =========================================================================
  describe('boot reconciliation - enabled + no key', () => {
    it('should NOT start PostHog and log info', async () => {
      const { logger } = await import('../../../../src/utils/logger');

      entityService = createMockEntityService(ENABLED_SETTING);
      secureConfigService = createMockSecureConfigService(null);
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await service.initialize();

      expect(postHogService.start).not.toHaveBeenCalled();
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining('PostHog API key not configured')
      );
    });
  });

  // =========================================================================
  // 8. Boot reconciliation - disabled
  // =========================================================================
  describe('boot reconciliation - disabled', () => {
    it('should NOT start PostHog when telemetry is disabled', async () => {
      entityService = createMockEntityService(DISABLED_SETTING);
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await service.initialize();

      expect(postHogService.start).not.toHaveBeenCalled();
    });

    it('should NOT start PostHog when no setting exists (default off)', async () => {
      // entityService returns empty entities (default)
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await service.initialize();

      expect(postHogService.start).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // 9. Boot reconciliation - no PostHogService injected
  // =========================================================================
  describe('boot reconciliation - no PostHogService injected', () => {
    it('should complete initialization without error', async () => {
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService
        // no postHogService, no secureConfigService
      );

      await expect(service.initialize()).resolves.not.toThrow();
      expect(service.isInitialized()).toBe(true);
    });
  });

  // =========================================================================
  // 10. PostHogService.start() failure
  // =========================================================================
  describe('PostHogService.start() failure', () => {
    it('should catch error, log it, and still succeed (setTelemetryEnabled)', async () => {
      const { logger } = await import('../../../../src/utils/logger');

      postHogService.start = vi
        .fn()
        .mockRejectedValue(new Error('network error'));
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      const result = await service.setTelemetryEnabled(true);

      // The operation still succeeds (setting is saved)
      expect(result.success).toBe(true);
      expect(result.data?.enabled).toBe(true);
      // Error is logged
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Failed to start/stop PostHog'),
        expect.objectContaining({ error: 'network error' })
      );
    });

    it('should catch error during boot reconciliation and still initialize', async () => {
      entityService = createMockEntityService(ENABLED_SETTING);
      postHogService.start = vi.fn().mockRejectedValue(new Error('boot error'));
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await expect(service.initialize()).resolves.not.toThrow();
      expect(service.isInitialized()).toBe(true);
    });
  });

  // =========================================================================
  // Additional coverage: isTelemetryEnabled, getTelemetryStatus, description
  // =========================================================================
  describe('isTelemetryEnabled', () => {
    it('should return false when no setting exists (default)', async () => {
      const service = new TelemetryService(db, entityService);

      const result = await service.isTelemetryEnabled();

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });

    it('should return true when setting exists with value true', async () => {
      entityService = createMockEntityService(ENABLED_SETTING);
      const service = new TelemetryService(db, entityService);

      const result = await service.isTelemetryEnabled();

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    it('should return false when setting exists with value false', async () => {
      entityService = createMockEntityService(DISABLED_SETTING);
      const service = new TelemetryService(db, entityService);

      const result = await service.isTelemetryEnabled();

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });
  });

  describe('getTelemetryStatus', () => {
    it('should return default status when no setting exists', async () => {
      const service = new TelemetryService(db, entityService);

      const result = await service.getTelemetryStatus();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        enabled: false,
        opted_in_at: null,
        opted_out_at: null,
        provider_configured: false,
      });
    });

    it('should return correct status when enabled', async () => {
      entityService = createMockEntityService(ENABLED_SETTING);
      const service = new TelemetryService(db, entityService);

      const result = await service.getTelemetryStatus();

      expect(result.success).toBe(true);
      expect(result.data?.enabled).toBe(true);
      expect(result.data?.opted_in_at).toBe('2026-01-01T00:00:00.000Z');
    });

    it('should return provider_configured=true when API key is set', async () => {
      entityService = createMockEntityService(ENABLED_SETTING);
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      const result = await service.getTelemetryStatus();

      expect(result.success).toBe(true);
      expect(result.data?.provider_configured).toBe(true);
    });

    it('should return provider_configured=false when no API key', async () => {
      secureConfigService = createMockSecureConfigService(null);
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      const result = await service.getTelemetryStatus();

      expect(result.success).toBe(true);
      expect(result.data?.provider_configured).toBe(false);
    });

    it('should return provider_configured=false when no SecureConfigService', async () => {
      const service = new TelemetryService(db, entityService);

      const result = await service.getTelemetryStatus();

      expect(result.data?.provider_configured).toBe(false);
    });

    it('should never include API key or host URL in status response', async () => {
      entityService = createMockEntityService(ENABLED_SETTING);
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      const result = await service.getTelemetryStatus();

      expect(result.data).not.toHaveProperty('api_key');
      expect(result.data).not.toHaveProperty('host');
      expect(result.data).not.toHaveProperty('apiKey');
      expect(result.data).not.toHaveProperty('hostUrl');
      // provider_configured is boolean only
      expect(typeof result.data?.provider_configured).toBe('boolean');
    });
  });

  describe('getTelemetryDataDescription', () => {
    it('should return telemetry data description with categories', () => {
      const service = new TelemetryService(db, entityService);

      const description = service.getTelemetryDataDescription();

      expect(description.categories).toHaveLength(4);
      expect(description.categories.map((c) => c.name)).toEqual([
        'feature_usage',
        'app_info',
        'performance',
        'errors',
      ]);
      expect(description.notice).toContain('No personal contact data');
    });
  });

  // =========================================================================
  // setTelemetryEnabled: setting creation vs update
  // =========================================================================
  describe('setTelemetryEnabled - entity persistence', () => {
    it('should create new setting when none exists', async () => {
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await service.setTelemetryEnabled(true);

      expect(entityService.createEntity).toHaveBeenCalledWith(
        'Setting',
        expect.objectContaining({
          key: 'telemetry_enabled',
          value: true,
          category: 'privacy',
        })
      );
    });

    it('should update existing setting when one already exists', async () => {
      entityService = createMockEntityService(ENABLED_SETTING);
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await service.setTelemetryEnabled(false);

      expect(entityService.updateEntity).toHaveBeenCalledWith(
        ENABLED_SETTING.id,
        expect.objectContaining({
          properties: expect.objectContaining({
            key: 'telemetry_enabled',
            value: false,
          }),
        })
      );
    });
  });

  // =========================================================================
  // Audit logging
  // =========================================================================
  describe('audit logging', () => {
    it('should log consent_change event when enabling', async () => {
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await service.setTelemetryEnabled(true);

      expect(auditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        expect.stringContaining('enabled'),
        expect.objectContaining({ integration: 'telemetry' })
      );
    });

    it('should log consent_change event when disabling', async () => {
      const service = new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

      await service.setTelemetryEnabled(false);

      expect(auditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        expect.stringContaining('disabled'),
        expect.objectContaining({ integration: 'telemetry' })
      );
    });

    it('should not fail when auditLogService is not injected', async () => {
      const service = new TelemetryService(
        db,
        entityService,
        undefined, // no auditLogService
        postHogService,
        secureConfigService
      );

      const result = await service.setTelemetryEnabled(true);
      expect(result.success).toBe(true);
    });
  });

  // =========================================================================
  // Anonymous install id + lifecycle events (stats must be usable)
  // =========================================================================
  describe('analytics install id and lifecycle events', () => {
    const buildService = () =>
      new TelemetryService(
        db,
        entityService,
        auditLogService,
        postHogService,
        secureConfigService
      );

    it('mints a UUID install id on first opt-in, persists it and uses it as distinctId', async () => {
      await buildService().setTelemetryEnabled(true);

      const created = vi.mocked(entityService.createEntity).mock
        .calls[0][1] as {
        analytics_id: string;
      };
      expect(created.analytics_id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      );
      expect(postHogService.start).toHaveBeenCalledWith(
        'phc_test_key',
        'https://eu.i.posthog.com',
        { distinctId: created.analytics_id }
      );
    });

    it('captures telemetry_opted_in once on a real opt-in', async () => {
      entityService = createMockEntityService(DISABLED_SETTING);
      await buildService().setTelemetryEnabled(true);

      expect(postHogService.capture).toHaveBeenCalledWith('telemetry_opted_in');
    });

    it('reuses the stored install id and does not re-emit telemetry_opted_in when already enabled', async () => {
      entityService = createMockEntityService({
        ...ENABLED_SETTING,
        properties: {
          ...ENABLED_SETTING.properties,
          analytics_id: 'install-1',
        },
      });
      await buildService().setTelemetryEnabled(true);

      expect(postHogService.start).toHaveBeenCalledWith(
        'phc_test_key',
        'https://eu.i.posthog.com',
        { distinctId: 'install-1' }
      );
      expect(postHogService.capture).not.toHaveBeenCalled();
    });

    it('forgets the install id on opt-out', async () => {
      entityService = createMockEntityService({
        ...ENABLED_SETTING,
        properties: {
          ...ENABLED_SETTING.properties,
          analytics_id: 'install-1',
        },
      });
      await buildService().setTelemetryEnabled(false);

      const update = vi.mocked(entityService.updateEntity).mock.calls[0][1] as {
        properties: { analytics_id: string | null };
      };
      expect(update.properties.analytics_id).toBeNull();
    });

    it('captures app_launched with the stored id at boot', async () => {
      entityService = createMockEntityService({
        ...ENABLED_SETTING,
        properties: {
          ...ENABLED_SETTING.properties,
          analytics_id: 'install-1',
        },
      });
      await buildService().initialize();

      expect(postHogService.start).toHaveBeenCalledWith(
        'phc_test_key',
        'https://eu.i.posthog.com',
        { distinctId: 'install-1' }
      );
      expect(postHogService.capture).toHaveBeenCalledWith('app_launched');
      expect(entityService.updateEntity).not.toHaveBeenCalled();
    });

    it('backfills an install id at boot for installs that opted in before ids existed', async () => {
      entityService = createMockEntityService(ENABLED_SETTING);
      await buildService().initialize();

      const update = vi.mocked(entityService.updateEntity).mock.calls[0];
      const props = (update[1] as { properties: Record<string, unknown> })
        .properties;
      expect(update[0]).toBe('setting-telemetry-1');
      expect(props.analytics_id).toEqual(expect.any(String));
      // Backfill must keep the original consent timestamp.
      expect(props.opted_in_at).toBe('2026-01-01T00:00:00.000Z');
      expect(postHogService.start).toHaveBeenCalledWith(
        'phc_test_key',
        'https://eu.i.posthog.com',
        { distinctId: props.analytics_id }
      );
    });

    it('does not capture app_launched when PostHog fails to start', async () => {
      entityService = createMockEntityService(ENABLED_SETTING);
      vi.mocked(postHogService.start).mockResolvedValueOnce({
        success: false,
        error: 'boom',
      });
      await buildService().initialize();

      expect(postHogService.capture).not.toHaveBeenCalled();
    });

    it('discloses the install identifier in the data description', () => {
      const appInfo = buildService()
        .getTelemetryDataDescription()
        .categories.find((c) => c.name === 'app_info');
      expect(appInfo?.examples.join(' ')).toContain('installation identifier');
    });
  });
});
