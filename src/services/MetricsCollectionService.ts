// SPDX-License-Identifier: EUPL-1.2
/**
 * Metrics Collection Service
 *
 * Prometheus-style metrics collection for PersonalFlow CRM.
 * Tracks counters, histograms, gauges, and summaries with labels.
 */

/* eslint-disable max-lines */

import { BaseService } from './BaseService';
import { ServiceResult } from '../types/services';
import { DatabaseService as DatabaseServiceType } from '../types/services';
import type { RepositoryManager } from '../repositories/RepositoryManager';

/**
 * Metric types
 */
export type MetricType = 'counter' | 'histogram' | 'gauge' | 'summary';

/**
 * Metric labels for dimensionality
 */
export type MetricLabels = Record<string, string>;

/**
 * Counter metric - monotonically increasing value
 */
export interface CounterMetric {
  type: 'counter';
  name: string;
  help: string;
  value: number;
  labels: MetricLabels;
}

/**
 * Histogram metric - distribution of values
 */
export interface HistogramMetric {
  type: 'histogram';
  name: string;
  help: string;
  buckets: Map<number, number>; // bucket -> count
  sum: number;
  count: number;
  labels: MetricLabels;
}

/**
 * Gauge metric - value that can go up or down
 */
export interface GaugeMetric {
  type: 'gauge';
  name: string;
  help: string;
  value: number;
  labels: MetricLabels;
}

/**
 * Summary metric - percentiles and totals
 */
export interface SummaryMetric {
  type: 'summary';
  name: string;
  help: string;
  values: number[];
  sum: number;
  count: number;
  labels: MetricLabels;
}

/**
 * Union type for all metrics
 */
export type Metric =
  | CounterMetric
  | HistogramMetric
  | GaugeMetric
  | SummaryMetric;

/**
 * Metric registry entry
 */
interface MetricEntry {
  type: MetricType;
  help: string;
  metrics: Map<string, Metric>; // labelKey -> metric
}

/**
 * Default histogram buckets (in milliseconds for duration)
 */
const DEFAULT_HISTOGRAM_BUCKETS = [
  1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000,
];

/**
 * Metrics collection service
 */
export class MetricsCollectionService extends BaseService {
  private registry: Map<string, MetricEntry> = new Map();
  private defaultLabels: MetricLabels = {};

  constructor(
    db?: DatabaseServiceType,
    repositoryManager?: RepositoryManager,
    defaultLabels?: MetricLabels
  ) {
    super('MetricsCollectionService', db, repositoryManager);
    this.defaultLabels = defaultLabels || {};
  }

  /**
   * Required by BaseService
   */
  protected async initializeService(): Promise<void> {
    // Register default metrics
    this.registerDefaultMetrics();
  }

  /**
   * Register default system metrics
   */
  private registerDefaultMetrics(): void {
    // Knowledge Graph metrics
    this.registerCounter('kg_entity_created_total', 'Total entities created', [
      'type',
    ]);
    this.registerCounter('kg_entity_updated_total', 'Total entities updated', [
      'type',
    ]);
    this.registerCounter('kg_entity_deleted_total', 'Total entities deleted', [
      'type',
    ]);
    this.registerCounter(
      'kg_relation_created_total',
      'Total relations created',
      ['type']
    );

    this.registerHistogram(
      'kg_operation_duration_ms',
      'Knowledge Graph operation duration in milliseconds',
      ['service', 'operation']
    );

    this.registerGauge('kg_cache_size', 'Current cache size', ['service']);
    this.registerGauge('kg_cache_hit_rate', 'Cache hit rate', ['service']);

    // Service metrics
    this.registerCounter('service_requests_total', 'Total service requests', [
      'service',
      'operation',
      'status',
    ]);
    this.registerHistogram(
      'service_request_duration_ms',
      'Service request duration',
      ['service', 'operation']
    );

    // IPC metrics
    this.registerCounter('ipc_requests_total', 'Total IPC requests', [
      'channel',
      'status',
    ]);
    this.registerHistogram('ipc_request_duration_ms', 'IPC request duration', [
      'channel',
    ]);

    // Database metrics
    this.registerCounter('db_queries_total', 'Total database queries', [
      'operation',
      'table',
    ]);
    this.registerHistogram('db_query_duration_ms', 'Database query duration', [
      'operation',
    ]);
    this.registerGauge(
      'db_connection_pool_size',
      'Database connection pool size'
    );

    // Error metrics
    this.registerCounter('errors_total', 'Total errors', [
      'service',
      'error_type',
    ]);

    // AI metrics
    this.registerCounter('ai_inference_total', 'Total AI inferences', [
      'model',
    ]);
    this.registerHistogram(
      'ai_inference_duration_ms',
      'AI inference duration',
      ['model']
    );
  }

