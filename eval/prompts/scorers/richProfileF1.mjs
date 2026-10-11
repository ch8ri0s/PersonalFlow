// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-fixture rich-profile field F1 (Story 51.7, AC1 / Design Notes OQ4).
 *
 * Iterates the CLOSED 12-key set (`LINKEDIN_RICH_PROFILE_KEYS`, mirrored
 * below from `src/services/kg/intelligence/linkedin/linkedInProfileSchema.ts`
 * as the union of the field-type sets already declared in this file) rather
 * than only the keys a fixture's `expected` happens to declare — a key the
 * fixture omits but the model hallucinates a non-empty value for is a real
 * precision miss and must be scored, not silently invisible. A key absent
 * from BOTH `expected` and the actual output is excluded from the average
 * (neutral) rather than counted as a free correct point. Scores EVERY field
 * type instead of only scalars:
 *   - Scalars (first_name, last_name, headline, about, location,
 *     current_company, current_title): binary hit/miss, normalized like
 *     51.1's extraction-F1 (NFC + lowercase + collapsed whitespace,
 *     diacritics PRESERVED) — kept consistent across metrics per OQ4.
 *   - String-set fields (skills, emails, phones): set-matched P/R/F1 over
 *     normalized, DE-DUPLICATED strings (emails: lowercase+trim; phones:
 *     digits only; skills: NFC/lowercase/collapsed-whitespace) — the actual
 *     side is de-duplicated before computing precision so a duplicated
 *     correct extraction can't deflate its own score.
 *   - Keyed array fields (experiences, education): element-matched by a
 *     composite key (company+title / school+degree) — expected elements
 *     sharing a key are NOT collapsed, so a rehire-style duplicate still
 *     counts toward recall (P1) — then EACH matched element's sub-fields
 *     POPULATED ON EITHER SIDE (experiences: start_date, end_date,
 *     is_current, location; education: field, start_year, end_year) are
 *     compared and folded into that element's contribution (P2) — a matched
 *     company with wrong dates, or a hallucinated sub-field the fixture never
 *     specified, scores <1, not a flat 1.0.
 *
 * The fixture score is the macro-average of its per-field scores; the
 * aggregate `rich_profile_f1` metric is promptfoo's macro-average of
 * per-fixture scores — a "macro-avg per-fixture F1" over the 12 keys.
 *
 * A `success:false` (or unparseable) extraction scores 0, never skipped.
 */
import { parseMaybeJson } from './lib/parseMaybeJson.mjs';

const SCALAR_FIELDS = new Set([
  'first_name',
  'last_name',
  'headline',
  'about',
  'location',
  'current_company',
  'current_title',
]);

const STRING_SET_FIELDS = new Set(['skills', 'emails', 'phones']);

// field -> [primaryKey, secondaryKey] used to build the element match key.
const KEYED_ARRAY_FIELDS = {
  experiences: ['company', 'title'],
  education: ['school', 'degree'],
};

// field -> sub-fields compared on elements that already matched by primary
// key (P6) — populated only for the expected side (nothing to compare when
// the fixture never specified the sub-field).
const KEYED_ARRAY_SUB_FIELDS = {
  experiences: ['start_date', 'end_date', 'is_current', 'location'],
  education: ['field', 'start_year', 'end_year'],
};

// The closed 12-key set the scorer supports, derived from the field-type
// sets above so it can never silently drift out of sync with them. Exported
// (P3 review follow-up) so a model-free unit test can assert this never
// drifts from the canonical `LINKEDIN_RICH_PROFILE_KEYS` in
// `src/services/kg/intelligence/linkedin/linkedInProfileSchema.ts`.
export const LINKEDIN_RICH_PROFILE_KEYS = [
  ...SCALAR_FIELDS,
  ...STRING_SET_FIELDS,
  ...Object.keys(KEYED_ARRAY_FIELDS),
];

