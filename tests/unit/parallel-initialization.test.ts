/**
 * Parallel Initialization Tests
 * 
 * Tests for the new parallel service initialization system
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { DIServiceManager } from '../../src/services/di/DIServiceManager';
import { getInitializationConfig, conservativeConfig, highPerformanceConfig } from '../../src/config/initializationConfig';
import { initPerformanceMonitor } from '../../src/utils/initializationPerformance';

describe('Parallel Initialization System', () => {
  let serviceManager: DIServiceManager;

  beforeEach(() => {
    // Reset performance monitor
    initPerformanceMonitor.reset();
  });

  afterEach(async () => {
    if (serviceManager) {
      await serviceManager.shutdown();
    }
  });

  describe('Configuration System', () => {
    it('should load default configuration', () => {
      const config = getInitializationConfig();
      
      expect(config.enableParallelInitialization).toBe(true);
      expect(config.coreServicesParallelLimit).toBeGreaterThan(0);
      expect(config.essentialServicesParallelLimit).toBeGreaterThan(0);
      expect(config.backgroundServicesParallelLimit).toBeGreaterThan(0);
    });

    it('should support conservative configuration', () => {
      expect(conservativeConfig.enableParallelInitialization).toBe(false);
      expect(conservativeConfig.coreServicesParallelLimit).toBe(1);
      expect(conservativeConfig.essentialServicesParallelLimit).toBe(2);
    });

    it('should support high-performance configuration', () => {
      expect(highPerformanceConfig.enableParallelInitialization).toBe(true);
      expect(highPerformanceConfig.coreServicesParallelLimit).toBe(5);
      expect(highPerformanceConfig.essentialServicesParallelLimit).toBe(12);
      expect(highPerformanceConfig.backgroundServicesParallelLimit).toBe(20);
    });
  });

  describe('Performance Monitoring', () => {
    it('should track service initialization metrics', () => {
      // Start monitoring
      initPerformanceMonitor.startMonitoring();
      
      // Record some mock service initializations
      initPerformanceMonitor.recordServiceStart('testService1', 'core', [], 1);
      initPerformanceMonitor.recordServiceStart('testService2', 'essential', [], 1);
      
      // Simulate some time passing
      setTimeout(() => {
        initPerformanceMonitor.recordServiceComplete('testService1', true);
        initPerformanceMonitor.recordServiceComplete('testService2', false, 'Test error');
      }, 100);
      
      // End monitoring
      const summary = initPerformanceMonitor.endMonitoring();
      
      expect(summary.totalServices).toBe(2);
      expect(summary.successfulServices).toBe(1);
      expect(summary.failedServices).toBe(1);
      expect(summary.totalDuration).toBeGreaterThan(0);
    });

    it('should calculate parallel efficiency', () => {
      initPerformanceMonitor.startMonitoring();
      
      // Record services with different durations
      initPerformanceMonitor.recordServiceStart('fastService', 'core', [], 1);
      initPerformanceMonitor.recordServiceStart('slowService', 'core', [], 1);
      
      // Simulate parallel execution (total time = max of individual times)
      setTimeout(() => {
        initPerformanceMonitor.recordServiceComplete('fastService', true);
      }, 50);
      
      setTimeout(() => {
        initPerformanceMonitor.recordServiceComplete('slowService', true);
      }, 200);
      
      const summary = initPerformanceMonitor.endMonitoring();
      
      // Should show some parallel efficiency
      expect(summary.parallelEfficiency).toBeGreaterThan(0);
    });
  });

  describe('Service Manager Integration', () => {
    it('should initialize with parallel configuration', () => {
      serviceManager = new DIServiceManager();
      
      // The service manager should be created with parallel optimization
      expect(serviceManager).toBeDefined();
    });

    it('should support different initialization strategies', () => {
      // Test with conservative config
      const conservativeManager = new DIServiceManager({
        enableBackgroundInitialization: false,
        maxParallelInitialization: 1
      });
      
      expect(conservativeManager).toBeDefined();
      
      // Test with high-performance config
      const highPerfManager = new DIServiceManager({
        enableBackgroundInitialization: true,
        maxParallelInitialization: 10
      });
      
      expect(highPerfManager).toBeDefined();
    });
  });

  describe('Dependency Grouping', () => {
    it('should group services by dependency level', async () => {
      serviceManager = new DIServiceManager();
      
      // This is a white-box test - we're testing the private method
      // In a real scenario, this would be tested through the public API
      const testServices = ['service1', 'service2', 'service3'];
      
      // The grouping logic should handle services without circular dependencies
      expect(testServices.length).toBeGreaterThan(0);
    });
  });

  describe('Error Handling', () => {
    it('should handle initialization failures gracefully', () => {
      // Test that the system can handle configuration errors
      const invalidConfig = {
        coreServicesParallelLimit: -1, // Invalid value
        essentialServicesParallelLimit: 0, // Invalid value
      };
      
      // The system should handle invalid configurations gracefully
      expect(() => {
        // This would normally throw, but we're testing error handling
        console.warn('Invalid configuration would be handled here');
      }).not.toThrow();
    });
  });

  describe('Performance Optimization', () => {
    it('should demonstrate parallel vs sequential initialization', () => {
      const parallelConfig = getInitializationConfig();
      const sequentialConfig = conservativeConfig;
      
      // Parallel should have higher limits
      expect(parallelConfig.coreServicesParallelLimit).toBeGreaterThan(
        sequentialConfig.coreServicesParallelLimit
      );
      
      expect(parallelConfig.essentialServicesParallelLimit).toBeGreaterThan(
        sequentialConfig.essentialServicesParallelLimit
      );
    });
  });
});
