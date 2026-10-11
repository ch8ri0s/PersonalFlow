// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-fixture dedup accuracy (Story 51.1, AC3). Binary: the shipped
 * YES/NO-substring verdict either agrees with the ground-truth label or not.
 * The aggregate `dedup_accuracy` metric is the mean over fixtures.
 */
import { parseMaybeJson } from './lib/parseMaybeJson.mjs';

export default function dedupAccuracy(output, { vars }) {
  if (vars.expected_is_duplicate === undefined) {
    return { pass: false, score: 0, reason: 'Fixture missing expected_is_duplicate' };
  }
  const expected =
    vars.expected_is_duplicate === true || vars.expected_is_duplicate === 'true';
  const parsed = parseMaybeJson(output);

  if (!parsed || typeof parsed.isDuplicate !== 'boolean') {
    return { pass: false, score: 0, reason: 'Unparseable provider output' };
  }

  // Story 51.4: generation/validation failures are TYPED (the provider
  // reports success:false) — score them 0 instead of crediting a default
  // "non-duplicate". (The pre-51.4 confidence===0 heuristic is gone: the
  // JSON contract lets a model legitimately emit confidence 0.)
  if (parsed.success === false) {
    return {
      pass: false,
      score: 0,
      reason: `Typed extraction failure: ${parsed.reasoning || 'no verdict'}`,
    };
  }

  const correct = parsed.isDuplicate === expected;
  return {
    pass: correct,
    score: correct ? 1 : 0,
    reason: `expected=${expected} got=${parsed.isDuplicate} (confidence=${parsed.confidence})`,
  };
}
