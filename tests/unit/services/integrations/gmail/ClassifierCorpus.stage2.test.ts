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
 *   - LLM IS invoked for every `ambiguous` fixture (those land in band)
 *   - LLM is NOT invoked for fixtures whose stage-1 confidence is outside
 *     [0.5, 0.75] — hence stage-2 calls ≤ ambiguous count.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  ContactClassifier,
  type ContactType,
  type LlmFallbackFn,
  LLM_FALLBACK_BAND,
} from '../../../../../src/services/kg/integrations/ContactClassifier';
import {
  senderFixtures,
  type SenderFixture,
} from '../../../../fixtures/gmail-senders';

interface CorpusResult {
  fixture: SenderFixture;
  predictedClassification: ContactType;
  predictedDrop: boolean;
  confidence: number;
  signals: string[];
  llmFired: boolean;
}

const TRUTH_CONFIDENCE = 0.9;

async function runStage12(): Promise<{
  results: CorpusResult[];
  llmCalls: { email: string; category: SenderFixture['category'] }[];
}> {
  const llmCalls: { email: string; category: SenderFixture['category'] }[] = [];

  const llmFallback: LlmFallbackFn = vi.fn(async (input) => {
    const fixture = senderFixtures.find(
      (f) => f.email.toLowerCase() === input.email.toLowerCase()
    );
    llmCalls.push({
      email: input.email,
      category: fixture?.category ?? 'personal',
    });
    return {
      classification: fixture?.expected ?? 'business_contact',
      confidence: TRUTH_CONFIDENCE,
    };
  });

  const classifier = new ContactClassifier({ llmFallback });

  const results: CorpusResult[] = [];
  const beforeCalls = new Set<string>();
  for (const f of senderFixtures) {
    const before = llmCalls.length;
    const r = await classifier.classifyWithFallback(
      f.email,
      { displayName: f.displayName },
      f.headers
    );
    const llmFired = llmCalls.length > before;
    if (llmFired) beforeCalls.add(f.email);
    results.push({
      fixture: f,
      predictedClassification: r.classification,
      predictedDrop: !r.should_create_suggestion,
      confidence: r.confidence,
      signals: r.signals,
      llmFired,
    });
  }

  return { results, llmCalls };
}

function computeMetrics(results: CorpusResult[]) {
  let personalCorrect = 0;
  let personalTotal = 0;
  let autoCorrect = 0;
  let autoPredicted = 0;
  const personalMisses: CorpusResult[] = [];

  for (const r of results) {
    const isHuman =
      r.fixture.expected === 'personal_contact' ||
      r.fixture.expected === 'business_contact';

    if (isHuman) {
      personalTotal++;
      if (!r.predictedDrop) personalCorrect++;
      else personalMisses.push(r);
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

describe('ClassifierCorpus — Stage 1 + Stage 2 (Story 5.13)', () => {
  it('combined personal_recall >= 0.98 and automated_precision >= 0.90', async () => {
    const { results } = await runStage12();
    const m = computeMetrics(results);

    if (m.personal_recall < 0.98) {
      const diag = m.personalMisses
        .map(
          (r) =>
            `  - ${r.fixture.category}/${r.fixture.expected}: ${r.fixture.email} ` +
            `→ predicted=${r.predictedClassification} conf=${r.confidence.toFixed(2)} ` +
            `llmFired=${r.llmFired} signals=[${r.signals.join(', ')}]`
        )
        .join('\n');
      console.error(
        `Stage-1+2 personal recall regression: ${m.personalCorrect}/${m.personalTotal} = ` +
          `${m.personal_recall.toFixed(4)} (bar 0.98)\nFiltered humans:\n${diag}`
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
    // Re-run the corpus through stage 1 only to count band-resident fixtures.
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

    // Every LLM call should correspond to a band-resident fixture.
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
    const strongHits = results.filter((r) =>
      strongCategories.includes(r.fixture.category)
    );
    const strongLlmHits = strongHits.filter((r) => r.llmFired);
    expect(strongLlmHits).toHaveLength(0);
  });

  it('stage-2 verdict is signaled with `llm-fallback` when adopted', async () => {
    const { results } = await runStage12();
    const adopted = results.filter((r) => r.signals.includes('llm-fallback'));
    expect(adopted.length).toBeGreaterThan(0);
    // Every adopted result is a fixture that landed in band AND whose stage-2
    // confidence (0.9) exceeded stage-1.
    for (const r of adopted) {
      expect(r.fixture.category).toBe('ambiguous');
    }
  });
});
