/**
 * Privacy IPC Handlers Unit Tests
 * Story 6-4: Manage Consent Per Integration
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
    it('should register all 6 privacy handlers', () => {
      expect(mockFactory.register).toHaveBeenCalledTimes(6);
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
        .mockResolvedValueOnce({ success: true, data: { entities: [], total: 0, limit: 50, offset: 0 } })
        .mockResolvedValueOnce({ success: true, data: { entities: [], total: 0, limit: 50, offset: 0 } })
        .mockResolvedValueOnce({ success: true, data: { entities: [], total: 0, limit: 50, offset: 0 } });

      const result = await handler.handler({});
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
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
  });
});
