// SPDX-License-Identifier: EUPL-1.2
/**
 * Unified, boundary-aware truncation for LLM prompt content (Story 51.5,
 * FR-AR14). One home for the previously scattered caps (2000 in
 * promptSafety, 8000/12000 locals in LinkedInProfileLLMExtractor, the
 * "32K context" comment in intelligence/extraction/prompts.ts).
 *
 * Context budget: Gemma-3-1B-IT has a 32K-TOKEN context (~128K chars at
 * ≈4 chars/token). The caps below are deliberately far smaller — they bound
 * LATENCY on a 1B CPU model and reserve room for the instruction prompt +
 * generation budget, not the context ceiling.
 *
 * Truncation never slices a word, sentence, or JSON token in half (the old
 * `substring(0, N)` hard cut corrupted values mid-string); a cut is marked
 * with `…[truncated]` so the model knows content is incomplete.
 */

/** Default cap for sanitized free-text content (entity/dedup/sender paths). */
export const SANITIZE_MAX_CHARS = 2_000;

/** Visible profile text fed to rich-profile extraction. */
export const VISIBLE_TEXT_MAX_CHARS = 8_000;

/** Stringified LinkedIn Voyager JSON fed to rich-profile extraction. */
export const VOYAGER_JSON_MAX_CHARS = 12_000;

/** Marker appended whenever content was cut. */
export const TRUNCATION_MARKER = '…[truncated]';

/** Sentence-ending punctuation used as preferred prose boundaries. */
const SENTENCE_END = /[.!?\n]/;

/**
 * Truncate prose at the last sentence boundary ≤ max; fall back to the last
 * whitespace boundary; hard-cut only when the text has no boundary at all.
 * Single pass over at most `max` chars — O(max).
 */
export function truncateAtBoundary(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  const window = text.slice(0, max);

  let sentenceEnd = -1;
  let whitespace = -1;
  for (let i = window.length - 1; i >= 0; i--) {
    const ch = window[i];
    if (sentenceEnd === -1 && SENTENCE_END.test(ch)) {
      sentenceEnd = i;
      break; // sentence boundary wins; nothing better to the left
    }
    if (whitespace === -1 && /\s/.test(ch)) {
      whitespace = i;
    }
  }

  if (sentenceEnd > 0) {
    return window.slice(0, sentenceEnd + 1).trimEnd() + TRUNCATION_MARKER;
  }
  if (whitespace > 0) {
    return window.slice(0, whitespace).trimEnd() + TRUNCATION_MARKER;
  }
  return window + TRUNCATION_MARKER;
}

/** JSON structural characters usable as cut points. */
const JSON_BOUNDARY = new Set([',', '{', '}', '[', ']', '"']);

/**
 * Truncate a (stringified) JSON blob at the last structural boundary ≤ max —
 * never mid-token/mid-value. The result is a FRAGMENT (fed to the model as
 * text evidence, not parsed), so validity is not required; the marker tells
 * the model the blob is incomplete (Story 51.5 OQ3 resolution, per the
 * review template's `…[truncated]`).
 */
export function truncateJsonAtBoundary(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  const window = text.slice(0, max);
  for (let i = window.length - 1; i >= 0; i--) {
    if (JSON_BOUNDARY.has(window[i])) {
      return window.slice(0, i + 1) + TRUNCATION_MARKER;
    }
  }
  return window + TRUNCATION_MARKER;
}
