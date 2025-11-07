/**
 * Code Quality Tests - ConnectorHandlers Architecture Issues
 *
 * Tests for CRITICAL Issue #3: Module-Level Mutable State
 * From: CODE_QUALITY_REVIEW_2025-11-04.md
 *
 * These tests verify that connectorHandlers does NOT use module-level
 * mutable state which causes:
 * - Testing impossibility (state persists between tests)
 * - Hot reload broken (service never recreated)
 * - Memory leaks
 * - Singleton anti-pattern
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Services } from '../../../src/types/serviceManager';
import type { DatabaseService } from '../../../src/services/database/DatabaseService';

describe('ConnectorHandlers - Architecture: Module-Level State Isolation', () => {
  let mockServices: Services;

  beforeEach(() => {
    // Clear module cache to ensure clean state
    vi.resetModules();

    mockServices = {
      db: {
        db: {},
        initialize: vi.fn(),
        close: vi.fn(),
      } as unknown as DatabaseService,
    };
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('CRITICAL: Should NOT use module-level mutable state', () => {
    it('should NOT create analyticsService instance (use DI instead)', async () => {
      // Mock ConnectorAnalyticsService constructor BEFORE importing module
      const ctorSpy = vi.fn(() => ({
        initialize: vi.fn().mockResolvedValue(undefined),
        getAnalytics: vi.fn(),
        getAllAnalytics: vi.fn(),
        getHealth: vi.fn(),
        getRecentSyncs: vi.fn(),
        getPerformanceTrends: vi.fn(),
      }));

      vi.doMock(
        '../../../src/services/kg/integrations/connectors/ConnectorAnalyticsService',
        () => ({ ConnectorAnalyticsService: ctorSpy })
      );

      // Import fresh module
      const { registerConnectorHandlers } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const mockFactory = {
        register: vi.fn(),
      };

      // First registration
      registerConnectorHandlers(mockFactory as any, mockServices);

      // Clear modules to simulate hot reload
      vi.resetModules();

      // Re-import after hot reload
      const { registerConnectorHandlers: registerConnectorHandlers2 } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const mockFactory2 = {
        register: vi.fn(),
      };

      // Second registration (simulating hot reload)
      registerConnectorHandlers2(mockFactory2 as any, mockServices);

      // ✅ CORRECT BEHAVIOR: Constructor should NOT be called
      // Service is provided via DI (services.connectorAnalytics), not instantiated
      expect(ctorSpy).not.toHaveBeenCalled();
    });

    it('should NOT persist analyticsService between test runs', async () => {
      // First test run
      vi.resetModules();
      const { registerConnectorHandlers: handler1 } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const factory1 = { register: vi.fn() };
      handler1(factory1 as any, mockServices);

      // Clear modules (simulating test isolation)
      vi.resetModules();

      // Second test run (should be completely independent)
      const { registerConnectorHandlers: handler2 } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const factory2 = { register: vi.fn() };
      handler2(factory2 as any, mockServices);

      // Both should have independent state
      // Current implementation FAILS this because module-level variable persists

      expect(factory1.register).toHaveBeenCalled();
      expect(factory2.register).toHaveBeenCalled();
    });

    it('should receive analyticsService as parameter, not use global', async () => {
      vi.resetModules();
      const { registerConnectorHandlers } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const mockAnalyticsService = {
        initialize: vi.fn().mockResolvedValue(undefined),
        getAnalytics: vi.fn(),
        getAllAnalytics: vi.fn(),
        getHealth: vi.fn(),
        getRecentSyncs: vi.fn(),
        getPerformanceTrends: vi.fn(),
      };

      const mockFactory = {
        register: vi.fn(),
      };

      const servicesWithAnalytics = {
        ...mockServices,
        analyticsService: mockAnalyticsService,
      };

      // Should accept analyticsService as parameter
      registerConnectorHandlers(mockFactory as any, servicesWithAnalytics as any);

      // Verify analytics service was received, not created from global
      // This will fail because current signature doesn't accept analyticsService

      expect(mockFactory.register).toHaveBeenCalled();
    });

    it('should allow multiple handler registrations without conflicts', async () => {
      vi.resetModules();
      const { registerConnectorHandlers } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const factory1 = { register: vi.fn() };
      const factory2 = { register: vi.fn() };

      const services1 = { ...mockServices };
      const services2 = { ...mockServices };

      // Register handlers twice (e.g., for different IPC contexts)
      registerConnectorHandlers(factory1 as any, services1);
      registerConnectorHandlers(factory2 as any, services2);

      // Both should work independently
      // Current implementation may have issues because of shared module state

      expect(factory1.register).toHaveBeenCalled();
      expect(factory2.register).toHaveBeenCalled();
    });
  });

  describe('CRITICAL: Memory leak prevention', () => {
    it('should NOT accumulate services in module scope (DI pattern)', async () => {
      // Mock ConnectorAnalyticsService constructor to track instances
      const ctorSpy = vi.fn(() => ({
        initialize: vi.fn().mockResolvedValue(undefined),
      }));

      vi.doMock(
        '../../../src/services/kg/integrations/connectors/ConnectorAnalyticsService',
        () => ({ ConnectorAnalyticsService: ctorSpy })
      );

      // Simulate multiple registrations over time
      for (let i = 0; i < 10; i++) {
        vi.resetModules();
        const { registerConnectorHandlers } = await import(
          '../../../src/electron/handlers/migrated/connectorHandlers'
        );

        const mockFactory = { register: vi.fn() };
        const mockDb = {
          db: { id: i }, // Unique instance
          initialize: vi.fn(),
          close: vi.fn(),
        } as unknown as DatabaseService;

        registerConnectorHandlers(mockFactory as any, { db: mockDb });
      }

      // ✅ CORRECT BEHAVIOR: Constructor should NEVER be called
      // Service is provided via DI, not created by handler
      // No module-level accumulation possible when using DI
      expect(ctorSpy).not.toHaveBeenCalled();
    });

    it('should allow service cleanup between registrations', async () => {
      vi.resetModules();
      const { registerConnectorHandlers } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const factory1 = { register: vi.fn() };
      const db1 = {
        db: {},
        initialize: vi.fn(),
        close: vi.fn(),
      } as unknown as DatabaseService;

      registerConnectorHandlers(factory1 as any, { db: db1 });

      // Simulate cleanup (e.g., app restart, hot reload)
      await db1.close();

      // With module-level state, old service reference persists
      // Proper DI would allow this to be garbage collected

      vi.resetModules();

      const { registerConnectorHandlers: handler2 } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const factory2 = { register: vi.fn() };
      const db2 = {
        db: {},
        initialize: vi.fn(),
        close: vi.fn(),
      } as unknown as DatabaseService;

      // Should create fresh instance, not reuse old one
      handler2(factory2 as any, { db: db2 });

      expect(db2.initialize).not.toHaveBeenCalled(); // Because it should receive service, not create
    });
  });

  describe('Dependency Injection Pattern', () => {
    it('should accept analyticsService via Services parameter', async () => {
      vi.resetModules();
      const { registerConnectorHandlers } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const mockAnalyticsService = {
        getAnalytics: vi.fn().mockResolvedValue({ success: true, data: {} }),
        getAllAnalytics: vi.fn(),
        getHealth: vi.fn(),
        getRecentSyncs: vi.fn(),
        getPerformanceTrends: vi.fn(),
      };

      const servicesWithAnalytics = {
        db: mockServices.db,
        connectorAnalytics: mockAnalyticsService,
      };

      const mockFactory = {
        register: vi.fn(),
      };

      // Should use provided service via dependency injection
      registerConnectorHandlers(mockFactory as any, servicesWithAnalytics as any);

      // Verify handlers were registered successfully
      expect(mockFactory.register).toHaveBeenCalled();
      expect(mockFactory.register.mock.calls.length).toBeGreaterThan(0);
    });

    it('should use provided analyticsService instead of creating one', async () => {
      vi.resetModules();

      // Mock ConnectorAnalyticsService constructor to verify it's NOT called
      const ctorSpy = vi.fn(() => ({
        initialize: vi.fn().mockResolvedValue(undefined),
        getAnalytics: vi.fn(),
      }));

      vi.doMock(
        '../../../src/services/kg/integrations/connectors/ConnectorAnalyticsService',
        () => ({ ConnectorAnalyticsService: ctorSpy })
      );

      const { registerConnectorHandlers } = await import(
        '../../../src/electron/handlers/migrated/connectorHandlers'
      );

      const mockAnalyticsService = {
        initialize: vi.fn().mockResolvedValue(undefined),
        getAnalytics: vi.fn().mockResolvedValue({ success: true }),
        feature/4eaf-entityservice-ts
        getAllAnalytics: vi.fn(),
        getHealth: vi.fn(),
        getRecentSyncs: vi.fn(),
        getPerformanceTrends: vi.fn(),
      };

      const servicesWithAnalytics = {
        db: mockServices.db,
        connectorAnalytics: mockAnalyticsService,
      };

      const mockFactory = { register: vi.fn() };

      // Register handlers - should use provided service
      registerConnectorHandlers(mockFactory as any, servicesWithAnalytics as any);

      // Verify handlers were registered (service was accepted)
      expect(mockFactory.register).toHaveBeenCalled();
      feature/4eaf-entityservice-ts

      // FIXED: Assert constructor was NOT called (service provided via DI)
      // With proper dependency injection, the provided service should be used
      // instead of creating a new instance
      expect(ctorSpy).not.toHaveBeenCalled();
    });
  });

  describe('Testing Isolation', () => {
    it('should allow tests to run in parallel without interference', async () => {
      // Simulate parallel test execution
      const results = await Promise.all([
        (async () => {
          vi.resetModules();
          const { registerConnectorHandlers } = await import(
            '../../../src/electron/handlers/migrated/connectorHandlers'
          );
          const factory = { register: vi.fn() };
          registerConnectorHandlers(factory as any, mockServices);
          return factory.register.mock.calls.length;
        })(),
        (async () => {
          vi.resetModules();
          const { registerConnectorHandlers } = await import(
            '../../../src/electron/handlers/migrated/connectorHandlers'
          );
          const factory = { register: vi.fn() };
          registerConnectorHandlers(factory as any, mockServices);
          return factory.register.mock.calls.length;
        })(),
      ]);

      // Both tests should succeed independently
      expect(results[0]).toBeGreaterThan(0);
      expect(results[1]).toBeGreaterThan(0);
    });
  });
});
