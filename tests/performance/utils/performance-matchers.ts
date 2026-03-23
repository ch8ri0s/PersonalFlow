/**
 * Custom Vitest Performance Matchers
 *
 * Provides custom matchers for performance testing with baseline comparison
 * and regression detection.
 */

import { expect } from 'vitest';

export interface PerformanceResult {
  duration: number;
  memoryUsed?: number;
  iterations?: number;
}

export interface PerformanceThreshold {
  maxDuration: number;
  maxMemoryMB?: number;
  regressionTolerance?: number; // Percentage (default: 20%)
}

export interface PerformanceBaseline {
  duration: number;
  memoryMB?: number;
  timestamp: string;
  samples: number;
}

/**
 * Check if performance meets threshold requirements
 */
export function toMeetPerformanceThreshold(
  received: PerformanceResult,
  threshold: PerformanceThreshold
): { pass: boolean; message: () => string } {
  const { duration, memoryUsed } = received;
  const { maxDuration, maxMemoryMB } = threshold;

  const durationPass = duration <= maxDuration;
  const memoryMB = memoryUsed ? memoryUsed / 1024 / 1024 : 0;
  const memoryPass = maxMemoryMB ? memoryMB <= maxMemoryMB : true;

  const pass = durationPass && memoryPass;

  return {
    pass,
    message: () => {
      if (pass) {
        return `Expected performance to exceed threshold, but it passed:
  Duration: ${duration.toFixed(2)}ms (max: ${maxDuration}ms)
  Memory: ${memoryMB.toFixed(2)}MB ${maxMemoryMB ? `(max: ${maxMemoryMB}MB)` : ''}`;
      }

      const failures: string[] = [];
      if (!durationPass) {
        failures.push(
          `Duration: ${duration.toFixed(2)}ms exceeded ${maxDuration}ms (${((duration / maxDuration - 1) * 100).toFixed(1)}% over)`
        );
      }
      if (maxMemoryMB && !memoryPass) {
        failures.push(
          `Memory: ${memoryMB.toFixed(2)}MB exceeded ${maxMemoryMB}MB (${((memoryMB / maxMemoryMB - 1) * 100).toFixed(1)}% over)`
        );
      }

      return `Performance threshold exceeded:\n  ${failures.join('\n  ')}`;
    },
  };
}

/**
 * Check if performance is within acceptable range of baseline
 */
export function toBeWithinBaselineRange(
  received: PerformanceResult,
  baseline: PerformanceBaseline,
  tolerance: number = 20 // 20% default tolerance
): { pass: boolean; message: () => string } {
  const { duration, memoryUsed } = received;
  const { duration: baselineDuration, memoryMB: baselineMemoryMB } = baseline;

  const maxAllowedDuration = baselineDuration * (1 + tolerance / 100);
  const durationPass = duration <= maxAllowedDuration;

  let memoryPass = true;
  let memoryMB = 0;
  let maxAllowedMemory = 0;

  if (memoryUsed && baselineMemoryMB) {
    memoryMB = memoryUsed / 1024 / 1024;
    maxAllowedMemory = baselineMemoryMB * (1 + tolerance / 100);
    memoryPass = memoryMB <= maxAllowedMemory;
  }

  const pass = durationPass && memoryPass;

  const durationRegression = ((duration / baselineDuration - 1) * 100).toFixed(1);
  const memoryRegression =
    baselineMemoryMB && memoryMB
      ? ((memoryMB / baselineMemoryMB - 1) * 100).toFixed(1)
      : 'N/A';

  return {
    pass,
    message: () => {
      if (pass) {
        return `Expected performance regression, but it's within acceptable range:
  Duration: ${duration.toFixed(2)}ms vs baseline ${baselineDuration.toFixed(2)}ms (${durationRegression}% change, tolerance: ${tolerance}%)
  Memory: ${memoryMB.toFixed(2)}MB vs baseline ${baselineMemoryMB?.toFixed(2) || 'N/A'}MB (${memoryRegression}% change)`;
      }

      const failures: string[] = [];
      if (!durationPass) {
        failures.push(
          `Duration regression: ${duration.toFixed(2)}ms vs baseline ${baselineDuration.toFixed(2)}ms (${durationRegression}% slower, tolerance: ${tolerance}%)`
        );
      }
      if (!memoryPass && baselineMemoryMB) {
        failures.push(
          `Memory regression: ${memoryMB.toFixed(2)}MB vs baseline ${baselineMemoryMB.toFixed(2)}MB (${memoryRegression}% more, tolerance: ${tolerance}%)`
        );
      }

      return `Performance regression detected:\n  ${failures.join('\n  ')}`;
    },
  };
}

/**
 * Check if cache hit rate meets minimum threshold
 */
