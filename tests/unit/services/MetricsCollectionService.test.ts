// SPDX-License-Identifier: EUPL-1.2
/**
 * Characterization tests for MetricsCollectionService.
 *
 * These capture the CURRENT behavior of the metrics service (counters,
 * gauges, histograms, summaries, label keys, and the format-sensitive
 * Prometheus / JSON exporters) so the slices/extraction refactor can be
 * proven behavior-preserving. They must stay green before and after.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  MetricsCollectionService,
  type HistogramMetric,
  type SummaryMetric,
} from '../../../src/services/MetricsCollectionService';

const make = (defaultLabels?: Record<string, string>) =>
  new MetricsCollectionService(undefined, undefined, defaultLabels);

describe('MetricsCollectionService', () => {
  let svc: MetricsCollectionService;

  beforeEach(() => {
    svc = make();
  });

  describe('registration', () => {
    it('registers a counter and rejects duplicates', () => {
      expect(svc.registerCounter('c', 'help', ['a']).success).toBe(true);
      const dup = svc.registerCounter('c', 'help2');
      expect(dup.success).toBe(false);
      expect(dup.error).toBe('Metric c already registered');
    });

    it('registers histogram, gauge, summary independently', () => {
      expect(svc.registerHistogram('h', 'h help').success).toBe(true);
      expect(svc.registerGauge('g', 'g help').success).toBe(true);
      expect(svc.registerSummary('s', 's help').success).toBe(true);
    });
  });

  describe('counters', () => {
    beforeEach(() => svc.registerCounter('reqs', 'requests', ['route']));

    it('creates then accumulates by label set', () => {
      expect(svc.incrementCounter('reqs', { route: '/a' }).success).toBe(true);
      svc.incrementCounter('reqs', { route: '/a' }, 4);
      const m = svc.getMetric('reqs', { route: '/a' });
      expect(m.success).toBe(true);
      expect(m.data).toMatchObject({ type: 'counter', value: 5 });
    });

    it('errors when not registered or wrong type', () => {
      expect(svc.incrementCounter('missing').error).toBe(
        'Metric missing not registered'
      );
      svc.registerGauge('agauge', 'g');
      expect(svc.incrementCounter('agauge').error).toBe(
        'Metric agauge is not a counter'
      );
    });
  });

  describe('gauges', () => {
    beforeEach(() => svc.registerGauge('temp', 'temperature'));

    it('sets, increments and decrements', () => {
      svc.setGauge('temp', 10);
      svc.incrementGauge('temp', {}, 5);
      svc.decrementGauge('temp', {}, 3);
      expect(svc.getMetric('temp').data).toMatchObject({ value: 12 });
    });

    it('increment creates the metric when absent', () => {
      svc.incrementGauge('temp', {}, 7);
      expect(svc.getMetric('temp').data).toMatchObject({ value: 7 });
    });
  });

  describe('histograms', () => {
    beforeEach(() => svc.registerHistogram('dur', 'duration'));

    it('accumulates buckets, sum and count', () => {
      svc.recordHistogram('dur', 3);
      svc.recordHistogram('dur', 7);
      const hist = svc.getMetric('dur').data as HistogramMetric;
      expect(hist.sum).toBe(10);
      expect(hist.count).toBe(2);
      // value 3 falls in buckets >=5; value 7 in buckets >=10
      expect(hist.buckets.get(5)).toBe(1); // only the 3
      expect(hist.buckets.get(10)).toBe(2); // both
      expect(hist.buckets.get(1)).toBe(0);
    });
  });

  describe('summaries', () => {
    beforeEach(() => svc.registerSummary('lat', 'latency'));

    it('tracks values, sum, count and caps at 1000 samples', () => {
      for (let i = 1; i <= 1005; i++) svc.recordSummary('lat', i);
      const s = svc.getMetric('lat').data as SummaryMetric;
      expect(s.count).toBe(1005);
      expect(s.values.length).toBe(1000);
      // first 5 shifted out, so smallest retained is 6
      expect(s.values[0]).toBe(6);
    });
  });

  describe('getMetric / getAllMetrics', () => {
    it('reports not-found for missing metric and missing label set', () => {
      expect(svc.getMetric('nope').error).toBe('Metric nope not registered');
      svc.registerCounter('c', 'h');
      expect(svc.getMetric('c', { x: '1' }).error).toContain('not found');
    });

    it('returns every recorded metric across entries', () => {
      svc.registerCounter('c', 'h');
      svc.registerGauge('g', 'h');
      svc.incrementCounter('c');
      svc.setGauge('g', 1);
      expect(svc.getAllMetrics().data).toHaveLength(2);
    });
  });

  describe('label keys', () => {
    it('sorts label keys deterministically and merges default labels', () => {
      const s = make({ env: 'test' });
      s.registerCounter('c', 'h');
      s.incrementCounter('c', { b: '2', a: '1' });
      const all = s.getAllMetrics().data!;
      expect(all[0].labels).toEqual({ env: 'test', a: '1', b: '2' });
    });
  });

  describe('exportPrometheus', () => {
    it('emits HELP/TYPE and value lines for counter and gauge', () => {
      svc.registerCounter('reqs', 'total requests', ['route']);
      svc.incrementCounter('reqs', { route: '/a' }, 2);
      const out = svc.exportPrometheus().data!;
      expect(out).toContain('# HELP reqs total requests');
      expect(out).toContain('# TYPE reqs counter');
      expect(out).toContain('reqs{route="/a"} 2');
    });

    it('emits bucket/sum/count lines including +Inf for histograms', () => {
      svc.registerHistogram('dur', 'duration');
      svc.recordHistogram('dur', 3);
      const out = svc.exportPrometheus().data!;
      expect(out).toContain('dur_bucket{le="5"} 1');
      expect(out).toContain('dur_bucket{le="+Inf"} 1');
      expect(out).toContain('dur_sum 3');
      expect(out).toContain('dur_count 1');
    });

    it('emits quantile lines for summaries', () => {
      svc.registerSummary('lat', 'latency');
      for (let i = 1; i <= 100; i++) svc.recordSummary('lat', i);
      const out = svc.exportPrometheus().data!;
      expect(out).toContain('lat{quantile="0.5"} 50');
      expect(out).toContain('lat{quantile="0.95"} 95');
      expect(out).toContain('lat{quantile="0.99"} 99');
      expect(out).toContain('lat_sum 5050');
      expect(out).toContain('lat_count 100');
    });

    it('escapes double quotes in label values', () => {
      svc.registerCounter('c', 'h');
      svc.incrementCounter('c', { msg: 'say "hi"' });
      expect(svc.exportPrometheus().data!).toContain('msg="say \\"hi\\""');
    });
  });

  describe('exportJSON', () => {
    it('renders histogram buckets as a plain object', () => {
      svc.registerHistogram('dur', 'duration');
      svc.recordHistogram('dur', 3);
      const json = svc.exportJSON().data!;
      expect(json.dur.type).toBe('histogram');
      expect(json.dur.metrics[0].buckets).toMatchObject({ '5': 1, '1': 0 });
      expect(typeof json.dur.metrics[0].buckets).toBe('object');
    });
  });

  describe('reset', () => {
    it('reset clears all metric samples but keeps registrations', () => {
      svc.registerCounter('c', 'h');
      svc.incrementCounter('c');
      svc.reset();
      expect(svc.getAllMetrics().data).toHaveLength(0);
      // still registered → can record again
      expect(svc.incrementCounter('c').success).toBe(true);
    });

    it('resetMetric clears one metric and errors for unknown', () => {
      svc.registerCounter('c', 'h');
      svc.incrementCounter('c');
      expect(svc.resetMetric('c').success).toBe(true);
      expect(svc.getAllMetrics().data).toHaveLength(0);
      expect(svc.resetMetric('nope').error).toBe('Metric nope not registered');
    });
  });

  describe('default metrics', () => {
    it('registers the default system metric set on initialize', async () => {
      const s = make();
      await s.initialize();
      // sample of the documented default registrations
      expect(s.incrementCounter('kg_entity_created_total').success).toBe(true);
      expect(s.recordHistogram('kg_operation_duration_ms', 5).success).toBe(
        true
      );
      expect(s.setGauge('kg_cache_size', 1).success).toBe(true);
    });
  });
});
