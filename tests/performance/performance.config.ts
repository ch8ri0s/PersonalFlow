/**
 * Performance Testing Configuration
 * 
 * Centralized configuration for authentication performance tests
 * allowing easy adjustment of test parameters for different environments.
 */

export interface PerformanceTestConfig {
  // Load test parameters
  concurrentUsers: number;
  sequentialOperations: number;
  concurrentFeatureChecks: number;
  extremeLoadUsers: number;
  batchSize: number;

  // Performance thresholds
  timeoutThresholdMs: number;
  responseTimeTargetMs: number;
  featureCheckTargetMs: number;
  subscriptionCheckTargetMs: number;
  restartTimeTargetMs: number;

  // Memory and resource limits
  memoryLeakThresholdMb: number;
  memoryIncreaseThresholdMb: number;

  // Success rate requirements
  minimumSuccessRate: number;
  stressTestSuccessRate: number;
  consistencyRate: number;

  // Database performance
  maxQueryTimeMs: number;
  databaseSimulationDelayMs: {
    min: number;
    max: number;
  };
}

// Default configuration for CI/CD environments
export const DEFAULT_PERFORMANCE_CONFIG: PerformanceTestConfig = {
  concurrentUsers: 50,
  sequentialOperations: 100,
  concurrentFeatureChecks: 200,
  extremeLoadUsers: 200,
  batchSize: 25,

  timeoutThresholdMs: 5000,
  responseTimeTargetMs: 1000,
  featureCheckTargetMs: 100,
  subscriptionCheckTargetMs: 500,
  restartTimeTargetMs: 1000,

  memoryLeakThresholdMb: 50,
  memoryIncreaseThresholdMb: 10,

  minimumSuccessRate: 100,
  stressTestSuccessRate: 95,
  consistencyRate: 95,

  maxQueryTimeMs: 100,
  databaseSimulationDelayMs: {
    min: 5,
    max: 10
  }
};

// Reduced configuration for local development
export const LOCAL_PERFORMANCE_CONFIG: PerformanceTestConfig = {
  ...DEFAULT_PERFORMANCE_CONFIG,
  concurrentUsers: 20,
  sequentialOperations: 50,
  concurrentFeatureChecks: 100,
  extremeLoadUsers: 100,
  batchSize: 10
};

// Heavy configuration for comprehensive performance testing
export const COMPREHENSIVE_PERFORMANCE_CONFIG: PerformanceTestConfig = {
  ...DEFAULT_PERFORMANCE_CONFIG,
  concurrentUsers: 100,
  sequentialOperations: 200,
  concurrentFeatureChecks: 500,
  extremeLoadUsers: 500,
  batchSize: 50,
  
  timeoutThresholdMs: 10000,
  responseTimeTargetMs: 1500
};

/**
 * Get performance configuration based on environment
 */
export function getPerformanceConfig(): PerformanceTestConfig {
  const env = process.env.NODE_ENV || 'development';
  const testProfile = process.env.PERF_TEST_PROFILE || 'default';

  switch (testProfile) {
    case 'local':
      return LOCAL_PERFORMANCE_CONFIG;
    case 'comprehensive':
      return COMPREHENSIVE_PERFORMANCE_CONFIG;
    case 'ci':
    case 'default':
    default:
      return DEFAULT_PERFORMANCE_CONFIG;
  }
}

/**
 * Performance metrics calculator utilities
 */
export class PerformanceMetrics {
  static calculateStatistics(values: number[]) {
    if (values.length === 0) {
      return {
        average: 0,
        median: 0,
        min: 0,
        max: 0,
        percentile95: 0,
        percentile99: 0
      };
    }

    const sorted = [...values].sort((a, b) => a - b);
    const sum = values.reduce((a, b) => a + b, 0);

    return {
      average: sum / values.length,
      median: sorted[Math.floor(sorted.length / 2)],
      min: Math.min(...values),
      max: Math.max(...values),
      percentile95: sorted[Math.floor(sorted.length * 0.95)],
      percentile99: sorted[Math.floor(sorted.length * 0.99)]
    };
  }

  static calculateThroughput(operationCount: number, totalTimeMs: number): number {
    return (operationCount / totalTimeMs) * 1000; // operations per second
  }