function normalize(value) {
  return String(value ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSetValue(field, value) {
  const s = String(value ?? '');
  if (field === 'emails') return s.trim().toLowerCase();
  if (field === 'phones') return s.replace(/\D/g, '');
  return normalize(s);
}

function toArray(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * `true` when a field carries no scoreable content on either side — used to
 * exclude "empty vs. empty" fields from the per-fixture average (P8a) rather
 * than letting a sparse fixture collect a free 1.0 for content it never had.
 */
function isEmptyValue(field, value) {
  if (SCALAR_FIELDS.has(field)) return normalize(value) === '';
  return toArray(value).length === 0;
}

/**
 * Shared P/R/F1 over two sets of already-normalized keys. `actualKeys` is
 * de-duplicated before it becomes the precision denominator (P7) — a
 * correct-but-duplicated extraction must not be penalized twice for the
 * same value.
 */
function f1FromKeys(expectedKeys, actualKeys) {
  const uniqueActualKeys = [...new Set(actualKeys)];
  if (expectedKeys.length === 0 && uniqueActualKeys.length === 0) return 1;
  const expectedSet = new Set(expectedKeys);
  let truePositives = 0;
  for (const key of uniqueActualKeys) {
    if (expectedSet.has(key)) truePositives += 1;
  }
  const precision =
    uniqueActualKeys.length === 0 ? 0 : truePositives / uniqueActualKeys.length;
  const recall = expectedSet.size === 0 ? 0 : truePositives / expectedSet.size;
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
}

function stringSetF1(field, expectedArr, actualArr) {
  const expectedKeys = toArray(expectedArr).map((v) => normalizeSetValue(field, v));
  const actualKeys = toArray(actualArr).map((v) => normalizeSetValue(field, v));
  return f1FromKeys(expectedKeys, actualKeys);
}

/** `true` when a keyed-array element's sub-field value is unset (nothing to compare). */
function isEmptySubField(value) {
  if (typeof value === 'boolean') return false;
  return value === undefined || value === null || String(value).trim() === '';
}

function subFieldsEqual(subField, expectedValue, actualValue) {
  if (subField === 'is_current') return Boolean(expectedValue) === Boolean(actualValue);
  return normalize(expectedValue) === normalize(actualValue);
}

/**
 * Per-element agreement (P6) for two elements already matched on the
 * primary composite key: compares each sub-field POPULATED on EITHER side
 * (P2 review follow-up — the union, not just the expected-populated set) and
 * returns the hit fraction. Checking the union means a hallucinated
 * `end_date`/flipped `is_current` the fixture never specified is still
 * scored as a miss, not silently invisible. Returns 1 when nothing is
 * populated on either side (nothing beyond the primary key to disagree on).
 */
function subFieldAgreement(field, expectedItem, actualItem) {
  const subFields = KEYED_ARRAY_SUB_FIELDS[field] ?? [];
  const populated = subFields.filter(
    (sf) =>
      !isEmptySubField(expectedItem?.[sf]) || !isEmptySubField(actualItem?.[sf])
  );
  if (populated.length === 0) return 1;
  const hits = populated.filter((sf) =>
    subFieldsEqual(sf, expectedItem?.[sf], actualItem?.[sf])
  ).length;
  return hits / populated.length;
}

/**
 * Element-matched P/R/F1 over a composite primary key (company+title /
 * school+degree), weighted by each matched element's sub-field agreement
 * (P6) instead of a flat 1.0 per match — a matched company with wrong dates
 * scores <1. Duplicate actual elements sharing a composite key collapse to
 * one (first occurrence wins), mirroring the string-set de-duplication (P7).
 *
 * The EXPECTED side is grouped by key WITHOUT collapsing duplicates (P1
 * review follow-up): two expected elements sharing the same composite key
 * (e.g. a rehire — same company+title, different dates) must both count
 * toward the recall denominator, not silently merge into one and inflate
 * recall. Because the actual side is still de-duplicated to one element per
 * key, only the first expected element in a duplicate group can ever be
 * matched — any additional duplicates are real, unmatched recall misses.
 */
function keyedArrayF1(field, expectedArr, actualArr) {
  const [primary, secondary] = KEYED_ARRAY_FIELDS[field];
  const toKey = (item) =>
    `${normalize(item?.[primary])}::${normalize(item?.[secondary])}`;

  const expectedGroups = new Map();
  for (const item of toArray(expectedArr)) {
    const key = toKey(item);
    const group = expectedGroups.get(key);
    if (group) {
      group.push(item);
    } else {
      expectedGroups.set(key, [item]);
    }
  }
  const expectedTotal = [...expectedGroups.values()].reduce(
    (sum, group) => sum + group.length,
    0
  );

  const actualByKey = new Map();
  for (const item of toArray(actualArr).filter((i) => i && typeof i === 'object')) {
    const key = toKey(item);
    if (!actualByKey.has(key)) actualByKey.set(key, item);
  }

  if (expectedTotal === 0 && actualByKey.size === 0) return 1;

  let weightedMatches = 0;
  for (const [key, actualItem] of actualByKey) {
    const [firstExpectedItem] = expectedGroups.get(key) ?? [];
    if (firstExpectedItem) {
      weightedMatches += subFieldAgreement(field, firstExpectedItem, actualItem);
    }
  }

  const precision = actualByKey.size === 0 ? 0 : weightedMatches / actualByKey.size;
  const recall = expectedTotal === 0 ? 0 : weightedMatches / expectedTotal;
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
}

// Score one field of the closed key set. Returns null to EXCLUDE the field
// from the per-fixture average (empty on both sides, or a field type with no
// scoring rule); otherwise a 0..1 score. Scalars are a normalized binary hit;
// string-set and keyed-array fields delegate to their F1 helpers.
function scoreField(field, expectedValue, actualValue) {
  if (isEmptyValue(field, expectedValue) && isEmptyValue(field, actualValue)) {
    return null;
  }
  if (SCALAR_FIELDS.has(field)) {
    return normalize(actualValue) === normalize(expectedValue) ? 1 : 0;
  }
  if (STRING_SET_FIELDS.has(field)) {
    return stringSetF1(field, expectedValue, actualValue);
  }
  if (KEYED_ARRAY_FIELDS[field]) {
    return keyedArrayF1(field, expectedValue, actualValue);
  }
  return null;
}

export default function richProfileF1(output, { vars }) {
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

  const profile = parsed.profile;

  // A key in the fixture's `expected` that isn't part of the closed 12-key
  // set is a typo/unsupported field (P8b) — never silently score it 1.0;
  // ignore it (the safe option — it can't be resolved to a scoring rule) and
  // say so, so a fixture authoring mistake doesn't inflate a score quietly.
  const unrecognizedExpectedKeys = Object.keys(expected).filter(
    (key) => !LINKEDIN_RICH_PROFILE_KEYS.includes(key)
  );
  if (unrecognizedExpectedKeys.length > 0) {
    console.warn(
      `[richProfileF1] fixture "expected_profile" has unrecognized key(s) outside ` +
        `LINKEDIN_RICH_PROFILE_KEYS, ignored (not scored): ${unrecognizedExpectedKeys.join(', ')}`
    );
  }

  // Score over the CLOSED 12-key set, not just the keys the fixture happens
  // to declare (P5) — a field absent from `expected` but hallucinated
  // (non-empty) in the actual output is a real precision miss. A field
  // empty on BOTH sides is excluded rather than counted as a free 1.0 (P8a).
  const perField = [];
  for (const field of LINKEDIN_RICH_PROFILE_KEYS) {
    const score = scoreField(field, expected[field], profile[field]);
    if (score !== null) perField.push({ field, score });
  }

  if (perField.length === 0) {
    return {
      pass: true,
      score: 1,
      reason: 'No scoreable fields — expected and actual are both empty on every field',
    };
  }

  const score =
    perField.reduce((sum, f) => sum + f.score, 0) / perField.length;
  const misses = perField
    .filter((f) => f.score < 0.99)
    .map((f) => `${f.field}=${f.score.toFixed(2)}`);

  return {
    pass: score >= 0.99,
    score,
    reason:
      misses.length === 0
        ? `All ${perField.length} fields correct`
        : `Field F1: ${misses.join(', ')}`,
  };
}
