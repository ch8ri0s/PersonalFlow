// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatEnrichmentParsers — pure text-parsing helpers used by
 * ChatEnrichmentService. Extracted to a sibling module so the service
 * file stays under the 500-line cap without dropping the regex
 * tightening that P-15 and the Epic 38 review produced.
 *
 * All exports are stateless pure functions / constants. No service
 * dependencies, no I/O. Safe to import from tests.
 */

import type { FieldUpdate } from './ChatEnrichmentService';

/**
 * Drift result surfaced when a field's current value changed between
 * staging and applying. The staged enrichment is preserved so the
 * caller can re-present it with the fresh values.
 */
export interface EnrichmentDriftDetail {
  field: string;
  staged_current_value?: string;
  fresh_current_value?: string;
}

/**
 * Title/role patterns: "CEO of X", "is a VP", "works as PM"
 *
 * P-15 note: the "is/as + noun + at/of/for" pattern is kept narrow —
 * the trailing preposition is required so "he is happy at home"
 * doesn't capture "happy" as a title. The direct-title pattern only
 * matches known executive / IC titles so generic adjectives ("is the
 * best") never match.
 */
// Known title vocabulary, referenced from two places below.
const KNOWN_TITLE_RE =
  /(?:CEO|CTO|CFO|COO|VP|SVP|EVP|Director|Manager|Engineer|Designer|Founder|Partner|Head|Lead|Principal)/;

// Sonar sonarjs/regex-complexity asked us to drop the inline
// alternations. We keep KNOWN_TITLE_RE as a shared subpattern but
// make the leading verb-of-being / article match case-insensitive so
// the inner alternations collapse from 8 → 4 each.
const TITLE_VERB_BE = /\b(?:is|as)/i;
const TITLE_OPT_ARTICLE = /(?:a|an|the)?\s*/i;
const TITLE_PREP = /\s+(?:at|of|for)\s+/;

const TITLE_PATTERNS = [
  // P-15 + Epic 38 review finding #21: "is/as + optional article +
  // OPTIONAL capitalised adjective(s) + a known title word + at/of/for".
  // The pattern REQUIRES the captured phrase to end with a known
  // title suffix (CEO, Director, Manager, Engineer, ...). That rejects
  // free-text like "Really Great Person" while still allowing "Senior
  // Product Manager" or "Head of Engineering".
  // Named sub-patterns (TITLE_VERB_BE, TITLE_OPT_ARTICLE, TITLE_PREP) keep
  // each piece under Sonar's regex complexity limit (S5843) and avoid \\
  // escaping (S7780).
  new RegExp(
    TITLE_VERB_BE.source +
      String.raw`\s+` +
      TITLE_OPT_ARTICLE.source +
      String.raw`((?:[A-Z][A-Za-z&/-]{1,30}\s+){0,2}` +
      KNOWN_TITLE_RE.source +
      String.raw`)` +
      TITLE_PREP.source,
    'i'
  ),
  new RegExp(String.raw`\b${KNOWN_TITLE_RE.source}\b`, 'i'),
  /\btitle\s*(?:is|:)\s*(.+?)(?:\.|,|$)/i,
];

// Finding #22: the direct-title pattern (bare "CEO") only fires when
// the surrounding text includes a verb-of-being / possessive cue AND
// the title is NOT immediately followed by a non-descriptor noun like
// "type", "role", "jokes" (which signal incidental mentions rather
// than a claimed title).
//
// The original single DIRECT_TITLE_CONTEXT_RE exceeded Sonar's 20-token
// regex complexity limit (S5843). Split into two focused patterns that
// each stay well within the limit; hasDirectTitleContext() composes them.
const CONTEXT_VERBS_RE =
  /\b(?:is|as|am|are|becomes?|became|named|appointed)\b/i;
const CONTEXT_POSSESSION_RE = /\b(?:our|the|my|their|his|her|your)\b/i;

// Nouns that commonly follow a title when it's used as a modifier
// rather than a claimed title: "CEO type", "CEO jokes", "CEO role",
// "VP material". Matching one of these in the lookahead rejects the
// incidental-mention case.
const MODIFIER_NOUN_RE =
  /(?:type|role|material|style|culture|mentality|mindset|life|lifestyle|jokes?|stuff|things?)/;

/**
 * True when `message` contains a verb-of-being or possessive within
 * 50 chars before the matched title position AND the title is not
 * immediately followed by a modifier noun.
 */
