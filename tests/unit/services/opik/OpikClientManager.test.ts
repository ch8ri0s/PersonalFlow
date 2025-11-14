/**
 * @vitest-environment node
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { OpikClientManager } from '../../../../src/services/opik/OpikClientManager';
import { OpikCircuitBreaker } from '../../../../src/services/opik/CircuitBreaker';
import {
  OpikConfiguration,
  DEFAULT_OPIK_CONFIG
} from '../../../../src/services/opik/types';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('OpikClientManager', () => {
  let clientManager: OpikClientManager;
  let mockCircuitBreaker: OpikCircuitBreaker;
  let config: OpikConfiguration;

  beforeEach(() => {
    vi.clearAllMocks();

    config = {
      ...DEFAULT_OPIK_CONFIG,
      enabled: true,
      apiKey: 'test-api-key',
    };

    mockCircuitBreaker = new OpikCircuitBreaker();
    clientManager = new OpikClientManager(config, mockCircuitBreaker);
  });

  describe('initialization', () => {
    it('should initialize with default configuration', () => {
      const status = clientManager.getStatus();

      expect(status.isInitialized).toBe(false);
      expect(status.isEnabled).toBe(true);
      expect(status.hasValidConfig).toBe(true);
      expect(clientManager.isReady()).toBe(false);
    });

    it('should handle missing API key', () => {
      const configWithoutKey = { ...config, apiKey: undefined };
      const manager = new OpikClientManager(configWithoutKey, mockCircuitBreaker);
      const status = manager.getStatus();

      expect(status.hasValidConfig).toBe(false);
      expect(manager.isReady()).toBe(false);
    });

    it('should handle disabled configuration', () => {
      const disabledConfig = { ...config, enabled: false };
      const manager = new OpikClientManager(disabledConfig, mockCircuitBreaker);
      const status = manager.getStatus();

      expect(status.isEnabled).toBe(false);
      expect(manager.isReady()).toBe(false);
    });
  });

  describe('configuration management', () => {
    it('should update configuration', async () => {
      const newConfig = {
        endpoint: 'https://new-endpoint.com',
        projectName: 'New Project',
      };

      await clientManager.updateConfiguration(newConfig);
      const updatedConfig = clientManager.getConfiguration();

      expect(updatedConfig.endpoint).toBe('https://new-endpoint.com');
      expect(updatedConfig.projectName).toBe('New Project');
    });

    it('should handle configuration update when disabled', async () => {
      const disabledConfig = { ...config, enabled: false };

      await clientManager.updateConfiguration(disabledConfig);
      const status = clientManager.getStatus();

      expect(status.isEnabled).toBe(false);
      expect(clientManager.isReady()).toBe(false);
    });

    it('should handle configuration update without API key', async () => {
      const configWithoutKey = { apiKey: undefined };

      try {
        await clientManager.updateConfiguration(configWithoutKey);
      } catch (error) {
        // Expected to throw due to invalid configuration
      }

      const status = clientManager.getStatus();
      expect(status.hasValidConfig).toBe(false);
    });
  });

  describe('client operations', () => {
    it('should return null when client not ready', () => {
      const client = clientManager.getClient();
      expect(client).toBeNull();
    });

    it('should report not ready when no client', () => {
      expect(clientManager.isReady()).toBe(false);
    });

    it('should handle flush when client not ready', async () => {
      // Should not throw
      await expect(clientManager.flush()).resolves.toBeUndefined();
    });
  });

  describe('status reporting', () => {
    it('should return complete status information', () => {
      const status = clientManager.getStatus();

      expect(status).toHaveProperty('isInitialized');
      expect(status).toHaveProperty('isEnabled');
      expect(status).toHaveProperty('hasValidConfig');
      expect(status).toHaveProperty('lastInitializationAttempt');
      expect(status).toHaveProperty('initializationError');
    });

    it('should reflect configuration changes', async () => {
      // Initial state
      let status = clientManager.getStatus();
      expect(status.isEnabled).toBe(true);

      // After disabling
      await clientManager.updateConfiguration({ enabled: false });
      status = clientManager.getStatus();
      expect(status.isEnabled).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('should handle disconnect before initialization', async () => {
      expect(clientManager.isReady()).toBe(false);

      // Should not throw
      await expect(clientManager.disconnect()).resolves.toBeUndefined();
    });

    it('should handle configuration with partial properties', async () => {
      const partialConfig = {
        apiKey: 'test-key',
        // Missing other properties but should still be valid
      };

      try {
        await clientManager.updateConfiguration(partialConfig);
      } catch (error) {
        // Expected due to missing opik package, but we can still test the config merge
      }

      const updatedConfig = clientManager.getConfiguration();

      // Should merge with defaults
      expect(updatedConfig.endpoint).toBe(DEFAULT_OPIK_CONFIG.endpoint);
      expect(updatedConfig.projectName).toBe(DEFAULT_OPIK_CONFIG.projectName);
      expect(updatedConfig.apiKey).toBe('test-key');
    });
  });

  describe('initialization attempts', () => {
    it('should handle missing opik package gracefully', async () => {
      await clientManager.initialize();
      const status = clientManager.getStatus();

      expect(status.isInitialized).toBe(false);
      expect(status.lastInitializationAttempt).toBeDefined();
      expect(status.initializationError).toContain('opik package not found');
    });

    it('should track initialization attempts', async () => {
      const beforeTime = new Date();
      await clientManager.initialize();
      const afterTime = new Date();

      const status = clientManager.getStatus();
      expect(status.lastInitializationAttempt).toBeDefined();
      expect(status.lastInitializationAttempt!.getTime()).toBeGreaterThanOrEqual(beforeTime.getTime());
      expect(status.lastInitializationAttempt!.getTime()).toBeLessThanOrEqual(afterTime.getTime());
    });
  });

  describe('circuit breaker integration', () => {
    it('should provide access to circuit breaker', () => {
      const circuitBreaker = clientManager.getCircuitBreaker();
      expect(circuitBreaker).toBeDefined();
      expect(circuitBreaker).toBe(mockCircuitBreaker);
    });

    it('should create circuit breaker if not provided', () => {
      const manager = new OpikClientManager(config);
      const circuitBreaker = manager.getCircuitBreaker();
      expect(circuitBreaker).toBeDefined();
    });
  });
});