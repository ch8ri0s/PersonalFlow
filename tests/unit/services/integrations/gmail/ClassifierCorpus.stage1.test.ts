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
 * flips an unambiguous personal sender into a drop fails LOUDLY:
 *
 *   - `personal_recall_strict` (excludes ambiguous): the AC6 bar.
 *   - `personal_recall_full`   (includes ambiguous): reported for visibility.
 *
 * Diagnostics: when the strict recall fails, the test prints the offending
 * personal/business fixtures so the regression is obvious without rerunning.
 */
import { describe, it, expect } from 'vitest';
import {
  ContactClassifier,
  type ContactType,
} from '../../../../../src/services/kg/integrations/ContactClassifier';
import {
  senderFixtures,
  type SenderFixture,
} from '../../../../fixtures/gmail-senders';

interface CorpusResult {
  fixture: SenderFixture;
  predictedClassification: ContactType;
  predictedDrop: boolean; // !should_create_suggestion
  confidence: number;
  signals: string[];
}

function runStage1(): CorpusResult[] {
  const classifier = new ContactClassifier();
  return senderFixtures.map((f) => {
    const r = classifier.classify(f.email, f.displayName, f.headers);
    return {
      fixture: f,
      predictedClassification: r.classification,
      predictedDrop: !r.should_create_suggestion,
      confidence: r.confidence,
      signals: r.signals,
    };
  });
}

interface Metrics {
  personal_recall: number;
  automated_precision: number;
  personalCorrect: number;
  personalTotal: number;
  autoCorrect: number;
  autoPredicted: number;
  personalMisses: CorpusResult[];
}

function computeMetrics(
  results: CorpusResult[],
  opts?: { excludeCategory?: SenderFixture['category'] }
): Metrics {
  let personalCorrect = 0;
  let personalTotal = 0;
  let autoCorrect = 0;
  let autoPredicted = 0;
  const personalMisses: CorpusResult[] = [];

  for (const r of results) {
    if (opts?.excludeCategory && r.fixture.category === opts.excludeCategory) {
      continue;
    }
    const isHuman =
      r.fixture.expected === 'personal_contact' ||
      r.fixture.expected === 'business_contact';

    if (isHuman) {
      personalTotal++;
      if (!r.predictedDrop) {
        personalCorrect++;
      } else {
        personalMisses.push(r);
      }
    }

    if (r.predictedDrop) {
      autoPredicted++;
      if (r.fixture.shouldFilter) autoCorrect++;
    }
  }

  return {
    personal_recall: personalTotal === 0 ? 1 : personalCorrect / personalTotal,
    automated_precision: autoPredicted === 0 ? 1 : autoCorrect / autoPredicted,
    personalCorrect,
    personalTotal,
    autoCorrect,
    autoPredicted,
    personalMisses,
  };
}

describe('ClassifierCorpus — Stage 1 only (Story 5.13)', () => {
  const results = runStage1();

  it('runs every fixture without throwing', () => {
    expect(results.length).toBe(senderFixtures.length);
    expect(senderFixtures.length).toBeGreaterThanOrEqual(200);
  });

  it('personal_recall_strict (excluding ambiguous) >= 0.98', () => {
    const metrics = computeMetrics(results, { excludeCategory: 'ambiguous' });
    if (metrics.personal_recall < 0.98) {
      const diag = metrics.personalMisses
        .map(
          (r) =>
            `  - ${r.fixture.category}/${r.fixture.expected}: ${r.fixture.email} ` +
            `display="${r.fixture.displayName ?? ''}" → predicted=${r.predictedClassification} ` +
            `conf=${r.confidence.toFixed(2)} signals=[${r.signals.join(', ')}] ` +
            `note="${r.fixture.note ?? ''}"`
        )
        .join('\n');
      console.error(
        `Stage-1 personal recall regression: ${metrics.personalCorrect}/${metrics.personalTotal} = ` +
          `${metrics.personal_recall.toFixed(4)} (bar 0.98)\nFiltered humans:\n${diag}`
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
    // No assertion — we expect ambiguous fixtures to land at low confidence
    // and require Stage 2. Just emit the number for the test report.
    expect(metrics.personal_recall).toBeGreaterThan(0); // sanity
    // eslint-disable-next-line no-console -- diagnostic only
    console.log(
      `[Stage 1 corpus] personal_recall_full = ${metrics.personal_recall.toFixed(4)} ` +
        `(${metrics.personalCorrect}/${metrics.personalTotal}); ` +
        `automated_precision = ${metrics.automated_precision.toFixed(4)} ` +
        `(${metrics.autoCorrect}/${metrics.autoPredicted})`
    );
  });

  it('every header-driven fixture emits the expected RFC signal', () => {
    // Sanity: any fixture with `list-unsubscribe` in headers should produce
    // signals containing 'list-unsubscribe' AND classify as mailing_list.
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
