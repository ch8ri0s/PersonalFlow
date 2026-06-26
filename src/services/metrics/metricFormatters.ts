// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure formatting / math helpers for metrics: deterministic label keys,
 * Prometheus label rendering, and percentile calculation.
 */

import type { MetricLabels } from './metricTypes';

/**
 * Generate a deterministic label key from labels merged with default labels.
 * Keys are sorted so the same label set always maps to the same key.
 */
export const buildLabelKey = (
  labels: MetricLabels,
  defaultLabels: MetricLabels
): string => {
  const allLabels = { ...defaultLabels, ...labels };
  const sortedKeys = Object.keys(allLabels).sort((a, b) => a.localeCompare(b));
  return sortedKeys.map((k) => `${k}="${allLabels[k]}"`).join(',');
};

/**
 * Format labels for Prometheus export. Returns an empty string when there are
 * no labels, otherwise a `{k="v",...}` block with quotes escaped.
 */
export const formatLabels = (labels: MetricLabels): string => {
  if (Object.keys(labels).length === 0) {
    return '';
  }

  const pairs = Object.entries(labels).map(
    ([k, v]) => `${k}="${v.replace(/"/g, '\\"')}"`
  );
  return `{${pairs.join(',')}}`;
};

/**
 * Calculate a percentile from a pre-sorted ascending array.
 */
export const percentile = (sorted: number[], p: number): number => {
  if (sorted.length === 0) return 0;

  const index = Math.ceil(sorted.length * p) - 1;
  return sorted[Math.max(0, Math.min(index, sorted.length - 1))];
};
