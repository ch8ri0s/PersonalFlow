// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-fixture sender-classification accuracy (Story 51.1, AC3). Binary match
 * on the four-class label. The aggregate `classification_accuracy` metric is
 * the mean over fixtures.
 *
 * Note: the shipped service falls back to `business_contact` confidence 0 on
 * parse failure — that fallback is part of shipped behavior and is scored
 * as-is (a wrong fallback counts against the baseline, honestly).
 */
import { parseMaybeJson } from './lib/parseMaybeJson.mjs';

export default function classificationAccuracy(output, { vars }) {
  if (!vars.expected_classification) {
    return { pass: false, score: 0, reason: 'Fixture missing expected_classification' };
  }
  const expected = String(vars.expected_classification);
  const parsed = parseMaybeJson(output);

  if (!parsed || typeof parsed.classification !== 'string') {
    return { pass: false, score: 0, reason: 'Unparseable provider output' };
  }

  const correct = parsed.classification === expected;
  return {
    pass: correct,
    score: correct ? 1 : 0,
    reason: `expected=${expected} got=${parsed.classification} (confidence=${parsed.confidence})`,
  };
}