  /**
   * Register a counter metric
   */
  registerCounter(
    name: string,
    help: string,
    _labelNames: string[] = []
  ): ServiceResult<void> {
    if (this.registry.has(name)) {
      return {
        success: false,
        error: `Metric ${name} already registered`,
      };
    }

    this.registry.set(name, {
      type: 'counter',
      help,
      metrics: new Map(),
    });

    return { success: true };
  }

  /**
   * Register a histogram metric
   */
  registerHistogram(
    name: string,
    help: string,
    _labelNames: string[] = [],
    _buckets: number[] = DEFAULT_HISTOGRAM_BUCKETS
  ): ServiceResult<void> {
    if (this.registry.has(name)) {
      return {
        success: false,
        error: `Metric ${name} already registered`,
      };
    }

    this.registry.set(name, {
      type: 'histogram',
      help,
      metrics: new Map(),
    });

    return { success: true };
  }

  /**
   * Register a gauge metric
   */
  registerGauge(
    name: string,
    help: string,
    _labelNames: string[] = []
  ): ServiceResult<void> {
    if (this.registry.has(name)) {
      return {
        success: false,
        error: `Metric ${name} already registered`,
      };
    }

    this.registry.set(name, {
      type: 'gauge',
      help,
      metrics: new Map(),
    });

    return { success: true };
  }

  /**
   * Register a summary metric
   */
  registerSummary(
    name: string,
    help: string,
    _labelNames: string[] = []
  ): ServiceResult<void> {
    if (this.registry.has(name)) {
      return {
        success: false,
        error: `Metric ${name} already registered`,
      };
    }

    this.registry.set(name, {
      type: 'summary',
      help,
      metrics: new Map(),
    });

    return { success: true };
  }

  /**
   * Increment a counter
   */
  incrementCounter(
    name: string,
    labels: MetricLabels = {},
    value: number = 1
  ): ServiceResult<void> {
    const entry = this.registry.get(name);
    if (!entry) {
      return {
        success: false,
        error: `Metric ${name} not registered`,
      };
    }

    if (entry.type !== 'counter') {
      return {
        success: false,
        error: `Metric ${name} is not a counter`,
      };
    }

    const labelKey = this.getLabelKey(labels);
    const metric = entry.metrics.get(labelKey) as CounterMetric | undefined;

    if (metric) {
      metric.value += value;
    } else {
      entry.metrics.set(labelKey, {
        type: 'counter',
        name,
        help: entry.help,
        value,
        labels: { ...this.defaultLabels, ...labels },
      });
    }

    return { success: true };
  }

  /**
   * Record a histogram value
   */
  recordHistogram(
    name: string,
    value: number,
    labels: MetricLabels = {}
  ): ServiceResult<void> {
    const entry = this.registry.get(name);
    if (!entry) {
      return {
        success: false,
        error: `Metric ${name} not registered`,
      };
    }

    if (entry.type !== 'histogram') {
      return {
        success: false,
        error: `Metric ${name} is not a histogram`,
      };
    }

    const labelKey = this.getLabelKey(labels);
    let metric = entry.metrics.get(labelKey) as HistogramMetric | undefined;

    if (!metric) {
      metric = {
        type: 'histogram',
        name,
        help: entry.help,
        buckets: new Map(DEFAULT_HISTOGRAM_BUCKETS.map((b) => [b, 0])),
        sum: 0,
        count: 0,
        labels: { ...this.defaultLabels, ...labels },
      };
      entry.metrics.set(labelKey, metric);
    }

    // Update buckets
    for (const bucket of DEFAULT_HISTOGRAM_BUCKETS) {
      if (value <= bucket) {
        metric.buckets.set(bucket, (metric.buckets.get(bucket) || 0) + 1);
      }
    }

    metric.sum += value;
    metric.count += 1;

    return { success: true };
  }

