// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-fixture dedup accuracy (Story 51.1, AC3). Binary: the shipped
 * YES/NO-substring verdict either agrees with the ground-truth label or not.
 * The aggregate `dedup_accuracy` metric is the mean over fixtures.
 */

function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export default function dedupAccuracy(output, { vars }) {
  const expected =
    vars.expected_is_duplicate === true || vars.expected_is_duplicate === 'true';
  const parsed = parseMaybeJson(output);

  if (!parsed || typeof parsed.isDuplicate !== 'boolean') {
    return { pass: false, score: 0, reason: 'Unparseable provider output' };
  }

  const correct = parsed.isDuplicate === expected;
  return {
    pass: correct,
    score: correct ? 1 : 0,
    reason: `expected=${expected} got=${parsed.isDuplicate} (confidence=${parsed.confidence})`,
  };
}
