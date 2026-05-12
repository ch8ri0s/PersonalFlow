/**
 * Shared helpers for the Story 5.13 classifier corpus tests
 * (`ClassifierCorpus.stage1.test.ts` and `ClassifierCorpus.stage2.test.ts`).
 *
 * Centralising the corpus runner + metrics keeps the two test files focused
 * on assertions specific to each stage and avoids the duplication SonarCloud
 * flags when the same loop/computeMetrics live in both files.
 *
 * NOT a `.test.ts` file on purpose — Vitest collects test files by suffix; this
 * module is imported only.
 */
import { vi } from 'vitest';
import {
  ContactClassifier,
  type ContactType,
  type LlmFallbackFn,
} from '../../../../../src/services/kg/integrations/ContactClassifier';
import {
  senderFixtures,
  type SenderFixture,
} from '../../../../fixtures/gmail-senders';

export interface CorpusResult {
  fixture: SenderFixture;
  predictedClassification: ContactType;
  predictedDrop: boolean; // !should_create_suggestion
  confidence: number;
  signals: string[];
  llmFired?: boolean; // only populated by stage-2 runs
}

export interface CorpusMetrics {
  personal_recall: number;
  automated_precision: number;
  personalCorrect: number;
  personalTotal: number;
  autoCorrect: number;
  autoPredicted: number;
  personalMisses: CorpusResult[];
}

const HUMAN_TYPES = new Set<ContactType>([
  'personal_contact',
  'business_contact',
]);

/** Run every fixture through the SYNC `classify` path (no LLM wired). */
export function runStage1(): CorpusResult[] {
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

/**
 * Run every fixture through the ASYNC `classifyWithFallback` path with a mock
 * LLM that returns each fixture's labelled `expected` truth at a confidence
 * above stage-1's band, so adoption is deterministic. Records which fixtures
 * actually triggered the LLM (i.e. landed inside the band).
 */
export async function runStage12(opts?: { truthConfidence?: number }): Promise<{
  results: CorpusResult[];
  llmCalls: { email: string; category: SenderFixture['category'] }[];
}> {
  const truthConfidence = opts?.truthConfidence ?? 0.9;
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
      confidence: truthConfidence,
    };
  });

  const classifier = new ContactClassifier({ llmFallback });
  const results: CorpusResult[] = [];

  for (const f of senderFixtures) {
    const before = llmCalls.length;
    const r = await classifier.classifyWithFallback(
      f.email,
      { displayName: f.displayName },
      f.headers
    );
    results.push({
      fixture: f,
      predictedClassification: r.classification,
      predictedDrop: !r.should_create_suggestion,
      confidence: r.confidence,
      signals: r.signals,
      llmFired: llmCalls.length > before,
    });
  }

  return { results, llmCalls };
}

/**
 * Compute personal recall + automated precision against the labelled corpus.
 * `excludeCategory` lets a caller drop a category before metrics are computed
 * (used by stage-1 to exclude `ambiguous` from the strict bar).
 */
export function computeMetrics(
  results: CorpusResult[],
  opts?: { excludeCategory?: SenderFixture['category'] }
): CorpusMetrics {
  let personalCorrect = 0;
  let personalTotal = 0;
  let autoCorrect = 0;
  let autoPredicted = 0;
  const personalMisses: CorpusResult[] = [];

  for (const r of results) {
    if (opts?.excludeCategory && r.fixture.category === opts.excludeCategory) {
      continue;
    }
    if (HUMAN_TYPES.has(r.fixture.expected)) {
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

/** Pretty-print misses for failure diagnostics. */
export function formatMisses(misses: CorpusResult[]): string {
  return misses
    .map(
      (r) =>
        `  - ${r.fixture.category}/${r.fixture.expected}: ${r.fixture.email} ` +
        `display="${r.fixture.displayName ?? ''}" → predicted=${r.predictedClassification} ` +
        `conf=${r.confidence.toFixed(2)}` +
        (typeof r.llmFired === 'boolean' ? ` llmFired=${r.llmFired}` : '') +
        ` signals=[${r.signals.join(', ')}] note="${r.fixture.note ?? ''}"`
    )
    .join('\n');
}

export { senderFixtures, type SenderFixture };
