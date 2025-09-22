/**
 * @vitest-environment node
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { OpikService } from '../../../src/services/observability/OpikService';
import { PrivacyCompliantAnalyticsService } from '../../../src/services/analytics/PrivacyCompliantAnalyticsService';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock settings service
const mockSettingsService = {
  getAll: vi.fn().mockResolvedValue({}),
  saveSettings: vi.fn().mockResolvedValue({ success: true }),
};

// Mock analytics service
const mockAnalyticsService = {
  hasConsent: vi.fn().mockReturnValue(true),
} as unknown as PrivacyCompliantAnalyticsService;

describe('OpikService Backward Compatibility', () => {
  let opikService: OpikService;

  beforeEach(() => {
    vi.clearAllMocks();
    opikService = new OpikService(mockSettingsService as any, mockAnalyticsService);
  });

  describe('API Compatibility', () => {
    it('should maintain all public methods from original implementation', () => {
      // Core service methods
      expect(typeof opikService.createTrace).toBe('function');
      expect(typeof opikService.updateTrace).toBe('function');
      expect(typeof opikService.logFeedback).toBe('function');
      expect(typeof opikService.traceLLMConversation).toBe('function');

      // Configuration methods
      expect(typeof opikService.getConfiguration).toBe('function');
      expect(typeof opikService.updateConfiguration).toBe('function');
      expect(typeof opikService.isEnabled).toBe('function');

      // Status and monitoring methods
      expect(typeof opikService.getCircuitBreakerStatus).toBe('function');
      expect(typeof opikService.getClientStatus).toBe('function');
      expect(typeof opikService.getTraceMetrics).toBe('function');
      expect(typeof opikService.resetMetrics).toBe('function');

      // Utility methods
      expect(typeof opikService.flush).toBe('function');

      // Deprecated methods (should still exist for backward compatibility)
      expect(typeof opikService.trace).toBe('function');
      expect(typeof opikService.updateTraceWithCompletion).toBe('function');
      expect(typeof opikService.logFeedbackScore).toBe('function');
    });

    it('should return consistent configuration structure', () => {
      const config = opikService.getConfiguration();

      expect(config).toHaveProperty('enabled');
      expect(config).toHaveProperty('endpoint');
      expect(config).toHaveProperty('projectName');
      expect(config).toHaveProperty('workspace');
      expect(config).toHaveProperty('circuitBreaker');
      expect(config).toHaveProperty('batchSize');
      expect(config).toHaveProperty('flushIntervalMs');
      expect(config).toHaveProperty('retryAttempts');
      expect(config).toHaveProperty('timeoutMs');
    });

    it('should return consistent circuit breaker status structure', () => {
      const status = opikService.getCircuitBreakerStatus();

      expect(status).toHaveProperty('state');
      expect(status).toHaveProperty('isCallAllowed');
      expect(status).toHaveProperty('failureCount');
      expect(status).toHaveProperty('lastFailureTime');
      expect(status).toHaveProperty('config');
    });

    it('should return consistent client status structure', () => {
      const status = opikService.getClientStatus();

      expect(status).toHaveProperty('isInitialized');
      expect(status).toHaveProperty('isEnabled');
      expect(status).toHaveProperty('hasValidConfig');
    });

    it('should return consistent trace metrics structure', () => {
      const metrics = opikService.getTraceMetrics();

      expect(metrics).toHaveProperty('totalTraces');
      expect(metrics).toHaveProperty('successfulTraces');
      expect(metrics).toHaveProperty('failedTraces');
      expect(metrics).toHaveProperty('averageResponseTime');
      expect(metrics).toHaveProperty('circuitBreakerTrips');
    });
  });

  describe('Deprecated Methods Compatibility', () => {
    it('should maintain deprecated trace method with warning', async () => {
      const params = {
        name: 'test-trace',
        input: { test: 'data' }
      };

      const result = await opikService.trace(params);

      // Should behave the same as createTrace
      expect(result).toBeNull(); // Expected since opik package isn't installed
    });

    it('should maintain deprecated updateTraceWithCompletion method', async () => {
      const result = await opikService.updateTraceWithCompletion(
        'trace-123',
        { response: 'test' },
        { duration: 100 }
      );

      // Should behave the same as updateTrace
      expect(result).toBe(false); // Expected since service isn't enabled
    });

    it('should maintain deprecated logFeedbackScore method', async () => {
      const result = await opikService.logFeedbackScore(
        'trace-123',
        0.8,
        'quality'
      );

      // Should behave the same as logFeedback
      expect(result).toBe(false); // Expected since service isn't enabled
    });
  });

  describe('Service Lifecycle Compatibility', () => {
    it('should handle service initialization without errors', async () => {
      // Service should initialize gracefully even without opik package
      await expect(opikService.initialize()).resolves.toBeUndefined();
    });

    it('should handle service shutdown without errors', async () => {
      // Service should shutdown gracefully
      await expect(opikService.shutdown()).resolves.toBeUndefined();
    });
  });

  describe('Error Handling Compatibility', () => {
    it('should handle configuration updates with ServiceResult pattern', async () => {
      const result = await opikService.updateConfiguration({
        enabled: false
      });

      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('data');
      expect(result.success).toBe(true);
    });

    it('should gracefully handle operations when service is disabled', async () => {
      // Disable the service
      await opikService.updateConfiguration({ enabled: false });

      // All operations should return null/false gracefully
      expect(await opikService.createTrace({ name: 'test' })).toBeNull();
      expect(await opikService.updateTrace({ traceId: 'test', output: {} })).toBe(false);
      expect(await opikService.logFeedback({ traceId: 'test', score: 0.5 })).toBe(false);
    });
  });

  describe('Integration Patterns Compatibility', () => {
    it('should maintain privacy compliance integration', async () => {
      // Mock analytics service returning no consent
      mockAnalyticsService.hasConsent = vi.fn().mockReturnValue(false);

      const result = await opikService.createTrace({
        name: 'privacy-test',
        input: { sensitive: 'data' }
      });

      // Should respect privacy settings
      expect(result).toBeNull();
    });

    it('should maintain settings service integration', async () => {
      mockSettingsService.getAll.mockResolvedValue({
        opikEnabled: true
      });

      const result = await opikService.updateConfiguration({ enabled: true });

      expect(result.success).toBe(true);
      expect(mockSettingsService.saveSettings).toHaveBeenCalled();
    });
  });
});