// SPDX-License-Identifier: EUPL-1.2
/**
 * Metric type definitions and shared constants for the metrics collection
 * subsystem (Prometheus-style counters, histograms, gauges, summaries).
 */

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
export interface MetricEntry {
  type: MetricType;
  help: string;
  metrics: Map<string, Metric>; // labelKey -> metric
}

/**
 * Default histogram buckets (in milliseconds for duration)
 */
export const DEFAULT_HISTOGRAM_BUCKETS = [
  1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000,
];
