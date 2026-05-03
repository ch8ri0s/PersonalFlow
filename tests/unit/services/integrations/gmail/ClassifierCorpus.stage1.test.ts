/**
 * Story 5.13 — Stage 1 (deterministic, header + prefix + behavioral) corpus
 * quality test.
 *
 * Runs every labelled `senderFixtures` entry through the SYNC `classify` path
 * (no LLM fallback wired) and asserts:
 *
 *   - personal_recall    >= 0.98  (preserve real humans)
 *   - automated_precision >= 0.85 (drops it makes are correct)
 *
 * Stage 1 is not expected to perfectly resolve the `ambiguous` category —
 * those fixtures are designed to land in the LLM band [0.5, 0.75]. We compute
 * recall in two ways and assert against the stricter cut so a regression that
 * flips an unambiguous personal sender into a drop fails LOUDLY.
 *
 * Shared corpus runner / metrics live in `_classifierCorpusHelpers.ts` so this
 * file stays focused on stage-1-specific assertions and SonarCloud doesn't
 * flag duplication against the stage-2 sibling.
 */
import { describe, it, expect } from 'vitest';
import {
  computeMetrics,
  formatMisses,
  runStage1,
  senderFixtures,
} from './_classifierCorpusHelpers';

describe('ClassifierCorpus — Stage 1 only (Story 5.13)', () => {
  const results = runStage1();

  it('runs every fixture without throwing', () => {
    expect(results.length).toBe(senderFixtures.length);
    expect(senderFixtures.length).toBeGreaterThanOrEqual(200);
  });

  it('personal_recall_strict (excluding ambiguous) >= 0.98', () => {
    const metrics = computeMetrics(results, { excludeCategory: 'ambiguous' });
    if (metrics.personal_recall < 0.98) {
      console.error(
        `Stage-1 personal recall regression: ${metrics.personalCorrect}/${metrics.personalTotal} = ` +
          `${metrics.personal_recall.toFixed(4)} (bar 0.98)\nFiltered humans:\n${formatMisses(metrics.personalMisses)}`
      );
    }
    expect(metrics.personal_recall).toBeGreaterThanOrEqual(0.98);
  });

  it('automated_precision >= 0.85', () => {
    const metrics = computeMetrics(results);
    if (metrics.automated_precision < 0.85) {
      console.error(
        `Stage-1 automated precision regression: ${metrics.autoCorrect}/${metrics.autoPredicted} = ` +
          `${metrics.automated_precision.toFixed(4)} (bar 0.85)`
      );
    }
    expect(metrics.automated_precision).toBeGreaterThanOrEqual(0.85);
  });

  it('reports stage-1-full personal recall for visibility (no assertion)', () => {
    const metrics = computeMetrics(results);
    expect(metrics.personal_recall).toBeGreaterThan(0);
    // eslint-disable-next-line no-console -- diagnostic only
    console.log(
      `[Stage 1 corpus] personal_recall_full = ${metrics.personal_recall.toFixed(4)} ` +
        `(${metrics.personalCorrect}/${metrics.personalTotal}); ` +
        `automated_precision = ${metrics.automated_precision.toFixed(4)} ` +
        `(${metrics.autoCorrect}/${metrics.autoPredicted})`
    );
  });

  it('every header-driven fixture emits the expected RFC signal', () => {
    const luFixtures = senderFixtures.filter(
      (f) => f.headers && f.headers['list-unsubscribe']
    );
    expect(luFixtures.length).toBeGreaterThan(0);
    for (const f of luFixtures) {
      const r = results.find((x) => x.fixture === f);
      expect(r?.predictedClassification).toBe('mailing_list');
      expect(r?.signals).toContain('list-unsubscribe');
    }

    const rpFixtures = senderFixtures.filter(
      (f) => f.headers && f.headers['return-path'] === '<>'
    );
    expect(rpFixtures.length).toBeGreaterThan(0);
    for (const f of rpFixtures) {
      const r = results.find((x) => x.fixture === f);
      expect(r?.predictedClassification).toBe('automated_service');
      expect(r?.signals).toContain('return-path-null');
    }

    const asFixtures = senderFixtures.filter(
      (f) => f.headers && /^auto-/i.test(f.headers['auto-submitted'] ?? '')
    );
    for (const f of asFixtures) {
      const r = results.find((x) => x.fixture === f);
      expect(r?.predictedClassification).toBe('automated_service');
      expect(r?.signals).toContain('auto-submitted');
    }
  });
});
