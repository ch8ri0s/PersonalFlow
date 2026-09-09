/**
 * Privacy IPC Handlers Unit Tests
 * Story 6-4: Manage Consent Per Integration
 * Story 6-5: View Integration Data Access Descriptions
 * Story 6-6: View Audit Log
 * Story 6-11: No Third-Party Data Transmission
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerPrivacyHandlers } from '../../../src/electron/handlers/migrated/privacyHandlers';
import type { Services } from '../../../src/types/serviceManager';
import { ConsentService } from '../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('Privacy IPC Handlers', () => {
  let mockFactory: any;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;
  // The exact instances injected on the services bag — assertions target these
  // so a regression to a handler-local `new ConsentService(...)` fails loudly.
  let injectedConsentService: ConsentService;
  let injectedAuditLogService: AuditLogService;

  beforeEach(() => {
    ({ factory: mockFactory, registeredHandlers } = makeMockFactory());

    const db = {
      isConnected: vi.fn().mockReturnValue(true),
    };
    const kgEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'consent_1', type: 'Consent', properties: {} },
      }),
      updateEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'consent_1', type: 'Consent', properties: {} },
      }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [], total: 0, limit: 50, offset: 0 },
      }),
    };
    const auditLogService = new AuditLogService(
      db as never,
      kgEntityService as never
    );
    const consentService = new ConsentService(
      db as never,
      kgEntityService as never,
      auditLogService
    );

    injectedConsentService = consentService;
    injectedAuditLogService = auditLogService;

    mockServices = {
      db,
      kgEntityService,
      consentService,
      auditLogService,
      secureConfigService: null,
    } as any;

    registerPrivacyHandlers(mockFactory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(mockFactory, [
        'kg:privacy:getConsents',
        'kg:privacy:grantConsent',
        'kg:privacy:revokeConsent',
        'kg:privacy:getConsent',
        'kg:privacy:getConsentHistory',
        'kg:privacy:hasConsent',
        'kg:privacy:getIntegrationManifest',
        'kg:privacy:getIntegrationManifests',
        'kg:privacy:getAuditLog',
        'kg:privacy:exportAuditLog',
        'kg:privacy:getTelemetryStatus',
        'kg:privacy:setTelemetryEnabled',
        'kg:privacy:getTelemetryDataDescription',
        'kg:privacy:getNetworkAllowlist',
        'kg:privacy:verifyRequest',
      ]);
    });
  });

  describe('Handler Execution', () => {
    it('should call getAllConsents on getConsents handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getConsents');

      // Mock the queryEntities to return data for all 3 integrations
      const mockEntity = mockServices.kgEntityService as any;
      mockEntity.queryEntities
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [], total: 0, limit: 50, offset: 0 },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [], total: 0, limit: 50, offset: 0 },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [], total: 0, limit: 50, offset: 0 },
        });

      const result = await handler.handler({});
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(6);
    });

    it('should call grantConsent on the INJECTED ConsentService instance', async () => {
      const grantSpy = vi.spyOn(injectedConsentService, 'grantConsent');
      const handler = registeredHandlers.get('kg:privacy:grantConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
        scopes: ['read_emails'],
      });

      expect(result.success).toBe(true);
      expect(result.data.granted).toBe(true);
      // Pins the instance, not just the derived value: a handler-local
      // `new ConsentService(...)` would leave this spy uncalled.
      expect(grantSpy).toHaveBeenCalledWith(
        'gmail',
        ['read_emails'],
        undefined
      );
    });

    it('should call revokeConsent on the INJECTED ConsentService instance', async () => {
      const revokeSpy = vi.spyOn(injectedConsentService, 'revokeConsent');
      const handler = registeredHandlers.get('kg:privacy:revokeConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(result.data.granted).toBe(false);
      expect(revokeSpy).toHaveBeenCalledWith('gmail');
    });

    it('should call getConsent on getConsent handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('gmail');
    });

    it('should call getConsentHistory on getConsentHistory handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getConsentHistory');

      const result = await handler.handler({
        integration_type: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should call hasConsent on hasConsent handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:hasConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });
  });

  describe('Host privacy services are required (fail-closed)', () => {
    it('throws when consentService is not injected', async () => {
      const { factory, registeredHandlers: handlers } = makeMockFactory();
      registerPrivacyHandlers(factory, {
        ...mockServices,
        consentService: null,
      } as any);

      const handler = handlers.get('kg:privacy:getConsents');

      await expect(handler!.handler({})).rejects.toThrow(
        'ConsentService not available: must be injected from composition root'
      );
    });

    it('throws when auditLogService is not injected', async () => {
      const { factory, registeredHandlers: handlers } = makeMockFactory();
      registerPrivacyHandlers(factory, {
        ...mockServices,
        auditLogService: null,
      } as any);

      const handler = handlers.get('kg:privacy:getAuditLog');

      await expect(handler!.handler({})).rejects.toThrow(
        'AuditLogService not available: must be injected from composition root'
      );
    });
  });

  describe('Integration Manifest Handlers (Story 6-5)', () => {
    it('should return manifest for gmail', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      const result = await handler.handler({ integration_type: 'gmail' });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('gmail');
      expect(result.data.accessed_data).toBeDefined();
      expect(result.data.not_accessed_data).toBeDefined();
      expect(result.data.sync_direction).toBe('read_only');
    });

    it('should return manifest for mac_contacts', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      const result = await handler.handler({
        integration_type: 'mac_contacts',
      });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('mac_contacts');
      expect(result.data.sync_direction).toBe('read_write');
    });

    it('should return manifest for linkedin', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      const result = await handler.handler({ integration_type: 'linkedin' });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('linkedin');
    });

    it('should return error for unknown integration type', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      const result = await handler.handler({
        integration_type: 'unknown' as any,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Unknown integration type');
    });

    it('should return all manifests', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifests'
      );
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(4);
      const types = result.data.map((m: any) => m.integration_type);
      expect(types).toContain('gmail');
      expect(types).toContain('mac_contacts');
      expect(types).toContain('linkedin');
      expect(types).toContain('mcp');
    });
  });

  describe('Audit Log Handlers (Story 6-6)', () => {
    it('should return audit log entries on getAuditLog handler', async () => {
      const getAuditLogSpy = vi.spyOn(injectedAuditLogService, 'getAuditLog');
      const handler = registeredHandlers.get('kg:privacy:getAuditLog');

      // Mock entity service for audit log queries
      const mockEntity = mockServices.kgEntityService as any;
      mockEntity.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [], total: 0, limit: 51, offset: 0 },
      });
      mockEntity.countEntities = vi.fn().mockResolvedValueOnce({
        success: true,
        data: 0,
      });

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data.entries).toEqual([]);
      expect(result.data.total).toBe(0);
      // Pins the injected AuditLogService instance (no handler-local `new`).
      expect(getAuditLogSpy).toHaveBeenCalledWith(undefined, undefined);
    });

    it('should pass filters to getAuditLog handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getAuditLog');

      const mockEntity = mockServices.kgEntityService as any;
      mockEntity.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [], total: 0, limit: 51, offset: 0 },
      });
      mockEntity.countEntities = vi.fn().mockResolvedValueOnce({
        success: true,
        data: 0,
      });

      const result = await handler.handler({
        filters: { event_type: 'import' },
        pagination: { limit: 10, offset: 0 },
      });

      expect(result.success).toBe(true);
    });

    it('should export audit log as JSON on exportAuditLog handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:exportAuditLog');

      const mockEntity = mockServices.kgEntityService as any;
      mockEntity.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [], total: 0, limit: 10001, offset: 0 },
      });
      mockEntity.countEntities = vi.fn().mockResolvedValueOnce({
        success: true,
        data: 0,
      });

      const result = await handler.handler({ format: 'json' });

      expect(result.success).toBe(true);
      expect(result.data).toBe('[]');
    });
  });

  describe('Network Allowlist Handlers (Story 6-11)', () => {
    it('should return allowed domains on getNetworkAllowlist handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getNetworkAllowlist');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
      expect(result.data.length).toBeGreaterThan(0);
    });

    it('should return frozen allowlist data', async () => {
      const handler = registeredHandlers.get('kg:privacy:getNetworkAllowlist');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(Object.isFrozen(result.data)).toBe(true);
    });

    it('should verify allowed URLs on verifyRequest handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:verifyRequest');
      const result = await handler.handler({
        url: 'https://gmail.googleapis.com/api',
      });

      expect(result.success).toBe(true);
      expect(result.data.url).toBe('https://gmail.googleapis.com/api');
      expect(result.data.allowed).toBe(true);
    });

    it('should reject blocked URLs on verifyRequest handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:verifyRequest');
      const result = await handler.handler({
        url: 'https://evil.example.com/steal',
      });

      expect(result.success).toBe(true);
      expect(result.data.allowed).toBe(false);
    });
  });
});
