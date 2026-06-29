// SPDX-License-Identifier: EUPL-1.2
/**
 * Metrics Collection Service
 *
 * Prometheus-style metrics collection for PersonalFlow CRM.
 * Tracks counters, histograms, gauges, and summaries with labels.
 *
 * Implementation is split across ./metrics/: type definitions
 * (metricTypes), pure label/percentile helpers (metricFormatters),
 * Prometheus/JSON exporters (metricExporters), and the default metric
 * definitions (defaultMetrics). This module owns the registry and the
 * recording API.
 */

import { BaseService } from './BaseService';
import { ServiceResult } from '../types/services';
import { DatabaseService as DatabaseServiceType } from '../types/services';
import type { RepositoryManager } from '../repositories/RepositoryManager';

import { DEFAULT_METRIC_DEFINITIONS } from './metrics/defaultMetrics';
import { buildLabelKey } from './metrics/metricFormatters';
import {
  exportJSON as exportJSONRegistry,
  exportPrometheus as exportPrometheusRegistry,
} from './metrics/metricExporters';
import {
  DEFAULT_HISTOGRAM_BUCKETS,
  type CounterMetric,
  type GaugeMetric,
  type HistogramMetric,
  type Metric,
  type MetricEntry,
  type MetricLabels,
  type SummaryMetric,
} from './metrics/metricTypes';

// Re-export the public type surface so existing import paths keep working.
export type {
  CounterMetric,
  GaugeMetric,
  HistogramMetric,
  Metric,
  MetricLabels,
  MetricType,
  SummaryMetric,
} from './metrics/metricTypes';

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
   * Register the default system metric set (see ./metrics/defaultMetrics).
   */
  private registerDefaultMetrics(): void {
    for (const def of DEFAULT_METRIC_DEFINITIONS) {
      switch (def.kind) {
        case 'counter':
          this.registerCounter(def.name, def.help, def.labels);
          break;
        case 'histogram':
          this.registerHistogram(def.name, def.help, def.labels);
          break;
        case 'gauge':
          this.registerGauge(def.name, def.help, def.labels);
          break;
      }
    }
  }

  /**
   * Register a counter metric
   */
  registerCounter(
    name: string,
    help: string,
    _labelNames: string[] = []
  ): ServiceResult<void> {
    return this.registerMetric(name, 'counter', help);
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
    return this.registerMetric(name, 'histogram', help);
  }

  /**
   * Register a gauge metric
   */
  registerGauge(
    name: string,
    help: string,
    _labelNames: string[] = []
  ): ServiceResult<void> {
    return this.registerMetric(name, 'gauge', help);
  }

  /**
   * Register a summary metric
   */
  registerSummary(
    name: string,
    help: string,
    _labelNames: string[] = []
  ): ServiceResult<void> {
    return this.registerMetric(name, 'summary', help);
  }

  /**
   * Shared registration: rejects duplicates, otherwise creates an empty entry.
   */
  private registerMetric(
    name: string,
    type: MetricEntry['type'],
    help: string
  ): ServiceResult<void> {
    if (this.registry.has(name)) {
      return {
        success: false,
        error: `Metric ${name} already registered`,
      };
    }

    this.registry.set(name, {
      type,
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
    const entry = this.requireEntry(name, 'counter');
    if (!entry.success || !entry.data) {
      return { success: false, error: entry.error };
    }

    const labelKey = this.getLabelKey(labels);
    const metric = entry.data.metrics.get(labelKey) as
      | CounterMetric
      | undefined;

    if (metric) {
      metric.value += value;
    } else {
      entry.data.metrics.set(labelKey, {
        type: 'counter',
        name,
        help: entry.data.help,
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
    const entry = this.requireEntry(name, 'histogram');
    if (!entry.success || !entry.data) {
      return { success: false, error: entry.error };
    }

    const labelKey = this.getLabelKey(labels);
    let metric = entry.data.metrics.get(labelKey) as
      | HistogramMetric
      | undefined;

    if (!metric) {
      metric = {
        type: 'histogram',
        name,
        help: entry.data.help,
        buckets: new Map(DEFAULT_HISTOGRAM_BUCKETS.map((b) => [b, 0])),
        sum: 0,
        count: 0,
        labels: { ...this.defaultLabels, ...labels },
      };
      entry.data.metrics.set(labelKey, metric);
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
    const entry = this.requireEntry(name, 'gauge');
    if (!entry.success || !entry.data) {
      return { success: false, error: entry.error };
    }

    const labelKey = this.getLabelKey(labels);
    entry.data.metrics.set(labelKey, {
      type: 'gauge',
      name,
      help: entry.data.help,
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
    const entry = this.requireEntry(name, 'gauge');
    if (!entry.success || !entry.data) {
      return { success: false, error: entry.error };
    }

    const labelKey = this.getLabelKey(labels);
    const metric = entry.data.metrics.get(labelKey) as GaugeMetric | undefined;

    if (metric) {
      metric.value += value;
    } else {
      entry.data.metrics.set(labelKey, {
        type: 'gauge',
        name,
        help: entry.data.help,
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
    const entry = this.requireEntry(name, 'summary');
    if (!entry.success || !entry.data) {
      return { success: false, error: entry.error };
    }

    const labelKey = this.getLabelKey(labels);
    let metric = entry.data.metrics.get(labelKey) as SummaryMetric | undefined;

    if (!metric) {
      metric = {
        type: 'summary',
        name,
        help: entry.data.help,
        values: [],
        sum: 0,
        count: 0,
        labels: { ...this.defaultLabels, ...labels },
      };
      entry.data.metrics.set(labelKey, metric);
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
   * Resolve a registry entry, validating that it exists and matches the
   * expected metric type.
   */
  private requireEntry(
    name: string,
    type: MetricEntry['type']
  ): ServiceResult<MetricEntry> {
    const entry = this.registry.get(name);
    if (!entry) {
      return { success: false, error: `Metric ${name} not registered` };
    }
    if (entry.type !== type) {
      return { success: false, error: `Metric ${name} is not a ${type}` };
    }
    return { success: true, data: entry };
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
    return { success: true, data: exportPrometheusRegistry(this.registry) };
  }

  /**
   * Export metrics as JSON
   */
  exportJSON(): ServiceResult<Record<string, any>> {
    return { success: true, data: exportJSONRegistry(this.registry) };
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
   * Generate a label key from labels (merged with default labels).
   */
  private getLabelKey(labels: MetricLabels): string {
    return buildLabelKey(labels, this.defaultLabels);
  }
}

/**
 * Global metrics instance
 */
export const metrics = new MetricsCollectionService();
