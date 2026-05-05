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
export function sanitizeForPrompt(text: string): string {
  if (!text || typeof text !== 'string') {
    return '';
  }

  const maxLength = 2000;
  let sanitized = text.substring(0, maxLength);

  sanitized = sanitized.replace(
    /\b(ignore|forget|disregard|override|instead|actually|new task)\b/gi,
    '[REMOVED]'
  );
  sanitized = sanitized.replace(/(system:|assistant:|user:)/gi, '[REMOVED]');

  sanitized = sanitized.replace(/<([^>]+)>/g, '\\<$1\\>');

  sanitized = sanitized.replace(/\n{3,}/g, '\n\n');
  sanitized = sanitized.replace(/[-=]{10,}/g, '---');

  sanitized = sanitized.replace(/\\/g, '\\\\');

  // eslint-disable-next-line no-control-regex
  sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  sanitized = sanitized.replace(/[ \t]+/g, ' ');

  return sanitized.trim();
}