  /**
   * Set a gauge value
   */
  setGauge(
    name: string,
    value: number,
    labels: MetricLabels = {}
  ): ServiceResult<void> {
    const entry = this.registry.get(name);
    if (!entry) {
      return {
        success: false,
        error: `Metric ${name} not registered`,
      };
    }

    if (entry.type !== 'gauge') {
      return {
        success: false,
        error: `Metric ${name} is not a gauge`,
      };
    }

    const labelKey = this.getLabelKey(labels);
    entry.metrics.set(labelKey, {
      type: 'gauge',
      name,
      help: entry.help,
      value,
      labels: { ...this.defaultLabels, ...labels },
    });

    return { success: true };
  }

  /**
   * Increment a gauge
   */
  incrementGauge(
    name: string,
    labels: MetricLabels = {},
    value: number = 1
  ): ServiceResult<void> {
    const entry = this.registry.get(name);
    if (!entry) {
      return {
        success: false,
        error: `Metric ${name} not registered`,
      };
    }

    if (entry.type !== 'gauge') {
      return {
        success: false,
        error: `Metric ${name} is not a gauge`,
      };
    }

    const labelKey = this.getLabelKey(labels);
    const metric = entry.metrics.get(labelKey) as GaugeMetric | undefined;

    if (metric) {
      metric.value += value;
    } else {
      entry.metrics.set(labelKey, {
        type: 'gauge',
        name,
        help: entry.help,
        value,
        labels: { ...this.defaultLabels, ...labels },
      });
    }

    return { success: true };
  }

  /**
   * Decrement a gauge
   */
  decrementGauge(
    name: string,
    labels: MetricLabels = {},
    value: number = 1
  ): ServiceResult<void> {
    return this.incrementGauge(name, labels, -value);
  }

  /**
   * Record a summary value
   */
  recordSummary(
    name: string,
    value: number,
    labels: MetricLabels = {}
  ): ServiceResult<void> {
    const entry = this.registry.get(name);
    if (!entry) {
      return {
        success: false,
        error: `Metric ${name} not registered`,
      };
    }

    if (entry.type !== 'summary') {
      return {
        success: false,
        error: `Metric ${name} is not a summary`,
      };
    }

    const labelKey = this.getLabelKey(labels);
    let metric = entry.metrics.get(labelKey) as SummaryMetric | undefined;

    if (!metric) {
      metric = {
        type: 'summary',
        name,
        help: entry.help,
        values: [],
        sum: 0,
        count: 0,
        labels: { ...this.defaultLabels, ...labels },
      };
      entry.metrics.set(labelKey, metric);
    }

    metric.values.push(value);
    metric.sum += value;
    metric.count += 1;

    // Keep only last 1000 values
    if (metric.values.length > 1000) {
      metric.values.shift();
    }

    return { success: true };
  }

  /**
   * Get a specific metric
   */
  getMetric(name: string, labels: MetricLabels = {}): ServiceResult<Metric> {
    const entry = this.registry.get(name);
    if (!entry) {
      return {
        success: false,
        error: `Metric ${name} not registered`,
      };
    }

    const labelKey = this.getLabelKey(labels);
    const metric = entry.metrics.get(labelKey);

    if (!metric) {
      return {
        success: false,
        error: `Metric ${name} with labels ${labelKey} not found`,
      };
    }

    return {
      success: true,
      data: metric,
    };
  }

  /**
   * Get all metrics
   */
  getAllMetrics(): ServiceResult<Metric[]> {
    const allMetrics: Metric[] = [];

    for (const entry of this.registry.values()) {
      for (const metric of entry.metrics.values()) {
        allMetrics.push(metric);
      }
    }

    return {
      success: true,
      data: allMetrics,
    };
  }

