# MetricsCollectionService Refactor — Design

**Date:** 2026-06-17
**Branch:** `feature/refactor-metrics-service`
**Goal:** Fix the `MetricsCollectionService.ts` god file — one of the 31 files carrying `eslint-disable max-lines` — by extracting cohesive collaborators so the disable can be removed. Behavior-preserving; public API unchanged.

## Problem

`src/services/MetricsCollectionService.ts` (751 lines, `/* eslint-disable max-lines */`) is a god class mixing: metric type definitions, default-metric registration, the recording API (counter/gauge/histogram/summary), querying, the format-sensitive Prometheus/JSON exporters, lifecycle (reset), and label/percentile math. It had **no test coverage**, so the format-sensitive exporters were unguarded.

## Approach: extract-and-delegate

A god *class* must keep its public method surface (handlers call `metrics.exportPrometheus()`, etc.), so the fix extracts self-contained collaborators that the class delegates to:

- `metrics/metricTypes.ts` — all metric types/interfaces, `MetricEntry`, `DEFAULT_HISTOGRAM_BUCKETS`.
- `metrics/metricFormatters.ts` — pure `buildLabelKey`, `formatLabels`, `percentile`.
- `metrics/metricExporters.ts` — pure `exportPrometheus(registry)`, `exportJSON(registry)`.
- `metrics/defaultMetrics.ts` — the default system metrics as declarative data, registered via a loop (replacing ~75 lines of repetitive calls).

The service keeps the registry + recording API; `exportPrometheus`/`exportJSON` delegate to the exporters, `getLabelKey` delegates to `buildLabelKey`. Registration duplication is collapsed into a shared `registerMetric`/`requireEntry`. Public type surface is re-exported from the service module, so the two importers (`MetricsMiddleware`, `metricsHandlers`) — which consume `metrics` and `MetricLabels` — are untouched.

## Result

- `MetricsCollectionService.ts`: 751 → 462 lines; **`eslint-disable max-lines` removed**.
- 5 focused files, none over 126 lines.

## Testing (characterization-first)

Added `tests/unit/services/MetricsCollectionService.test.ts` (19 tests) covering every metric type, label-key ordering + default-label merge, the exact Prometheus output (HELP/TYPE, bucket/+Inf/sum/count, quantiles, quote escaping), JSON bucket rendering, the 1000-sample cap, reset/resetMetric, and default-metric registration. Green against the monolith first, then unchanged after the refactor.

## Verification

- 19 characterization tests green before + after.
- 80 tests green across service + `MetricsMiddleware` + `metricsHandlers` + `exportHandlers` + `networkHandlers`.
- `npm run typecheck` clean; ESLint clean (`--max-warnings=0`, verified against lockfile-pinned 9.39.4).

## Out of scope

No behavior changes, no importer changes, no other god files. (Same pre-existing shared-`node_modules` ESLint 10-vs-lockfile-9 breakage noted in PR #530 applies; not fixed here.)
