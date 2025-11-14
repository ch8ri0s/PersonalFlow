/**
 * ConnectorRegistry Tests
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { ConnectorRegistry } from '../../../src/services/kg/integrations/connectors/ConnectorRegistry';
import type { IDataConnector, ConnectorMetadata } from '../../../src/services/kg/integrations/connectors/types';

// Mock connector for testing
class MockConnector implements IDataConnector {
  readonly metadata: ConnectorMetadata = {
    name: 'mock',
    displayName: 'Mock Connector',
    description: 'Test connector',
    sourceType: 'email',
    authMethod: 'oauth2',
    requiredCredentials: ['client_id', 'client_secret'],
    capabilities: {
      supportsIncrementalSync: true,
      supportsRealTimeSync: false,
      supportsBidirectionalSync: false,
      supportsPagination: true,
      supportsRemoteSearch: true,
      hasRateLimits: true,
    },
    version: '1.0.0',
  };

  async validate() {
    return { valid: true };
  }

  async authenticate() {
    return { success: true, data: { authenticated: true } };
  }

  async isAuthenticated() {
    return true;
  }

  async testConnection() {
    return {
      success: true,
      data: {
        healthy: true,
        message: 'OK',
        lastCheck: new Date(),
      },
    };
  }

  async fetchData() {
    return {
      success: true,
      data: {
        items: [],
        hasMore: false,
        syncedAt: new Date(),
        itemCount: 0,
      },
    };
  }

  async extractContacts() {
    return [];
  }

  async extractInteractions() {
    return [];
  }

  async disconnect() {
    return { success: true };
  }
}

describe('ConnectorRegistry', () => {
  let registry: ConnectorRegistry;

  beforeEach(() => {
    // Reset singleton for each test
    ConnectorRegistry.reset();
    registry = ConnectorRegistry.getInstance();
  });

  afterEach(() => {
    registry.clear();
  });

  describe('Singleton Pattern', () => {
    it('should return the same instance', () => {
      const instance1 = ConnectorRegistry.getInstance();
      const instance2 = ConnectorRegistry.getInstance();
      expect(instance1).toBe(instance2);
    });
  });

  describe('Connector Registration', () => {
    it('should register a connector', () => {
      const connector = new MockConnector();
      registry.register(connector);

      expect(registry.hasConnector('mock')).toBe(true);
      expect(registry.getConnector('mock')).toBe(connector);
    });

    it('should overwrite existing connector with warning', () => {
      const connector1 = new MockConnector();
      const connector2 = new MockConnector();

      registry.register(connector1);
      registry.register(connector2);

      expect(registry.getConnector('mock')).toBe(connector2);
    });

    it('should unregister a connector', () => {
      const connector = new MockConnector();
      registry.register(connector);

      const removed = registry.unregister('mock');
      expect(removed).toBe(true);
      expect(registry.hasConnector('mock')).toBe(false);
    });

    it('should return false when unregistering non-existent connector', () => {
      const removed = registry.unregister('nonexistent');
      expect(removed).toBe(false);
    });
  });

  describe('Connector Discovery', () => {
    beforeEach(() => {
      const connector = new MockConnector();
      registry.register(connector);
    });

    it('should list all connectors', () => {
      const connectors = registry.listConnectors();
      expect(connectors).toHaveLength(1);
      expect(connectors[0].name).toBe('mock');
    });

    it('should list connectors by type', () => {
      const emailConnectors = registry.listConnectorsByType('email');
      expect(emailConnectors).toHaveLength(1);

      const socialConnectors = registry.listConnectorsByType('social');
      expect(socialConnectors).toHaveLength(0);
    });

    it('should find connectors by capability', () => {
      const incrementalSyncConnectors = registry.findConnectorsByCapability('supportsIncrementalSync');
      expect(incrementalSyncConnectors).toHaveLength(1);

      const realTimeSyncConnectors = registry.findConnectorsByCapability('supportsRealTimeSync');
      expect(realTimeSyncConnectors).toHaveLength(0);
    });
  });

  describe('Configuration Validation', () => {
    beforeEach(() => {
      const connector = new MockConnector();
      registry.register(connector);
    });

    it('should validate correct configuration', async () => {
      const result = await registry.validateConfig({
        connectorName: 'mock',
        credentials: {
          client_id: 'test_id',
          client_secret: 'test_secret',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data?.valid).toBe(true);
    });

    it('should fail validation for non-existent connector', async () => {
      const result = await registry.validateConfig({
        connectorName: 'nonexistent',
        credentials: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('Statistics', () => {
    it('should return correct statistics', () => {
      const connector1 = new MockConnector();
      registry.register(connector1);

      const connector2 = new MockConnector();
      connector2.metadata.name = 'mock2';
      connector2.metadata.sourceType = 'social';
      connector2.metadata.authMethod = 'api_key';
      connector2.metadata.capabilities.supportsRealTimeSync = true;
      registry.register(connector2);

      const stats = registry.getStats();

      expect(stats.total).toBe(2);
      expect(stats.bySourceType.email).toBe(1);
      expect(stats.bySourceType.social).toBe(1);
      expect(stats.byAuthMethod.oauth2).toBe(1);
      expect(stats.byAuthMethod.api_key).toBe(1);
      expect(stats.withIncrementalSync).toBe(1);
      expect(stats.withRealTimeSync).toBe(1);
    });

    it('should return empty statistics for no connectors', () => {
      const stats = registry.getStats();

      expect(stats.total).toBe(0);
      expect(stats.bySourceType).toEqual({});
      expect(stats.byAuthMethod).toEqual({});
      expect(stats.withIncrementalSync).toBe(0);
      expect(stats.withRealTimeSync).toBe(0);
    });
  });

  describe('Clear', () => {
    it('should clear all connectors', () => {
      const connector = new MockConnector();
      registry.register(connector);

      registry.clear();

      expect(registry.listConnectors()).toHaveLength(0);
      expect(registry.hasConnector('mock')).toBe(false);
    });
  });
});
