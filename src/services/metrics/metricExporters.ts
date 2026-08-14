// SPDX-License-Identifier: EUPL-1.2
/**
 * Metric exporters — render a metric registry into Prometheus text format or a
 * JSON-friendly object. Pure functions over the registry; no instance state.
 */

import { formatLabels, percentile } from './metricFormatters';
import type {
  HistogramMetric,
  MetricEntry,
  SummaryMetric,
} from './metricTypes';

type Registry = ReadonlyMap<string, MetricEntry>;

/**
 * Export metrics in Prometheus text exposition format.
 */
export const exportPrometheus = (registry: Registry): string => {
  const lines: string[] = [];

  for (const [name, entry] of registry.entries()) {
    // Add HELP and TYPE
    lines.push(`# HELP ${name} ${entry.help}`);
    lines.push(`# TYPE ${name} ${entry.type}`);

    for (const metric of entry.metrics.values()) {
      switch (metric.type) {
        case 'counter':
        case 'gauge':
          lines.push(
            `${metric.name}${formatLabels(metric.labels)} ${metric.value}`
          );
          break;

        case 'histogram': {
          const hist = metric as HistogramMetric;
          // Buckets
          for (const [bucket, count] of hist.buckets.entries()) {
            lines.push(
              `${hist.name}_bucket${formatLabels({ ...hist.labels, le: String(bucket) })} ${count}`
            );
          }
          // +Inf bucket
          lines.push(
            `${hist.name}_bucket${formatLabels({ ...hist.labels, le: '+Inf' })} ${hist.count}`
          );
          // Sum and count
          lines.push(
            `${hist.name}_sum${formatLabels(hist.labels)} ${hist.sum}`
          );
          lines.push(
            `${hist.name}_count${formatLabels(hist.labels)} ${hist.count}`
          );
          break;
        }

        case 'summary': {
          const summ = metric as SummaryMetric;
          // Calculate percentiles
          const sorted = [...summ.values].sort((a, b) => a - b);
          const p50 = percentile(sorted, 0.5);
          const p95 = percentile(sorted, 0.95);
          const p99 = percentile(sorted, 0.99);

          lines.push(
            `${summ.name}${formatLabels({ ...summ.labels, quantile: '0.5' })} ${p50}`
          );
          lines.push(
            `${summ.name}${formatLabels({ ...summ.labels, quantile: '0.95' })} ${p95}`
          );
          lines.push(
            `${summ.name}${formatLabels({ ...summ.labels, quantile: '0.99' })} ${p99}`
          );
          lines.push(
            `${summ.name}_sum${formatLabels(summ.labels)} ${summ.sum}`
          );
          lines.push(
            `${summ.name}_count${formatLabels(summ.labels)} ${summ.count}`
          );
          break;
        }
      }
    }

    lines.push(''); // Empty line between metrics
  }

  return lines.join('\n');
};

/**
 * Export metrics as a JSON-friendly object (histogram bucket Maps become plain
 * objects).
 */
export const exportJSON = (registry: Registry): Record<string, any> => {
  const metrics: Record<string, any> = {};

  for (const [name, entry] of registry.entries()) {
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

  return metrics;
};
