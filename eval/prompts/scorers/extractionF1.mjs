// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-fixture entity-extraction F1 (Story 51.1, AC3).
 *
 * Match granularity (documented per Open Question 2): an extracted entity
 * matches a ground-truth entity when BOTH the `type` and the normalized
 * `name` are equal. Normalization is per-type:
 *   - Email: lowercase + trim
 *   - Phone: digits only (formatting-insensitive)
 *   - everything else: NFC + lowercase + collapsed whitespace
 *     (diacritics are PRESERVED — accented-name fidelity is a thing this
 *     baseline is designed to measure)
 *
 * The aggregate `extraction_f1` metric is therefore a macro-average of
 * per-fixture F1 scores. Story 51.7's ratchet must compare like-for-like.
 */
import { parseMaybeJson } from './lib/parseMaybeJson.mjs';

function normalizeName(type, name) {
  const s = String(name ?? '');
  if (type === 'Email') return s.trim().toLowerCase();
  if (type === 'Phone') return s.replace(/\D/g, '');
  return s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function toKey(entity) {
  return `${entity.type}::${normalizeName(entity.type, entity.name)}`;
}

export default function extractionF1(output, { vars }) {
  if (vars.expected_entities === undefined) {
    return { pass: false, score: 0, reason: 'Fixture missing expected_entities' };
  }
  const expected = parseMaybeJson(vars.expected_entities) ?? [];
  const parsed = parseMaybeJson(output);
  const actual = Array.isArray(parsed?.entities) ? parsed.entities : [];

  if (expected.length === 0 && actual.length === 0) {
    return { pass: true, score: 1, reason: 'No entities expected, none extracted' };
  }

  const expectedKeys = new Set(expected.map(toKey));
  const actualKeys = actual
    .filter((e) => e && typeof e === 'object')
    .map(toKey);

  let truePositives = 0;
  const unmatched = new Set(expectedKeys);
  for (const key of actualKeys) {
    if (unmatched.has(key)) {
      unmatched.delete(key);
      truePositives += 1;
    }
  }

  const precision = actualKeys.length === 0 ? 0 : truePositives / actualKeys.length;
  const recall = expectedKeys.size === 0 ? 0 : truePositives / expectedKeys.size;
  const f1 =
    precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  return {
    pass: f1 >= 0.99,
    score: f1,
    reason: `F1=${f1.toFixed(2)} (P=${precision.toFixed(2)} R=${recall.toFixed(2)}; expected ${expectedKeys.size}, got ${actualKeys.length}, matched ${truePositives})`,
  };
}
