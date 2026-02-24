// SPDX-License-Identifier: EUPL-1.2
/**
 * Metrics Utilities
 *
 * Centralized exports for metrics collection and tracking
 */

// Export metrics service
export {
  metrics,
  MetricsCollectionService,
} from '../../services/MetricsCollectionService';
export type {
  MetricType,
  MetricLabels,
  CounterMetric,
  HistogramMetric,
  GaugeMetric,
  SummaryMetric,
  Metric,
} from '../../services/MetricsCollectionService';

// Export middleware
export * from './MetricsMiddleware';
