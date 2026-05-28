// SPDX-License-Identifier: EUPL-1.2
/**
 * Metrics Middleware
 *
 * Decorators and helpers for automatic metrics collection
 */

import { metrics, MetricLabels } from '../../services/MetricsCollectionService';
import { RequestContext } from '../../types/RequestContext';

/**
 * Options for metrics decorator
 */
export interface MetricsMethodOptions {
  /** Metric name prefix */
  metricPrefix?: string;
  /** Service name */
  service: string;
  /** Operation name (defaults to method name) */
  operation?: string;
  /** Additional labels */
  labels?: MetricLabels;
  /** Track duration histogram */
  trackDuration?: boolean;
  /** Track request counter */
  trackRequests?: boolean;
  /** Track errors */
  trackErrors?: boolean;
}

/**
 * Decorator for automatic metrics collection
 *
 * @example
 * ```typescript
 * class EntityService {
 *   @TrackMetrics({ service: 'EntityService', trackDuration: true })
 *   async createEntity(data: any, context: RequestContext) {
 *     // Automatically tracked:
 *     // - service_requests_total{service="EntityService",operation="createEntity",status="success"}
 *     // - service_request_duration_ms{service="EntityService",operation="createEntity"}
 *   }
 * }
 * ```
 */
export function TrackMetrics(options: MetricsMethodOptions) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;
    const operationName = options.operation || propertyKey;

    descriptor.value = async function (...args: any[]) {
      const startTime = performance.now();
      const labels: MetricLabels = {
        service: options.service,
        operation: operationName,
        ...options.labels,
      };

      // Track request counter
      if (options.trackRequests !== false) {
        metrics.incrementCounter('service_requests_total', {
          ...labels,
          status: 'started',
        });
      }

      try {
        // Execute method
        const result = await originalMethod.apply(this, args);

        // Track duration
        if (options.trackDuration !== false) {
          const duration = performance.now() - startTime;
          metrics.recordHistogram(
            'service_request_duration_ms',
            duration,
            labels
          );
        }

        // Track success
        if (options.trackRequests !== false) {
          const status =
            typeof result === 'object' &&
            result &&
            'success' in result &&
            result.success
              ? 'success'
              : 'completed';

          metrics.incrementCounter('service_requests_total', {
            ...labels,
            status,
          });
        }

        return result;
      } catch (error) {
        // Track error
        if (options.trackErrors !== false) {
          metrics.incrementCounter('errors_total', {
            service: options.service,
            error_type: (error as Error).name,
          });

          metrics.incrementCounter('service_requests_total', {
            ...labels,
            status: 'error',
          });
        }

        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * Track Knowledge Graph operation
 */
export function trackKGOperation(
  operation: 'create' | 'update' | 'delete' | 'query',
  entityType: string,
  duration?: number
): void {
  // Increment counter
  const counterName =
    operation === 'query'
      ? 'kg_queries_total'
      : `kg_entity_${operation}d_total`;

  metrics.incrementCounter(counterName, { type: entityType });

  // Track duration if provided
  if (duration !== undefined) {
    metrics.recordHistogram('kg_operation_duration_ms', duration, {
      service: 'KnowledgeGraph',
      operation,
      type: entityType,
    });
  }
}

/**
 * Track IPC request
 */
export function trackIPCRequest(
  channel: string,
  duration: number,
  status: 'success' | 'error'
): void {
  metrics.incrementCounter('ipc_requests_total', { channel, status });
  metrics.recordHistogram('ipc_request_duration_ms', duration, { channel });
}

/**
 * Track database query
 */
export function trackDatabaseQuery(
  operation: 'query' | 'insert' | 'update' | 'delete',
  table: string,
  duration: number
): void {
  metrics.incrementCounter('db_queries_total', { operation, table });
  metrics.recordHistogram('db_query_duration_ms', duration, { operation });
}

/**
 * Track cache operation
 */
export function trackCacheMetrics(
  service: string,
  size: number,
  hitRate: number
): void {
  metrics.setGauge('kg_cache_size', size, { service });
  metrics.setGauge('kg_cache_hit_rate', hitRate, { service });
}

/**
 * Track AI inference
 */
export function trackAIInference(
  model: string,
  duration: number,
  success: boolean = true
): void {
  metrics.incrementCounter('ai_inference_total', {
    model,
    status: success ? 'success' : 'error',
  });
  metrics.recordHistogram('ai_inference_duration_ms', duration, { model });
}

/**
 * Wrapper for IPC handlers with automatic metrics
 */
export function withIPCMetrics<TParams, TResult>(
  channel: string,
  handler: (
    params: TParams,
    event: any,
    context: RequestContext
  ) => Promise<TResult>
) {
  return async (
    params: TParams,
    event: any,
    context: RequestContext
  ): Promise<TResult> => {
    const startTime = performance.now();

    try {
      const result = await handler(params, event, context);
      const duration = performance.now() - startTime;

      trackIPCRequest(channel, duration, 'success');

      return result;
    } catch (error) {
      const duration = performance.now() - startTime;
      trackIPCRequest(channel, duration, 'error');

      throw error;
    }
  };
}

/**
 * Wrapper for database operations with automatic metrics
 */
export async function withDatabaseMetrics<T>(
  operation: 'query' | 'insert' | 'update' | 'delete',
  table: string,
  fn: () => Promise<T>
): Promise<T> {
  const startTime = performance.now();

  try {
    const result = await fn();
    const duration = performance.now() - startTime;

    trackDatabaseQuery(operation, table, duration);

    return result;
  } catch (error) {
    const duration = performance.now() - startTime;
    trackDatabaseQuery(operation, table, duration);

    throw error;
  }
}

/**
 * Timer helper for manual duration tracking
 */
export class MetricsTimer {
  private startTime: number;
  private metricName: string;
  private labels: MetricLabels;

  constructor(metricName: string, labels: MetricLabels = {}) {
    this.startTime = performance.now();
    this.metricName = metricName;
    this.labels = labels;
  }

  /**
   * Stop timer and record histogram
   */
  stop(): number {
    const duration = performance.now() - this.startTime;
    metrics.recordHistogram(this.metricName, duration, this.labels);
    return duration;
  }

  /**
   * Get elapsed time without stopping
   */
  elapsed(): number {
    return performance.now() - this.startTime;
  }
}

/**
 * Create a timer
 */
export function startTimer(
  metricName: string,
  labels: MetricLabels = {}
): MetricsTimer {
  return new MetricsTimer(metricName, labels);
}

/**
 * Helper to track batch operations
 */
export function trackBatchOperation(options: {
  operation: string;
  service: string;
  batchSize: number;
  duration: number;
  successCount: number;
  failureCount: number;
}): void {
  const {
    operation,
    service,
    batchSize,
    duration,
    successCount,
    failureCount,
  } = options;
  // Track total items processed
  metrics.incrementCounter(
    'batch_items_processed_total',
    {
      service,
      operation,
      status: 'success',
    },
    successCount
  );

  metrics.incrementCounter(
    'batch_items_processed_total',
    {
      service,
      operation,
      status: 'failure',
    },
    failureCount
  );

  // Track batch duration
  metrics.recordHistogram('batch_operation_duration_ms', duration, {
    service,
    operation,
  });

  // Track average time per item
  const avgPerItem = duration / batchSize;
  metrics.recordHistogram('batch_item_duration_ms', avgPerItem, {
    service,
    operation,
  });
}

/**
 * Helper to track relation creation
 */
export function trackRelationCreation(
  relationType: string,
  duration?: number
): void {
  metrics.incrementCounter('kg_relation_created_total', { type: relationType });

  if (duration !== undefined) {
    metrics.recordHistogram('kg_operation_duration_ms', duration, {
      service: 'KnowledgeGraph',
      operation: 'relation_create',
      type: relationType,
    });
  }
}

/**
 * Helper to track search operations
 */
export function trackSearchOperation(
  searchType: 'semantic' | 'keyword' | 'duplicate' | 'hybrid',
  resultCount: number,
  duration: number
): void {
  metrics.incrementCounter('search_queries_total', {
    type: searchType,
  });

  metrics.recordHistogram('search_duration_ms', duration, {
    type: searchType,
  });

  metrics.recordSummary('search_results_count', resultCount, {
    type: searchType,
  });
}
