/**
 * Code Quality Tests - ConnectorRegistry Architecture Issues
 *
 * Tests for HIGH Issue #4: Singleton Pattern Misuse
 * From: CODE_QUALITY_REVIEW_2025-11-04.md
 *
 * These tests verify that ConnectorRegistry does NOT use singleton pattern
 * which causes:
 * - Testing difficulty (requires manual reset)
 * - Implicit dependencies on global state
 * - Lifecycle issues (when initialized? by whom?)
 * - Breaks dependency injection
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

describe('ConnectorRegistry - Architecture: Singleton Pattern Removal', () => {
  beforeEach(() => {
    // Reset modules to get fresh instances
    vi.resetModules();
  });

  describe('HIGH: Should NOT use singleton pattern', () => {
    it('should allow creating multiple independent instances', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // Should be able to create instances directly
      // Current implementation FAILS because constructor is private

      expect(() => {
        // @ts-expect-error - Testing if constructor is accessible
        new ConnectorRegistry();
      }).not.toThrow();
    });

    it('should NOT require calling getInstance()', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // Should be able to instantiate normally
      // @ts-expect-error - Testing constructor access
      const registry1 = new ConnectorRegistry();
      // @ts-expect-error - Testing constructor access
      const registry2 = new ConnectorRegistry();

      // Each instance should be independent
      expect(registry1).not.toBe(registry2);
    });

    it('should NOT have static getInstance() method', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // After fix, getInstance should not exist
      expect(ConnectorRegistry.getInstance).toBeUndefined();
    });

    it('should NOT have static reset() method', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // reset() is a code smell - indicates singleton pattern
      // Proper DI doesn't need reset for testing
      expect(ConnectorRegistry.reset).toBeUndefined();
    });

    it('should NOT share state between instances', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      const mockConnector1 = {
        metadata: {
          name: 'test-connector-1',
          displayName: 'Test 1',
          description: 'Test connector 1',
          sourceType: 'email' as const,
          authMethod: 'oauth2' as const,
          requiredCredentials: [],
          optionalCredentials: [],
          capabilities: {
            supportsIncrementalSync: true,
            supportsRealTimeSync: false,
            supportsBidirectionalSync: false,
            supportsPagination: true,
            supportsRemoteSearch: false,
            hasRateLimits: false,
          },
          version: '1.0.0',
        },
        authenticate: vi.fn(),
        disconnect: vi.fn(),
        fetchData: vi.fn(),
        extractContacts: vi.fn(),
        extractInteractions: vi.fn(),
        validate: vi.fn(),
        testConnection: vi.fn(),
        getRateLimitInfo: vi.fn(),
        isAuthenticated: vi.fn(),
      };

      const mockConnector2 = {
        ...mockConnector1,
        metadata: {
          ...mockConnector1.metadata,
          name: 'test-connector-2',
          displayName: 'Test 2',
        },
      };

      // @ts-expect-error - Testing constructor access
      const registry1 = new ConnectorRegistry();
      // @ts-expect-error - Testing constructor access
      const registry2 = new ConnectorRegistry();

      await registry1.initialize();
      await registry2.initialize();

      registry1.register(mockConnector1);
      registry2.register(mockConnector2);

      // Each registry should have different connectors
      const connectors1 = registry1.listConnectors();
      const connectors2 = registry2.listConnectors();

      expect(connectors1.length).toBe(1);
      expect(connectors2.length).toBe(1);
      expect(connectors1[0].name).toBe('test-connector-1');
      expect(connectors2[0].name).toBe('test-connector-2');
    });
  });

  describe('Dependency Injection Pattern', () => {
    it('should be injectable as a dependency', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      class ServiceThatNeedsRegistry {
        constructor(private registry: ConnectorRegistry) {}

        getConnectorCount(): number {
          return this.registry.listConnectors().length;
        }
      }

      // Should be able to inject instance
      // @ts-expect-error - Testing constructor access
      const registry = new ConnectorRegistry();
      const service = new ServiceThatNeedsRegistry(registry);

      expect(service.getConnectorCount()).toBe(0);
    });

    it('should allow mocking in tests', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // Should be able to create mock registry for testing
      const mockRegistry = {
        initialize: vi.fn(),
        register: vi.fn(),
        getConnector: vi.fn(),
        listConnectors: vi.fn().mockReturnValue([]),
        unregister: vi.fn(),
        listConnectorsByType: vi.fn(),
        validateConfig: vi.fn(),
        getStats: vi.fn(),
      };

      class ServiceUsingRegistry {
        constructor(private registry: ConnectorRegistry | typeof mockRegistry) {}

        async setup() {
          await this.registry.initialize();
          return this.registry.listConnectors();
        }
      }

      const service = new ServiceUsingRegistry(mockRegistry);
      await service.setup();

      expect(mockRegistry.initialize).toHaveBeenCalled();
      expect(mockRegistry.listConnectors).toHaveBeenCalled();
    });

    it('should support multiple registries in the same process', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // Use case: Different parts of app need different connector sets
      // E.g., user-facing vs admin-facing connectors

      // @ts-expect-error - Testing constructor access
      const userRegistry = new ConnectorRegistry();
      // @ts-expect-error - Testing constructor access
      const adminRegistry = new ConnectorRegistry();

      await userRegistry.initialize();
      await adminRegistry.initialize();

      const mockUserConnector = {
        metadata: {
          name: 'gmail',
          displayName: 'Gmail',
          description: 'Gmail connector',
          sourceType: 'email' as const,
          authMethod: 'oauth2' as const,
          requiredCredentials: [],
          optionalCredentials: [],
          capabilities: {
            supportsIncrementalSync: true,
            supportsRealTimeSync: false,
            supportsBidirectionalSync: false,
            supportsPagination: true,
            supportsRemoteSearch: false,
            hasRateLimits: true,
          },
          version: '1.0.0',
        },
        authenticate: vi.fn(),
        disconnect: vi.fn(),
        fetchData: vi.fn(),
        extractContacts: vi.fn(),
        extractInteractions: vi.fn(),
        validate: vi.fn(),
        testConnection: vi.fn(),
        getRateLimitInfo: vi.fn(),
        isAuthenticated: vi.fn(),
      };

      const mockAdminConnector = {
        ...mockUserConnector,
        metadata: {
          ...mockUserConnector.metadata,
          name: 'admin-api',
          displayName: 'Admin API',
        },
      };

      userRegistry.register(mockUserConnector);
      adminRegistry.register(mockAdminConnector);

      expect(userRegistry.listConnectors().length).toBe(1);
      expect(adminRegistry.listConnectors().length).toBe(1);
      expect(userRegistry.getConnector('gmail')).toBeDefined();
      expect(adminRegistry.getConnector('admin-api')).toBeDefined();
    });
  });

  describe('Test Isolation', () => {
    it('should not require manual reset between tests', async () => {
      vi.resetModules();
      const { ConnectorRegistry: Registry1 } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // @ts-expect-error - Testing constructor access
      const registry1 = new Registry1();
      await registry1.initialize();

      const mockConnector = {
        metadata: {
          name: 'test-1',
          displayName: 'Test',
          description: 'Test',
          sourceType: 'email' as const,
          authMethod: 'oauth2' as const,
          requiredCredentials: [],
          optionalCredentials: [],
          capabilities: {
            supportsIncrementalSync: true,
            supportsRealTimeSync: false,
            supportsBidirectionalSync: false,
            supportsPagination: true,
            supportsRemoteSearch: false,
            hasRateLimits: false,
          },
          version: '1.0.0',
        },
        authenticate: vi.fn(),
        disconnect: vi.fn(),
        fetchData: vi.fn(),
        extractContacts: vi.fn(),
        extractInteractions: vi.fn(),
        validate: vi.fn(),
        testConnection: vi.fn(),
        getRateLimitInfo: vi.fn(),
        isAuthenticated: vi.fn(),
      };

      registry1.register(mockConnector);
      expect(registry1.listConnectors().length).toBe(1);

      // Second test (should start fresh)
      vi.resetModules();
      const { ConnectorRegistry: Registry2 } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // @ts-expect-error - Testing constructor access
      const registry2 = new Registry2();
      await registry2.initialize();

      // Should start empty (NOT have test-1 from previous test)
      expect(registry2.listConnectors().length).toBe(0);
    });

    it('should allow parallel test execution', async () => {
      const results = await Promise.all([
        (async () => {
          vi.resetModules();
          const { ConnectorRegistry } = await import(
            '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
          );
          // @ts-expect-error - Testing constructor access
          const registry = new ConnectorRegistry();
          await registry.initialize();
          return registry.listConnectors().length;
        })(),
        (async () => {
          vi.resetModules();
          const { ConnectorRegistry } = await import(
            '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
          );
          // @ts-expect-error - Testing constructor access
          const registry = new ConnectorRegistry();
          await registry.initialize();
          return registry.listConnectors().length;
        })(),
      ]);

      // Both should succeed independently
      expect(results[0]).toBe(0);
      expect(results[1]).toBe(0);
    });
  });

  describe('Lifecycle Management', () => {
    it('should have clear initialization contract', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // @ts-expect-error - Testing constructor access
      const registry = new ConnectorRegistry();

      // Should be able to use before initialization (graceful handling)
      // OR clear error message about initialization required

      expect(registry.listConnectors()).toBeDefined();
    });

    it('should allow cleanup/disposal', async () => {
      const { ConnectorRegistry } = await import(
        '../../../src/services/kg/integrations/connectors/ConnectorRegistry'
      );

      // @ts-expect-error - Testing constructor access
      const registry = new ConnectorRegistry();
      await registry.initialize();

      const mockConnector = {
        metadata: {
          name: 'test',
          displayName: 'Test',
          description: 'Test',
          sourceType: 'email' as const,
          authMethod: 'oauth2' as const,
          requiredCredentials: [],
          optionalCredentials: [],
          capabilities: {
            supportsIncrementalSync: true,
            supportsRealTimeSync: false,
            supportsBidirectionalSync: false,
            supportsPagination: true,
            supportsRemoteSearch: false,
            hasRateLimits: false,
          },
          version: '1.0.0',
        },
        authenticate: vi.fn(),
        disconnect: vi.fn(),
        fetchData: vi.fn(),
        extractContacts: vi.fn(),
        extractInteractions: vi.fn(),
        validate: vi.fn(),
        testConnection: vi.fn(),
        getRateLimitInfo: vi.fn(),
        isAuthenticated: vi.fn(),
      };

      registry.register(mockConnector);

      // Should be able to clean up
      // (Not through static reset(), but through instance method or just letting it be GC'd)

      expect(registry.listConnectors().length).toBe(1);
    });
  });
});
