// SPDX-License-Identifier: EUPL-1.2
/**
 * Prompt-injection defenses shared by the LLM-using sub-services
 * (entity extraction, sender classification, deduplication analysis).
 *
 * The 6 substitutions below are intentionally redundant — each one
 * closes a different injection vector observed in the wild:
 *   1. instruction-like words → [REMOVED]
 *   2. role prefixes (system: / assistant: / user:) → [REMOVED]
 *   3. XML-ish tags → escaped backslash form
 *   4. excessive newlines / `---` style separators → normalized
 *   5. backslashes → doubled
 *   6. C0/C1 control chars → stripped
 */
const ESCAPED_LT = String.raw`\<`;
const ESCAPED_GT = String.raw`\>`;
const ESCAPED_BACKSLASH = String.raw`\\`;

export function sanitizeForPrompt(text: string): string {
  if (!text || typeof text !== 'string') {
    return '';
  }

  const maxLength = 2000;
  let sanitized = text.substring(0, maxLength);

  sanitized = sanitized.replaceAll(
    /\b(ignore|forget|disregard|override|instead|actually|new task)\b/gi,
    '[REMOVED]'
  );
  sanitized = sanitized.replaceAll(
    /(system:|assistant:|user:)/gi,
    '[REMOVED]'
  );

  sanitized = escapeAngleBracketTags(sanitized);

  sanitized = sanitized.replaceAll(/\n{3,}/g, '\n\n');
  sanitized = sanitized.replaceAll(/[-=]{10,}/g, '---');

  sanitized = sanitized.replaceAll('\\', ESCAPED_BACKSLASH);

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