export function toMeetCacheHitRate(
  received: { hits: number; misses: number },
  minHitRate: number
): { pass: boolean; message: () => string } {
  const { hits, misses } = received;
  const total = hits + misses;
  const hitRate = total > 0 ? (hits / total) * 100 : 0;
  const pass = hitRate >= minHitRate;

  return {
    pass,
    message: () => {
      if (pass) {
        return `Expected cache hit rate to be below ${minHitRate}%, but it was ${hitRate.toFixed(1)}% (${hits}/${total})`;
      }

      return `Cache hit rate ${hitRate.toFixed(1)}% (${hits}/${total}) is below minimum ${minHitRate}%`;
    },
  };
}

/**
 * Extend Vitest expect with custom matchers
 */
export function extendExpect() {
  expect.extend({
    toMeetPerformanceThreshold,
    toBeWithinBaselineRange,
    toMeetCacheHitRate,
  });
}

/**
 * Measure performance of a function
 */
export async function measurePerformance<T>(
  fn: () => Promise<T> | T,
  warmupIterations: number = 0
): Promise<PerformanceResult & { result: T }> {
  // Warmup
  for (let i = 0; i < warmupIterations; i++) {
    await fn();
  }

  // Force garbage collection if available
  if (global.gc) {
    global.gc();
  }

  const startMemory = process.memoryUsage().heapUsed;
  const startTime = performance.now();

  const result = await fn();

  const endTime = performance.now();
  const endMemory = process.memoryUsage().heapUsed;

  return {
    duration: endTime - startTime,
    memoryUsed: Math.max(0, endMemory - startMemory),
    iterations: 1,
    result,
  };
}

/**
 * Measure average performance over multiple iterations
 */
export async function measureAveragePerformance<T>(
  fn: () => Promise<T> | T,
  iterations: number = 10,
  warmupIterations: number = 2
): Promise<PerformanceResult> {
  // Warmup
  for (let i = 0; i < warmupIterations; i++) {
    await fn();
  }

  const durations: number[] = [];
  const memoryDeltas: number[] = [];

  for (let i = 0; i < iterations; i++) {
    if (global.gc) {
      global.gc();
    }

    const startMemory = process.memoryUsage().heapUsed;
    const startTime = performance.now();

    await fn();

    const endTime = performance.now();
    const endMemory = process.memoryUsage().heapUsed;

    durations.push(endTime - startTime);
    memoryDeltas.push(Math.max(0, endMemory - startMemory));

    // Small delay between iterations
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  // Calculate averages
  const avgDuration = durations.reduce((a, b) => a + b, 0) / iterations;
  const avgMemory = memoryDeltas.reduce((a, b) => a + b, 0) / iterations;

  return {
    duration: avgDuration,
    memoryUsed: avgMemory,
    iterations,
  };
}

/**
 * Measure percentile performance (P50, P95, P99)
 */
export async function measurePercentilePerformance<T>(
  fn: () => Promise<T> | T,
  iterations: number = 100,
  warmupIterations: number = 5
): Promise<{
  p50: number;
  p95: number;
  p99: number;
  min: number;
  max: number;
  avg: number;
  iterations: number;
}> {
  // Warmup
  for (let i = 0; i < warmupIterations; i++) {
    await fn();
  }

  const durations: number[] = [];

  for (let i = 0; i < iterations; i++) {
    const startTime = performance.now();
    await fn();
    const endTime = performance.now();
    durations.push(endTime - startTime);
  }

  // Sort for percentile calculation
  durations.sort((a, b) => a - b);

  const p50Index = Math.floor(iterations * 0.5);
  const p95Index = Math.floor(iterations * 0.95);
  const p99Index = Math.floor(iterations * 0.99);

  return {
    p50: durations[p50Index],
    p95: durations[p95Index],
    p99: durations[p99Index],
    min: durations[0],
    max: durations[iterations - 1],
    avg: durations.reduce((a, b) => a + b, 0) / iterations,
    iterations,
  };
}

/**
 * Format performance results for display
 */
export function formatPerformanceResult(result: PerformanceResult): string {
  const lines: string[] = [];
  lines.push(`Duration: ${result.duration.toFixed(2)}ms`);

  if (result.memoryUsed) {
    const memoryMB = result.memoryUsed / 1024 / 1024;
    lines.push(`Memory: ${memoryMB.toFixed(2)}MB`);
  }

  if (result.iterations && result.iterations > 1) {
    lines.push(`Iterations: ${result.iterations}`);
  }

  return lines.join(', ');
}

/**
 * TypeScript declaration merging for custom matchers
 */
declare module 'vitest' {
  interface Assertion<T = any> {
    toMeetPerformanceThreshold(threshold: PerformanceThreshold): T;
    toBeWithinBaselineRange(baseline: PerformanceBaseline, tolerance?: number): T;
    toMeetCacheHitRate(minHitRate: number): T;
  }
  interface AsymmetricMatchersContaining {
    toMeetPerformanceThreshold(threshold: PerformanceThreshold): any;
    toBeWithinBaselineRange(baseline: PerformanceBaseline, tolerance?: number): any;
    toMeetCacheHitRate(minHitRate: number): any;
  }
}