  static formatMemoryUsage(bytes: number): string {
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(2)}MB`;
  }

  static createPerformanceReport(testName: string, metrics: {
    operationCount: number;
    totalTimeMs: number;
    responseTimes: number[];
    successCount: number;
    memoryBefore?: number;
    memoryAfter?: number;
  }): string {
    const stats = this.calculateStatistics(metrics.responseTimes);
    const successRate = (metrics.successCount / metrics.operationCount) * 100;
    const throughput = this.calculateThroughput(metrics.operationCount, metrics.totalTimeMs);

    let report = `
Performance Report: ${testName}
=====================================
Operations: ${metrics.operationCount}
Total Time: ${metrics.totalTimeMs.toFixed(2)}ms
Success Rate: ${successRate.toFixed(2)}%
Throughput: ${throughput.toFixed(2)} ops/sec

Response Time Statistics:
- Average: ${stats.average.toFixed(2)}ms
- Median: ${stats.median.toFixed(2)}ms
- Min/Max: ${stats.min.toFixed(2)}ms / ${stats.max.toFixed(2)}ms
- 95th Percentile: ${stats.percentile95.toFixed(2)}ms
- 99th Percentile: ${stats.percentile99.toFixed(2)}ms
    `.trim();

    if (metrics.memoryBefore && metrics.memoryAfter) {
      const memoryIncrease = metrics.memoryAfter - metrics.memoryBefore;
      report += `

Memory Usage:
- Before: ${this.formatMemoryUsage(metrics.memoryBefore)}
- After: ${this.formatMemoryUsage(metrics.memoryAfter)}
- Increase: ${this.formatMemoryUsage(memoryIncrease)}`;
    }

    return report;
  }
}

/**
 * Performance test utilities for common operations
 */
export class PerformanceTestUtils {
  static async measureOperation<T>(
    operation: () => Promise<T>
  ): Promise<{ result: T; durationMs: number }> {
    const startTime = performance.now();
    const result = await operation();
    const endTime = performance.now();
    
    return {
      result,
      durationMs: endTime - startTime
    };
  }

  static async measureConcurrentOperations<T>(
    operations: (() => Promise<T>)[]
  ): Promise<{
    results: PromiseSettledResult<T>[];
    totalTimeMs: number;
    responseTimes: number[];
  }> {
    const startTime = performance.now();
    const responseTimes: number[] = [];
    
    const instrumentedOperations = operations.map(op => async () => {
      const opStart = performance.now();
      try {
        const result = await op();
        const opEnd = performance.now();
        responseTimes.push(opEnd - opStart);
        return result;
      } catch (error) {
        const opEnd = performance.now();
        responseTimes.push(opEnd - opStart);
        throw error;
      }
    });

    const results = await Promise.allSettled(
      instrumentedOperations.map(op => op())
    );
    
    const endTime = performance.now();

    return {
      results,
      totalTimeMs: endTime - startTime,
      responseTimes
    };
  }

  static createTestCredentials(index?: number): {
    signIn: any;
    signUp: any;
  } {
    const suffix = index !== undefined ? index.toString() : 'default';
    
    return {
      signIn: {
        email: `perf.test.signin${suffix}@example.com`,
        password: 'PerformanceTest123!',
        method: 'password'
      },
      signUp: {
        email: `perf.test.signup${suffix}@example.com`,
        password: 'PerformanceTest123!',
        firstName: 'Performance',
        lastName: `Test${suffix}`
      }
    };
  }

  static simulateRealisticDatabaseDelay(config: PerformanceTestConfig): Promise<void> {
    const delay = Math.random() * 
      (config.databaseSimulationDelayMs.max - config.databaseSimulationDelayMs.min) + 
      config.databaseSimulationDelayMs.min;
    
    return new Promise(resolve => setTimeout(resolve, delay));
  }

  static checkMemoryUsage(): {
    heapUsed: number;
    heapTotal: number;
    external: number;
    rss: number;
  } {
    return process.memoryUsage();
  }

  static forceGarbageCollection(): void {
    if (global.gc) {
      global.gc();
    }
  }
}

export default {
  DEFAULT_PERFORMANCE_CONFIG,
  LOCAL_PERFORMANCE_CONFIG,
  COMPREHENSIVE_PERFORMANCE_CONFIG,
  getPerformanceConfig,
  PerformanceMetrics,
  PerformanceTestUtils
};