function hasDirectTitleContext(message: string, titleIndex: number): boolean {
  const prefix = message.slice(Math.max(0, titleIndex - 50), titleIndex);
  if (!CONTEXT_VERBS_RE.test(prefix) && !CONTEXT_POSSESSION_RE.test(prefix)) {
    return false;
  }
  const suffix = message.slice(titleIndex);
  return !MODIFIER_NOUN_RE.test(suffix);
}

/** Company patterns: "at X", "of X", "for X", "works at X" */
const COMPANY_PATTERNS = [
  // S5869: with the /i flag, [A-Z] already covers lowercase — [a-z] removed.
  /\b(?:at|of|for|works?\s+(?:at|for))\s+([A-Z][A-Z0-9\s&.'-]+?)(?:\.|,|$)/i,
  /\bcompany\s*(?:is|:)\s*(.+?)(?:\.|,|$)/i,
];

const EMAIL_PATTERN = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

/**
 * Phone pattern.
 *
 * P-15: the original `[\d\s()-]{7,}` happily matched "12 345 (01) abc"
 * in unrelated copy because it only required 7+ characters from the
 * set, not 7+ *digits*. The tightened form requires at least 7 digits
 * total across the span (counted via a post-match digit tally) and
 * drops the capture to a simple span; callers should normalise.
 * S6397: [\d] simplified to \d (single-char class is unnecessary).
 */
const PHONE_PATTERN = /(\+?(?:\d[\s()-]?){7,})/;
const PHONE_MIN_DIGITS = 7;

const URL_PATTERN = /(https?:\/\/[^\s,]+)/i;

export function extractTitle(message: string): string | null {
  const titleIsMatch = TITLE_PATTERNS[2].exec(message);
  if (titleIsMatch) return titleIsMatch[1].trim();

  // Finding #22: require a verb-of-being / possessive context around
  // the bare title before we accept it. That rejects incidental
  // mentions like "we aren't the CEO type" while still matching
  // "She is the CEO", "appointed CEO", "our new CEO".
  const directMatch = TITLE_PATTERNS[1].exec(message);
  if (directMatch && hasDirectTitleContext(message, directMatch.index)) {
    return directMatch[0];
  }

  const isAMatch = TITLE_PATTERNS[0].exec(message);
  if (isAMatch) return isAMatch[1].trim();

  return null;
}

export function extractCompany(message: string): string | null {
  for (const pattern of COMPANY_PATTERNS) {
    const match = pattern.exec(message);
    if (match) return match[1].trim();
  }
  return null;
}

export function extractEmail(message: string): string | null {
  const match = EMAIL_PATTERN.exec(message);
  return match ? match[1] : null;
}

export function extractPhone(message: string): string | null {
  const match = PHONE_PATTERN.exec(message);
  if (!match) return null;
  // P-15: require PHONE_MIN_DIGITS real digits in the matched span so
  // separator-heavy false positives like "12 (34) 56" are rejected.
  const digitCount = match[1].replaceAll(/\D/g, '').length;
  if (digitCount < PHONE_MIN_DIGITS) return null;
  return match[1].trim();
}

export function extractUrl(message: string): string | null {
  const match = URL_PATTERN.exec(message);
  return match ? match[1] : null;
}

/**
 * Treat null, undefined, and empty string as equivalent for drift compare.
 * Non-primitive values are serialised via JSON to avoid the useless
 * "[object Object]" form (S6551 / mirrors normalizeValue in ChatEnrichmentService).
 */
export function normalizeValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  // Non-primitive: canonicalise via JSON so objects/arrays still have
  // a stable string form for drift comparison, and never collapse to
  // "[object Object]".
  try {
    return JSON.stringify(value);
  } catch {
    return '';
  }
}

/**
 * P-6: compare each staged `current_value` against the freshly-read
 * property. Returns one detail entry per drifted field, or empty if
 * the staged view still matches reality.
 */
export function detectDrift(
  updates: FieldUpdate[],
  freshProps: Record<string, unknown>
): EnrichmentDriftDetail[] {
  const drift: EnrichmentDriftDetail[] = [];
  for (const update of updates) {
    const freshValue = freshProps[update.field];
    const stagedCurrent = update.current_value;
    if (normalizeValue(freshValue) !== normalizeValue(stagedCurrent)) {
      drift.push({
        field: update.field,
        staged_current_value: stagedCurrent,
        // Reuse normalizeValue so non-primitive fresh values never surface
        // as "[object Object]" in the UI drift report (S6551).
        fresh_current_value:
          freshValue == null ? undefined : normalizeValue(freshValue),
      });
    }
  }
  return drift;
}
