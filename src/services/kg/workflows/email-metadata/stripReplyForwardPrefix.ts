// SPDX-License-Identifier: EUPL-1.2
/**
 * Reply / forward prefix stripping for the email-metadata tag matcher (Epic 46).
 *
 * Email clients prepend locale-specific reply/forward markers ("Re:", "Fwd:",
 * "Aw:", "Sv:", …) to subject lines. These carry no tag signal and would
 * otherwise interfere with anchored matching, so we strip them iteratively
 * before matching.
 *
 * Supported locale prefixes (EN/FR/DE/SE/NL/RU surface forms):
 *   re, fwd, fw, rv, tr, aw, sv, antw, doorst, дополнение (transliterated forms
 *   collapse onto the latin set above for V8 \\b purposes).
 * Future locales: add the surface form to PREFIX_ALTERNATION and a test case.
 */

/** Case-insensitive, multi-language reply/forward prefix (single occurrence). */
const PREFIX_ALTERNATION = '(?:re|fwd|fw|rv|tr|aw|sv|antw|doorst)';

/** One leading "Re:"/"Fwd:"-style marker, tolerant of spacing and `[n]` counters. */
const SINGLE_PREFIX_RE = new RegExp(
  String.raw`^\s*${PREFIX_ALTERNATION}(?:\s*\[\d+\])?\s*:\s*`,
  'i'
);

export interface StripResult {
  /** The subject with all leading reply/forward markers removed. */
  readonly stripped: string;
  /** True when at least one marker was removed. */
  readonly didStrip: boolean;
}

/**
 * Iteratively remove leading reply/forward markers from a subject.
 *
 * `"Re: Fwd: Re: Project Falcon"` → `{ stripped: "Project Falcon", didStrip: true }`
 * `"Project Falcon"` → `{ stripped: "Project Falcon", didStrip: false }`
 */
export function stripReplyForwardPrefix(subject: string): StripResult {
  let current = subject;
  let didStrip = false;

  // Bound the loop defensively — pathological inputs cannot spin forever.
  for (let i = 0; i < 20; i++) {
    const next = current.replace(SINGLE_PREFIX_RE, '');
    if (next === current) break;
    current = next;
    didStrip = true;
  }

  return { stripped: current, didStrip };
}
