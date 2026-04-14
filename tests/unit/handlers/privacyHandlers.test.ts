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

  beforeEach(() => {
    registeredHandlers = new Map();

    mockFactory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
      getMetrics: vi.fn().mockReturnValue({ totalHandlers: 0 }),
    };

    mockServices = {
      db: {
        isConnected: vi.fn().mockReturnValue(true),
      },
      kgEntityService: {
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
      },
    } as any;

    registerPrivacyHandlers(mockFactory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 15 privacy handlers', () => {
      expect(mockFactory.register).toHaveBeenCalledTimes(15);
    });

    it('should register kg:privacy:getConsents handler', () => {
      expect(registeredHandlers.has('kg:privacy:getConsents')).toBe(true);
    });

    it('should register kg:privacy:grantConsent handler', () => {
      expect(registeredHandlers.has('kg:privacy:grantConsent')).toBe(true);
    });

    it('should register kg:privacy:revokeConsent handler', () => {
      expect(registeredHandlers.has('kg:privacy:revokeConsent')).toBe(true);
    });

    it('should register kg:privacy:getConsent handler', () => {
      expect(registeredHandlers.has('kg:privacy:getConsent')).toBe(true);
    });

    it('should register kg:privacy:getConsentHistory handler', () => {
      expect(registeredHandlers.has('kg:privacy:getConsentHistory')).toBe(true);
    });

    it('should register kg:privacy:hasConsent handler', () => {
      expect(registeredHandlers.has('kg:privacy:hasConsent')).toBe(true);
    });

    it('should register kg:privacy:getIntegrationManifest handler', () => {
      expect(registeredHandlers.has('kg:privacy:getIntegrationManifest')).toBe(
        true
      );
    });

    it('should register kg:privacy:getIntegrationManifests handler', () => {
      expect(registeredHandlers.has('kg:privacy:getIntegrationManifests')).toBe(
        true
      );
    });

    it('should register kg:privacy:getAuditLog handler', () => {
      expect(registeredHandlers.has('kg:privacy:getAuditLog')).toBe(true);
    });

    it('should register kg:privacy:exportAuditLog handler', () => {
      expect(registeredHandlers.has('kg:privacy:exportAuditLog')).toBe(true);
    });

    it('should register kg:privacy:getTelemetryStatus handler', () => {
      expect(registeredHandlers.has('kg:privacy:getTelemetryStatus')).toBe(
        true
      );
    });

    it('should register kg:privacy:setTelemetryEnabled handler', () => {
      expect(registeredHandlers.has('kg:privacy:setTelemetryEnabled')).toBe(
        true
      );
    });

    it('should register kg:privacy:getTelemetryDataDescription handler', () => {
      expect(
        registeredHandlers.has('kg:privacy:getTelemetryDataDescription')
      ).toBe(true);
    });

    it('should register kg:privacy:getNetworkAllowlist handler', () => {
      expect(registeredHandlers.has('kg:privacy:getNetworkAllowlist')).toBe(
        true
      );
    });

    it('should register kg:privacy:verifyRequest handler', () => {
      expect(registeredHandlers.has('kg:privacy:verifyRequest')).toBe(true);
    });
  });

  describe('Handler Rate Limits', () => {
    it('should rate-limit grantConsent at 20 req/min', () => {
      const handler = registeredHandlers.get('kg:privacy:grantConsent');
      expect(handler.rateLimit).toEqual({ maxRequests: 20, windowMs: 60000 });
    });

    it('should rate-limit revokeConsent at 20 req/min', () => {
      const handler = registeredHandlers.get('kg:privacy:revokeConsent');
      expect(handler.rateLimit).toEqual({ maxRequests: 20, windowMs: 60000 });
    });

    it('should rate-limit getConsents at 100 req/min', () => {
      const handler = registeredHandlers.get('kg:privacy:getConsents');
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should rate-limit hasConsent at 500 req/min for frequent checks', () => {
      const handler = registeredHandlers.get('kg:privacy:hasConsent');
      expect(handler.rateLimit).toEqual({ maxRequests: 500, windowMs: 60000 });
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

    it('should call grantConsent on grantConsent handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:grantConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
        scopes: ['read_emails'],
      });

      expect(result.success).toBe(true);
      expect(result.data.granted).toBe(true);
    });

    it('should call revokeConsent on revokeConsent handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:revokeConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(result.data.granted).toBe(false);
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

  describe('Zod Validation Schemas', () => {
    it('should have schema on grantConsent', () => {
      const handler = registeredHandlers.get('kg:privacy:grantConsent');
      expect(handler.schema).toBeDefined();
    });

    it('should have schema on revokeConsent', () => {
      const handler = registeredHandlers.get('kg:privacy:revokeConsent');
      expect(handler.schema).toBeDefined();
    });

    it('should have schema on getConsent', () => {
      const handler = registeredHandlers.get('kg:privacy:getConsent');
      expect(handler.schema).toBeDefined();
    });

    it('should have schema on getConsentHistory', () => {
      const handler = registeredHandlers.get('kg:privacy:getConsentHistory');
      expect(handler.schema).toBeDefined();
    });

    it('should have schema on getIntegrationManifest', () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      expect(handler.schema).toBeDefined();
    });

    it('should have schema on getAuditLog', () => {
      const handler = registeredHandlers.get('kg:privacy:getAuditLog');
      expect(handler.schema).toBeDefined();
    });

    it('should have schema on exportAuditLog', () => {
      const handler = registeredHandlers.get('kg:privacy:exportAuditLog');
      expect(handler.schema).toBeDefined();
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

    it('should rate-limit getAuditLog at 100 req/min', () => {
      const handler = registeredHandlers.get('kg:privacy:getAuditLog');
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should rate-limit exportAuditLog at 10 req/min', () => {
      const handler = registeredHandlers.get('kg:privacy:exportAuditLog');
      expect(handler.rateLimit).toEqual({ maxRequests: 10, windowMs: 60000 });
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

    it('should rate-limit getNetworkAllowlist at 200 req/min', () => {
      const handler = registeredHandlers.get('kg:privacy:getNetworkAllowlist');
      expect(handler.rateLimit).toEqual({ maxRequests: 200, windowMs: 60000 });
    });

    it('should rate-limit verifyRequest at 500 req/min', () => {
      const handler = registeredHandlers.get('kg:privacy:verifyRequest');
      expect(handler.rateLimit).toEqual({ maxRequests: 500, windowMs: 60000 });
    });
  });
});
