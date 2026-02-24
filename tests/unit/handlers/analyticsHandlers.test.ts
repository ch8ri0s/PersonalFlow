/**
 * Analytics IPC Handlers Unit Tests
 * PRIVACY CRITICAL - Tests consent enforcement and privacy compliance
 *
 * This test suite ensures GDPR/CCPA compliance for analytics handlers:
 * - Consent enforcement (GDPR Article 7, CCPA 1798.120)
 * - Privacy settings integration
 * - Event tracking validation
 * - Data anonymization
 * - Error handling
 *
 * Target Coverage: 90%+ (regulatory compliance requirement)
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerAnalyticsHandlers } from '../../../src/electron/handlers/migrated/analyticsHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('Analytics IPC Handlers - PRIVACY CRITICAL', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create comprehensive mock services
    mockServices = {
      postHogAnalyticsService: {
        trackEvent: vi.fn().mockResolvedValue({ success: true }),
        trackPageView: vi.fn().mockResolvedValue({ success: true }),
        flush: vi.fn().mockResolvedValue({ success: true }),
      },
      opikService: {
        flush: vi.fn().mockResolvedValue({ success: true }),
      },
      kgEntityService: {
        queryEntities: vi.fn(),
        createEntity: vi.fn(),
        updateEntity: vi.fn(),
      },
      kgSettingsService: {
        set: vi.fn().mockResolvedValue({ success: true }),
        get: vi.fn().mockResolvedValue({ success: true }),
      },
      kgUserService: {
        getCurrent: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'user-123' },
        }),
      },
    } as any;

    // Register handlers
    registerAnalyticsHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 6 analytics handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(6);
    });

    it('should register analytics:getStatus handler', () => {
      expect(registeredHandlers.has('analytics:getStatus')).toBe(true);
      const handler = registeredHandlers.get('analytics:getStatus');
      expect(handler.rateLimit).toEqual({
        maxRequests: 200,
        windowMs: 60000,
      });
    });

    it('should register analytics:page handler', () => {
      expect(registeredHandlers.has('analytics:page')).toBe(true);
      const handler = registeredHandlers.get('analytics:page');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register analytics:track handler', () => {
      expect(registeredHandlers.has('analytics:track')).toBe(true);
      const handler = registeredHandlers.get('analytics:track');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register analytics:requestConsent handler', () => {
      expect(registeredHandlers.has('analytics:requestConsent')).toBe(true);
      const handler = registeredHandlers.get('analytics:requestConsent');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });

    it('should register analytics:setConsent handler', () => {
      expect(registeredHandlers.has('analytics:setConsent')).toBe(true);
      const handler = registeredHandlers.get('analytics:setConsent');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });

    it('should register analytics:flush handler', () => {
      expect(registeredHandlers.has('analytics:flush')).toBe(true);
      const handler = registeredHandlers.get('analytics:flush');
      expect(handler.rateLimit).toEqual({
        maxRequests: 5,
        windowMs: 60000,
      });
    });
  });

  describe('PRIVACY: Consent Enforcement', () => {
    describe('analytics:getStatus', () => {
      it('should return disabled status when service not available', async () => {
        mockServices.postHogAnalyticsService = undefined;

        const handler = registeredHandlers.get('analytics:getStatus');
        const result = await handler.handler();

        expect(result.success).toBe(true);
        expect(result.data.enabled).toBe(false);
        expect(result.data.hasConsent).toBe(false);
        expect(result.data.reason).toBe('Service not available');
      });

      it('should check consent status for PostHog and Opik', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValueOnce({ success: true, data: [] }) // posthog_analytics
          .mockResolvedValueOnce({ success: true, data: [] }); // opik_observability

        const handler = registeredHandlers.get('analytics:getStatus');
        const result = await handler.handler();

        expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith({
          type: 'Consent',
          properties: { consent_type: 'posthog_analytics', granted: true },
        });
        expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith({
          type: 'Consent',
          properties: { consent_type: 'opik_observability', granted: true },
        });
        expect(result.data.hasConsent).toBe(false);
      });

      it('should return consent granted when any consent type is granted', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValueOnce({
            success: true,
            data: [{ id: 'consent-1', properties: { granted: true } }],
          })
          .mockResolvedValueOnce({ success: true, data: [] });

        const handler = registeredHandlers.get('analytics:getStatus');
        const result = await handler.handler();

        expect(result.data.hasConsent).toBe(true);
        expect(result.data.userId).toBe('user-123');
      });

      it('should not expose userId when consent is not granted', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });

        const handler = registeredHandlers.get('analytics:getStatus');
        const result = await handler.handler();

        expect(result.data.hasConsent).toBe(false);
        expect(result.data.userId).toBeNull();
      });

      it('should handle entityService errors gracefully', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockRejectedValue(new Error('Database error'));

        const handler = registeredHandlers.get('analytics:getStatus');
        const result = await handler.handler();

        expect(result.data.hasConsent).toBe(false);
      });
    });

    describe('analytics:page - Consent Blocking', () => {
      it('should block page tracking when service not available', async () => {
        mockServices.postHogAnalyticsService = undefined;

        const handler = registeredHandlers.get('analytics:page');
        const result = await handler.handler({
          page: '/dashboard',
          properties: { section: 'contacts' },
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(false);
        expect(result.data.reason).toBe('Service not available');
      });

      it('should block page tracking without consent', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });

        const handler = registeredHandlers.get('analytics:page');
        const result = await handler.handler({
          page: '/dashboard',
          properties: { section: 'contacts' },
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(false);
        expect(result.data.reason).toBe('No consent');
        expect(mockServices.postHogAnalyticsService!.trackPageView).not.toHaveBeenCalled();
      });

      it('should track page view with consent', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1', properties: { granted: true } }],
        });

        const handler = registeredHandlers.get('analytics:page');
        const result = await handler.handler({
          page: '/dashboard',
          properties: { section: 'contacts' },
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(true);
        expect(result.data.page).toBe('/dashboard');
        expect(mockServices.postHogAnalyticsService!.trackPageView).toHaveBeenCalledWith(
          'user-123',
          '/dashboard',
          { section: 'contacts' }
        );
      });

      it('should handle missing userId gracefully', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1' }],
        });
        mockServices.kgUserService!.getCurrent = vi.fn().mockResolvedValue({
          success: true,
          data: null,
        });

        const handler = registeredHandlers.get('analytics:page');
        const result = await handler.handler({
          page: '/dashboard',
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(false);
        expect(result.data.reason).toBe('No user ID');
      });

      it('should handle getUserId errors', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1' }],
        });
        mockServices.kgUserService!.getCurrent = vi
          .fn()
          .mockRejectedValue(new Error('User service error'));

        const handler = registeredHandlers.get('analytics:page');
        const result = await handler.handler({
          page: '/dashboard',
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(false);
      });
    });

    describe('analytics:track - Consent Blocking', () => {
      it('should block event tracking when service not available', async () => {
        mockServices.postHogAnalyticsService = undefined;

        const handler = registeredHandlers.get('analytics:track');
        const result = await handler.handler({
          event: 'contact_created',
          properties: { source: 'manual' },
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(false);
        expect(result.data.reason).toBe('Service not available');
      });

      it('should block event tracking without consent - GDPR compliance', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });

        const handler = registeredHandlers.get('analytics:track');
        const result = await handler.handler({
          event: 'contact_created',
          properties: { source: 'manual' },
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(false);
        expect(result.data.reason).toBe('No consent');
        expect(mockServices.postHogAnalyticsService!.trackEvent).not.toHaveBeenCalled();
      });

      it('should track event with consent granted', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1', properties: { granted: true } }],
        });

        const handler = registeredHandlers.get('analytics:track');
        const result = await handler.handler({
          event: 'contact_created',
          properties: { source: 'manual' },
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(true);
        expect(result.data.event).toBe('contact_created');
        expect(mockServices.postHogAnalyticsService!.trackEvent).toHaveBeenCalledWith(
          'user-123',
          'contact_created',
          { source: 'manual' }
        );
      });

      it('should track event without properties', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1' }],
        });

        const handler = registeredHandlers.get('analytics:track');
        const result = await handler.handler({
          event: 'app_opened',
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(true);
        expect(mockServices.postHogAnalyticsService!.trackEvent).toHaveBeenCalledWith(
          'user-123',
          'app_opened',
          undefined
        );
      });

      it('should handle missing userId gracefully', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1' }],
        });
        mockServices.kgUserService!.getCurrent = vi.fn().mockResolvedValue({
          success: false,
        });

        const handler = registeredHandlers.get('analytics:track');
        const result = await handler.handler({
          event: 'test_event',
        });

        expect(result.success).toBe(true);
        expect(result.data.tracked).toBe(false);
        expect(result.data.reason).toBe('No user ID');
      });
    });
  });

  describe('PRIVACY: Consent Management', () => {
    describe('analytics:requestConsent', () => {
      it('should grant PostHog consent when analytics enabled', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:requestConsent');
        const result = await handler.handler({
          analyticsEnabled: true,
          allowErrorReporting: false,
          allowUsageMetrics: false,
        });

        expect(result.success).toBe(true);
        expect(result.data.analyticsEnabled).toBe(true);
        expect(result.data.timestamp).toBeDefined();

        // Should create PostHog consent
        expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'Consent',
            data: expect.objectContaining({
              consent_type: 'posthog_analytics',
              granted: true,
            }),
          })
        );
      });

      it('should grant Opik consent when error reporting enabled', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:requestConsent');
        await handler.handler({
          analyticsEnabled: false,
          allowErrorReporting: true,
          allowUsageMetrics: false,
        });

        // Should create Opik consent
        expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'Consent',
            data: expect.objectContaining({
              consent_type: 'opik_observability',
              granted: true,
            }),
          })
        );
      });

      it('should revoke PostHog consent when analytics disabled', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:requestConsent');
        await handler.handler({
          analyticsEnabled: false,
          allowErrorReporting: false,
          allowUsageMetrics: false,
        });

        // Should create PostHog consent with granted=false
        expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'Consent',
            data: expect.objectContaining({
              consent_type: 'posthog_analytics',
              granted: false,
            }),
          })
        );
      });

      it('should update existing consent entity', async () => {
        const existingConsent = {
          id: 'existing-consent-1',
          properties: { consent_type: 'posthog_analytics', granted: false },
        };
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [existingConsent],
        });
        mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
          success: true,
        });

        const handler = registeredHandlers.get('analytics:requestConsent');
        await handler.handler({
          analyticsEnabled: true,
          allowErrorReporting: false,
          allowUsageMetrics: false,
        });

        // Should update existing consent
        expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith({
          id: 'existing-consent-1',
          data: expect.objectContaining({
            granted: true,
            granted_at: expect.any(Date),
          }),
        });
      });

      it('should store detailed consent preferences', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:requestConsent');
        await handler.handler({
          analyticsEnabled: true,
          allowErrorReporting: true,
          allowUsageMetrics: true,
        });

        // Should store detailed consent
        expect(mockServices.kgSettingsService!.set).toHaveBeenCalledWith(
          'analytics_consent_details',
          expect.objectContaining({
            analyticsEnabled: true,
            allowErrorReporting: true,
            allowUsageMetrics: true,
            timestamp: expect.any(String),
          })
        );
      });

      it('should handle partial consent - usage metrics only', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:requestConsent');
        await handler.handler({
          analyticsEnabled: false,
          allowErrorReporting: false,
          allowUsageMetrics: true,
        });

        // Should grant PostHog consent for usage metrics
        expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'Consent',
            data: expect.objectContaining({
              consent_type: 'posthog_analytics',
              granted: true,
            }),
          })
        );
      });
    });

    describe('analytics:setConsent', () => {
      it('should grant consent for all analytics services', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:setConsent');
        const result = await handler.handler({ consent: true });

        expect(result.success).toBe(true);
        expect(result.data.consent).toBe(true);
        expect(result.data.timestamp).toBeDefined();
        expect(result.data.consentTypes).toEqual(['posthog_analytics', 'opik_observability']);

        // Should create consent for both services
        expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledTimes(2);
      });

      it('should revoke consent for all analytics services', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:setConsent');
        const result = await handler.handler({ consent: false });

        expect(result.success).toBe(true);
        expect(result.data.consent).toBe(false);

        // Should create revoked consent for both services
        expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'Consent',
            data: expect.objectContaining({
              consent_type: 'posthog_analytics',
              granted: false,
            }),
          })
        );
      });

      it('should store legacy setting for backwards compatibility', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:setConsent');
        await handler.handler({ consent: true });

        expect(mockServices.kgSettingsService!.set).toHaveBeenCalledWith(
          'analytics_consent',
          true
        );
      });

      it('should flush pending events when revoking consent - GDPR Right to be Forgotten', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:setConsent');
        await handler.handler({ consent: false });

        expect(mockServices.postHogAnalyticsService!.flush).toHaveBeenCalled();
        expect(mockServices.opikService!.flush).toHaveBeenCalled();
      });

      it('should not flush events when granting consent', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });

        const handler = registeredHandlers.get('analytics:setConsent');
        await handler.handler({ consent: true });

        expect(mockServices.postHogAnalyticsService!.flush).not.toHaveBeenCalled();
        expect(mockServices.opikService!.flush).not.toHaveBeenCalled();
      });

      it('should propagate flush errors', async () => {
        mockServices.kgEntityService!.queryEntities = vi
          .fn()
          .mockResolvedValue({ success: true, data: [] });
        mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'consent-1' },
        });
        mockServices.postHogAnalyticsService!.flush = vi
          .fn()
          .mockRejectedValue(new Error('Flush failed'));

        const handler = registeredHandlers.get('analytics:setConsent');

        // Flush errors should propagate (not caught by handler)
        await expect(handler.handler({ consent: false })).rejects.toThrow('Flush failed');
      });
    });
  });

  describe('Event Tracking Functionality', () => {
    describe('analytics:page', () => {
      it('should track page view with all properties', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1' }],
        });

        const handler = registeredHandlers.get('analytics:page');
        await handler.handler({
          page: '/contacts/detail/123',
          properties: {
            section: 'contacts',
            action: 'view_detail',
            contactId: '123',
          },
        });

        expect(mockServices.postHogAnalyticsService!.trackPageView).toHaveBeenCalledWith(
          'user-123',
          '/contacts/detail/123',
          {
            section: 'contacts',
            action: 'view_detail',
            contactId: '123',
          }
        );
      });

      it('should handle trackPageView service errors', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1' }],
        });
        mockServices.postHogAnalyticsService!.trackPageView = vi
          .fn()
          .mockRejectedValue(new Error('Network error'));

        const handler = registeredHandlers.get('analytics:page');

        await expect(
          handler.handler({
            page: '/dashboard',
          })
        ).rejects.toThrow('Network error');
      });
    });

    describe('analytics:track', () => {
      it('should track event with custom properties', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1' }],
        });

        const handler = registeredHandlers.get('analytics:track');
        await handler.handler({
          event: 'contact_merged',
          properties: {
            source_id: 'contact-1',
            target_id: 'contact-2',
            method: 'manual',
          },
        });

        expect(mockServices.postHogAnalyticsService!.trackEvent).toHaveBeenCalledWith(
          'user-123',
          'contact_merged',
          {
            source_id: 'contact-1',
            target_id: 'contact-2',
            method: 'manual',
          }
        );
      });

      it('should handle trackEvent service errors', async () => {
        mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
          success: true,
          data: [{ id: 'consent-1' }],
        });
        mockServices.postHogAnalyticsService!.trackEvent = vi
          .fn()
          .mockRejectedValue(new Error('API error'));

        const handler = registeredHandlers.get('analytics:track');

        await expect(
          handler.handler({
            event: 'test_event',
          })
        ).rejects.toThrow('API error');
      });
    });
  });

  describe('Utility Operations', () => {
    describe('analytics:flush', () => {
      it('should flush pending events', async () => {
        const handler = registeredHandlers.get('analytics:flush');
        const result = await handler.handler();

        expect(result.success).toBe(true);
        expect(result.data.flushed).toBe(true);
        expect(mockServices.postHogAnalyticsService!.flush).toHaveBeenCalled();
      });

      it('should handle missing flush method', async () => {
        mockServices.postHogAnalyticsService = {
          trackEvent: vi.fn(),
          trackPageView: vi.fn(),
          // No flush method
        } as any;

        const handler = registeredHandlers.get('analytics:flush');
        const result = await handler.handler();

        expect(result.success).toBe(true);
        expect(result.data.flushed).toBe(false);
        expect(result.data.reason).toBe('Service not available');
      });

      it('should handle service not available', async () => {
        mockServices.postHogAnalyticsService = undefined;

        const handler = registeredHandlers.get('analytics:flush');
        const result = await handler.handler();

        expect(result.success).toBe(true);
        expect(result.data.flushed).toBe(false);
        expect(result.data.reason).toBe('Service not available');
      });

      it('should handle flush errors', async () => {
        mockServices.postHogAnalyticsService!.flush = vi
          .fn()
          .mockRejectedValue(new Error('Flush failed'));

        const handler = registeredHandlers.get('analytics:flush');

        await expect(handler.handler()).rejects.toThrow('Flush failed');
      });
    });
  });

  describe('Error Handling', () => {
    it('should handle entityService queryEntities errors', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockRejectedValue(new Error('Database error'));

      const handler = registeredHandlers.get('analytics:track');
      const result = await handler.handler({
        event: 'test_event',
      });

      // Should fail gracefully with no consent
      expect(result.data.tracked).toBe(false);
      expect(result.data.reason).toBe('No consent');
    });

    it('should handle entityService createEntity errors in consent management', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });
      mockServices.kgEntityService!.createEntity = vi
        .fn()
        .mockRejectedValue(new Error('Create failed'));

      const handler = registeredHandlers.get('analytics:setConsent');

      await expect(handler.handler({ consent: true })).rejects.toThrow('Create failed');
    });

    it('should handle entityService updateEntity errors in consent management', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'consent-1', properties: { consent_type: 'posthog_analytics' } }],
      });
      mockServices.kgEntityService!.updateEntity = vi
        .fn()
        .mockRejectedValue(new Error('Update failed'));

      const handler = registeredHandlers.get('analytics:requestConsent');

      await expect(
        handler.handler({
          analyticsEnabled: true,
          allowErrorReporting: false,
          allowUsageMetrics: false,
        })
      ).rejects.toThrow('Update failed');
    });

    it('should handle settingsService errors', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });
      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'consent-1' },
      });
      mockServices.kgSettingsService!.set = vi
        .fn()
        .mockRejectedValue(new Error('Settings error'));

      const handler = registeredHandlers.get('analytics:setConsent');

      await expect(handler.handler({ consent: true })).rejects.toThrow('Settings error');
    });

    it('should handle missing kgEntityService', async () => {
      mockServices.kgEntityService = undefined;

      const handler = registeredHandlers.get('analytics:getStatus');
      const result = await handler.handler();

      expect(result.data.hasConsent).toBe(false);
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have highest rate limits for status checks', () => {
      const statusHandler = registeredHandlers.get('analytics:getStatus');
      expect(statusHandler.rateLimit.maxRequests).toBe(200);
    });

    it('should have moderate rate limits for tracking operations', () => {
      const pageHandler = registeredHandlers.get('analytics:page');
      const trackHandler = registeredHandlers.get('analytics:track');

      expect(pageHandler.rateLimit.maxRequests).toBe(100);
      expect(trackHandler.rateLimit.maxRequests).toBe(100);
    });

    it('should have strict rate limits for consent operations', () => {
      const requestConsentHandler = registeredHandlers.get('analytics:requestConsent');
      const setConsentHandler = registeredHandlers.get('analytics:setConsent');

      expect(requestConsentHandler.rateLimit.maxRequests).toBe(10);
      expect(setConsentHandler.rateLimit.maxRequests).toBe(10);
    });

    it('should have strictest rate limits for flush operations', () => {
      const flushHandler = registeredHandlers.get('analytics:flush');
      expect(flushHandler.rateLimit.maxRequests).toBe(5);
    });

    it('should use consistent time windows', () => {
      const configs = Array.from(registeredHandlers.values());
      const windows = configs.map((c) => c.rateLimit.windowMs);

      // All should use 60 second windows
      expect(windows.every((w) => w === 60000)).toBe(true);
    });
  });

  describe('Validation Integration', () => {
    it('should have Zod schema for each handler', () => {
      const channels = [
        'analytics:getStatus',
        'analytics:page',
        'analytics:track',
        'analytics:requestConsent',
        'analytics:setConsent',
        'analytics:flush',
      ];

      channels.forEach((channel) => {
        const config = registeredHandlers.get(channel);
        expect(config.schema).toBeDefined();
        expect(config.schema).toHaveProperty('parse');
      });
    });
  });

  describe('PRIVACY COMPLIANCE: Audit Trail', () => {
    it('should document consent granted with timestamp', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });
      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'consent-1' },
      });

      const beforeTimestamp = new Date();
      const handler = registeredHandlers.get('analytics:setConsent');
      const result = await handler.handler({ consent: true });
      const afterTimestamp = new Date();

      const resultTimestamp = new Date(result.data.timestamp);
      expect(resultTimestamp.getTime()).toBeGreaterThanOrEqual(beforeTimestamp.getTime());
      expect(resultTimestamp.getTime()).toBeLessThanOrEqual(afterTimestamp.getTime());
    });

    it('should create audit trail for consent changes', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });
      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'consent-1' },
      });

      const handler = registeredHandlers.get('analytics:requestConsent');
      await handler.handler({
        analyticsEnabled: true,
        allowErrorReporting: true,
        allowUsageMetrics: true,
      });

      // Should create consent entities with audit fields
      expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'Consent',
          data: expect.objectContaining({
            consent_type: 'posthog_analytics',
            granted: true,
            granted_at: expect.any(Date),
            revocable: true,
            auto_granted: false,
            privacy_settings_linked: true,
          }),
        })
      );
    });

    it('should record revocation reason when consent is revoked', async () => {
      const existingConsent = {
        id: 'existing-consent-1',
        properties: { consent_type: 'posthog_analytics', granted: true, granted_at: new Date() },
      };
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: [existingConsent],
      });
      mockServices.kgEntityService!.updateEntity = vi.fn().mockResolvedValue({
        success: true,
      });

      const handler = registeredHandlers.get('analytics:requestConsent');
      await handler.handler({
        analyticsEnabled: false,
        allowErrorReporting: false,
        allowUsageMetrics: false,
      });

      // Should update with revocation reason
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith({
        id: 'existing-consent-1',
        data: expect.objectContaining({
          granted: false,
          revoked_at: expect.any(Date),
          revoked_reason: 'User disabled analytics in privacy settings',
        }),
      });
    });
  });
});