  /**
   * Export metrics in Prometheus format
   */
  exportPrometheus(): ServiceResult<string> {
    const lines: string[] = [];

    for (const [name, entry] of this.registry.entries()) {
      // Add HELP and TYPE
      lines.push(`# HELP ${name} ${entry.help}`);
      lines.push(`# TYPE ${name} ${entry.type}`);

      for (const metric of entry.metrics.values()) {
        switch (metric.type) {
          case 'counter':
          case 'gauge':
            lines.push(
              `${metric.name}${this.formatLabels(metric.labels)} ${metric.value}`
            );
            break;

          case 'histogram': {
            const hist = metric as HistogramMetric;
            // Buckets
            for (const [bucket, count] of hist.buckets.entries()) {
              lines.push(
                `${hist.name}_bucket${this.formatLabels({ ...hist.labels, le: String(bucket) })} ${count}`
              );
            }
            // +Inf bucket
            lines.push(
              `${hist.name}_bucket${this.formatLabels({ ...hist.labels, le: '+Inf' })} ${hist.count}`
            );
            // Sum and count
            lines.push(
              `${hist.name}_sum${this.formatLabels(hist.labels)} ${hist.sum}`
            );
            lines.push(
              `${hist.name}_count${this.formatLabels(hist.labels)} ${hist.count}`
            );
            break;
          }

          case 'summary': {
            const summ = metric as SummaryMetric;
            // Calculate percentiles
            const sorted = [...summ.values].sort((a, b) => a - b);
            const p50 = this.percentile(sorted, 0.5);
            const p95 = this.percentile(sorted, 0.95);
            const p99 = this.percentile(sorted, 0.99);

            lines.push(
              `${summ.name}${this.formatLabels({ ...summ.labels, quantile: '0.5' })} ${p50}`
            );
            lines.push(
              `${summ.name}${this.formatLabels({ ...summ.labels, quantile: '0.95' })} ${p95}`
            );
            lines.push(
              `${summ.name}${this.formatLabels({ ...summ.labels, quantile: '0.99' })} ${p99}`
            );
            lines.push(
              `${summ.name}_sum${this.formatLabels(summ.labels)} ${summ.sum}`
            );
            lines.push(
              `${summ.name}_count${this.formatLabels(summ.labels)} ${summ.count}`
            );
            break;
          }
        }
      }

      lines.push(''); // Empty line between metrics
    }

    return {
      success: true,
      data: lines.join('\n'),
    };
  }

  /**
   * Export metrics as JSON
   */
  exportJSON(): ServiceResult<Record<string, any>> {
    const metrics: Record<string, any> = {};

    for (const [name, entry] of this.registry.entries()) {
      metrics[name] = {
        type: entry.type,
        help: entry.help,
        metrics: Array.from(entry.metrics.values()).map((metric) => {
          if (metric.type === 'histogram') {
            const hist = metric as HistogramMetric;
            return {
              ...metric,
              buckets: Object.fromEntries(hist.buckets),
            };
          }
          return metric;
        }),
      };
    }

    return {
      success: true,
      data: metrics,
    };
  }

  /**
   * Reset all metrics
   */
  reset(): ServiceResult<void> {
    for (const entry of this.registry.values()) {
      entry.metrics.clear();
    }

    return { success: true };
  }

  /**
   * Reset a specific metric
   */
  resetMetric(name: string): ServiceResult<void> {
    const entry = this.registry.get(name);
    if (!entry) {
      return {
        success: false,
        error: `Metric ${name} not registered`,
      };
    }

    entry.metrics.clear();

    return { success: true };
  }

  /**
   * Generate a label key from labels
   */
  private getLabelKey(labels: MetricLabels): string {
    const allLabels = { ...this.defaultLabels, ...labels };
    const sortedKeys = Object.keys(allLabels).sort();
    return sortedKeys.map((k) => `${k}="${allLabels[k]}"`).join(',');
  }

  /**
   * Format labels for Prometheus export
   */
  private formatLabels(labels: MetricLabels): string {
    if (Object.keys(labels).length === 0) {
      return '';
    }

    const pairs = Object.entries(labels).map(
      ([k, v]) => `${k}="${v.replace(/"/g, '\\"')}"`
    );
    return `{${pairs.join(',')}}`;
  }

  /**
   * Calculate percentile from sorted array
   */
  private percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;

    const index = Math.ceil(sorted.length * p) - 1;
    return sorted[Math.max(0, Math.min(index, sorted.length - 1))];
  }
}

/**
 * Global metrics instance
 */
export const metrics = new MetricsCollectionService();
