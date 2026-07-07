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

  // The shipped service degrades a failed generation to
  // {isDuplicate:false, confidence:0, reasoning:'Analysis failed'} under a
  // success envelope. That is an infrastructure failure, not a model verdict —
  // scoring it as a correct "non-duplicate" would inflate the baseline.
  if (parsed.confidence === 0) {
    return {
      pass: false,
      score: 0,
      reason: `Generation failure fallback (confidence=0): ${parsed.reasoning}`,
    };
  }

  const correct = parsed.isDuplicate === expected;
  return {
    pass: correct,
    score: correct ? 1 : 0,
    reason: `expected=${expected} got=${parsed.isDuplicate} (confidence=${parsed.confidence})`,
  };
}
