// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-fixture LinkedIn visible-text field accuracy (Story 51.1, AC2d).
 *
 * Scores the fraction of the fixture's expected scalar fields (whatever keys
 * its `expected` object carries — currently first_name, last_name,
 * current_company, current_title) the extractor got right, with
 * NFC/lowercase/whitespace normalization (diacritics preserved). A failed
 * extraction (success=false) scores 0.
 *
 * This is a supplementary metric (`linkedin_text_field_accuracy`) on top of
 * the three AC3 metrics; rich-profile/Voyager fixtures are Story 51.7.
 */

function normalize(value) {
  return String(value ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

import { parseMaybeJson } from './lib/parseMaybeJson.mjs';

export default function linkedinTextFieldAccuracy(output, { vars }) {
  if (!vars.expected_profile) {
    return { pass: false, score: 0, reason: 'Fixture missing expected_profile' };
  }
  const expected = parseMaybeJson(vars.expected_profile) ?? {};
  const parsed = parseMaybeJson(output);

  if (!parsed?.success || !parsed.profile) {
    return {
      pass: false,
      score: 0,
      reason: `Extraction failed: ${parsed?.error ?? 'unparseable output'}`,
    };
  }

  const fields = Object.keys(expected);
  if (fields.length === 0) {
    return { pass: true, score: 1, reason: 'No expected fields' };
  }

  const misses = [];
  let hits = 0;
  for (const field of fields) {
    if (normalize(parsed.profile[field]) === normalize(expected[field])) {
      hits += 1;
    } else {
      misses.push(`${field}: expected "${expected[field]}", got "${parsed.profile[field] ?? ''}"`);
    }
  }

  const score = hits / fields.length;
  return {
    pass: score >= 0.99,
    score,
    reason: misses.length === 0 ? `All ${fields.length} fields correct` : misses.join('; '),
  };
}
