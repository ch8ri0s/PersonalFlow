/**
 * Story 5.13 — Stage 1 + Stage 2 (Gemma fallback) corpus quality test.
 *
 * Mocks the LLM fallback to return each fixture's labelled `expected` truth
 * with confidence 0.9 — the LLM is "perfect" so the band-resolution behavior
 * can be measured against the labelled corpus without needing the real model.
 *
 * Asserts:
 *   - personal_recall    >= 0.98  (AC6)
 *   - automated_precision >= 0.90 (AC7 — combined bar)
 *   - LLM IS invoked for every `ambiguous` fixture
 *   - LLM is NOT invoked for fixtures whose stage-1 confidence is outside
 *     [0.5, 0.75]
 *
 * Shared corpus runner / metrics live in `_classifierCorpusHelpers.ts`.
 */
import { describe, it, expect } from 'vitest';
import {
  ContactClassifier,
  LLM_FALLBACK_BAND,
} from '../../../../../src/services/kg/integrations/ContactClassifier';
import {
  computeMetrics,
  formatMisses,
  runStage12,
  senderFixtures,
  type SenderFixture,
} from './_classifierCorpusHelpers';

describe('ClassifierCorpus — Stage 1 + Stage 2 (Story 5.13)', () => {
  it('combined personal_recall >= 0.98 and automated_precision >= 0.90', async () => {
    const { results } = await runStage12();
    const m = computeMetrics(results);

    if (m.personal_recall < 0.98) {
      console.error(
        `Stage-1+2 personal recall regression: ${m.personalCorrect}/${m.personalTotal} = ` +
          `${m.personal_recall.toFixed(4)} (bar 0.98)\nFiltered humans:\n${formatMisses(m.personalMisses)}`
      );
    }

    expect(m.personal_recall).toBeGreaterThanOrEqual(0.98);
    expect(m.automated_precision).toBeGreaterThanOrEqual(0.9);

    // eslint-disable-next-line no-console -- diagnostic
    console.log(
      `[Stage 1+2 corpus] personal_recall = ${m.personal_recall.toFixed(4)} ` +
        `(${m.personalCorrect}/${m.personalTotal}); ` +
        `automated_precision = ${m.automated_precision.toFixed(4)} ` +
        `(${m.autoCorrect}/${m.autoPredicted})`
    );
  });

  it('LLM fallback fires for every ambiguous fixture (they all land in band)', async () => {
    const { results } = await runStage12();
    const ambig = results.filter((r) => r.fixture.category === 'ambiguous');
    expect(ambig.length).toBeGreaterThan(0);
    const ambigMissedLlm = ambig.filter((r) => !r.llmFired);
    if (ambigMissedLlm.length > 0) {
      const diag = ambigMissedLlm
        .map(
          (r) =>
            `  - ${r.fixture.email} stage1Conf=${r.confidence.toFixed(2)} ` +
            `signals=[${r.signals.join(', ')}]`
        )
        .join('\n');
      console.error(`Ambiguous fixtures that did NOT trigger LLM:\n${diag}`);
    }
    expect(ambigMissedLlm).toHaveLength(0);
  });

  it('LLM call count <= count of fixtures in the LLM band', async () => {
    const stage1Only = new ContactClassifier();
    const inBand = senderFixtures.filter((f) => {
      const r = stage1Only.classify(f.email, f.displayName, f.headers);
      return (
        r.confidence >= LLM_FALLBACK_BAND.lower &&
        r.confidence <= LLM_FALLBACK_BAND.upper
      );
    });

    const { llmCalls } = await runStage12();
    expect(llmCalls.length).toBeLessThanOrEqual(inBand.length);
    expect(llmCalls.length).toBeGreaterThan(0);

    const inBandSet = new Set(inBand.map((f) => f.email.toLowerCase()));
    for (const call of llmCalls) {
      expect(inBandSet.has(call.email.toLowerCase())).toBe(true);
    }
  });

  it('strong-signal fixtures (header-driven, no-reply, bounce) never invoke the LLM', async () => {
    const { results } = await runStage12();
    const strongCategories: SenderFixture['category'][] = [
      'newsletter',
      'noreply',
      'bounce',
    ];
    const strongLlmHits = results.filter(
      (r) => strongCategories.includes(r.fixture.category) && r.llmFired
    );
    expect(strongLlmHits).toHaveLength(0);
  });

  it('stage-2 verdict is signaled with `llm-fallback` when adopted', async () => {
    const { results } = await runStage12();
    const adopted = results.filter((r) => r.signals.includes('llm-fallback'));
    expect(adopted.length).toBeGreaterThan(0);
    for (const r of adopted) {
      expect(r.fixture.category).toBe('ambiguous');
    }
  });
});
