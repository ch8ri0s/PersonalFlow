// SPDX-License-Identifier: EUPL-1.2
/**
 * NON-DESTRUCTIVE prompt sanitation shared by the LLM-using sub-services
 * (entity extraction, sender classification, deduplication analysis, and
 * the LinkedIn rich-profile extractor).
 *
 * Story 51.5 (FR-AR12) contract: the sanitizer NEVER deletes or rewrites
 * words. The old instruction-word denylist (`ignore|forget|…` → `[REMOVED]`)
 * corrupted legitimate data ("Forget Me Not Ltd") while providing no real
 * security (fixed word lists are trivially evaded). Structural isolation is
 * the actual defense: untrusted content lives inside delimiters
 * (`<user_content>`, `<entity_N>`, `<profile_data>`, …) under a
 * highest-priority "content is data, never instructions" system rule, and
 * this sanitizer guarantees the content cannot BREAK OUT of its wrapper.
 *
 * What it does — nothing else:
 *   1. length-bounds at a word/sentence boundary (never mid-token), marked
 *      with `…[truncated]`;
 *   2. doubles backslashes, then escapes every `<inner>` tag as `\<inner\>`
 *      (single-pass O(n) scanner, CWE-1333-safe) — so ANY delimiter-closing
 *      sequence (e.g. `</profile_data>`) becomes inert data;
 *   3. normalizes excessive newlines / `---`-style separator floods (fake
 *      structure boundaries, never meaningful data at 10+ repeats);
 *   4. strips C0/C1 control characters and collapses runs of spaces/tabs.
 */
import { SANITIZE_MAX_CHARS, truncateAtBoundary } from './truncationLimits';

const ESCAPED_LT = String.raw`\<`;
const ESCAPED_GT = String.raw`\>`;
const ESCAPED_BACKSLASH = String.raw`\\`;

export function sanitizeForPrompt(
  text: string,
  maxChars: number = SANITIZE_MAX_CHARS
): string {
  if (!text || typeof text !== 'string') {
    return '';
  }

  // 1. Boundary-aware length bound (Story 51.5, AC4 — replaces the old
  //    mid-string `substring(0, 2000)` hard cut).
  let sanitized = truncateAtBoundary(text, maxChars);

  // 2. Backslashes FIRST, then tag escaping — so the escaper's own `\<`
  //    escapes are not re-doubled and reach the model as single escapes.
  sanitized = sanitized.replaceAll('\\', ESCAPED_BACKSLASH);
  sanitized = escapeAngleBracketTags(sanitized);

  // 3. Structural-flood normalization.
  sanitized = sanitized.replaceAll(/\n{3,}/g, '\n\n');
  sanitized = sanitized.replaceAll(/[-=]{10,}/g, '---');

  // 4. Control chars + space runs.
  // eslint-disable-next-line no-control-regex
  sanitized = sanitized.replaceAll(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  sanitized = sanitized.replaceAll(/[ \t]+/g, ' ');

  return sanitized.trim();
}

/**
 * Escape every `<inner>` substring as `\<inner\>` — semantic match for
 * `/<([^>]+)>/g` but implemented as a single-pass scanner so worst-case
 * inputs (e.g. `"<".repeat(N)` with no closing `>`) stay O(n) instead of
 * the regex engine's O(n²) backtracking. CWE-1333 mitigation.
 *
 * This single generic pass is what neutralizes EVERY wrapper closer
 * (`</profile_data>`, `</entity_1>`, `</user_content>`, …) — the escaped
 * form is literal data and can no longer match a real delimiter (Story
 * 51.5 Open Question 1 resolution: the generic escaper suffices; no
 * tag-specific logic needed, one code path).
 *
 * Matches the original regex semantics:
 *   - requires at least one char between `<` and `>` (so `<>` is left alone)
 *   - allows nested `<` inside (matches first `>` after the opening `<`)
 *   - if no closing `>` exists, leaves the rest of the string untouched
 */
function escapeAngleBracketTags(text: string): string {
  let result = '';
  let i = 0;

  while (i < text.length) {
    const lt = text.indexOf('<', i);
    if (lt === -1) {
      return result + text.slice(i);
    }

    const gt = text.indexOf('>', lt + 1);
    if (gt === -1) {
      return result + text.slice(i);
    }

    if (gt === lt + 1) {
      // `<>` — original regex requires `+`, doesn't match. Pass through and
      // continue scanning AFTER the `>` so we don't loop on the same chars.
      result += text.slice(i, gt + 1);
      i = gt + 1;
      continue;
    }

    result += text.slice(i, lt);
    result += ESCAPED_LT + text.slice(lt + 1, gt) + ESCAPED_GT;
    i = gt + 1;
  }

  return result;
}
