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
// than a claimed title). The title must also sit at the end of the
// clause or be followed by a clause terminator / at|of|for.
// Nouns that commonly follow a title when it's used as a modifier
// rather than a claimed title: "CEO type", "CEO jokes", "CEO role",
// "VP material". Matching one of these in the lookahead rejects the
// incidental-mention case.
const MODIFIER_NOUN_RE =
  /(?:type|role|material|style|culture|mentality|mindset|life|lifestyle|jokes?|stuff|things?)/;

const DIRECT_TITLE_CONTEXT_RE = new RegExp(
  // Context token: verb-of-being, named/appointed, or possessive
  // pronoun — followed by up to 2 intervening tokens, then the
  // title. Negative lookahead rejects titles immediately followed by
  // "CEO type", "VP jokes" and friends (modifier usage).
  String.raw`\b(?:[Ii]s|[Aa]s|am|are|becomes?|became|named|appointed|our|the|my|their|his|her|your)\s+(?:[A-Za-z]{1,30}\s+){0,2}` +
    KNOWN_TITLE_RE.source +
    String.raw`\b(?!\s+` +
    MODIFIER_NOUN_RE.source +
    String.raw`\b)`,
  'i'
);

/** Company patterns: "at X", "of X", "for X", "works at X" */
const COMPANY_PATTERNS = [
  /\b(?:at|of|for|works?\s+(?:at|for))\s+([A-Z][A-Za-z0-9\s&.'-]+?)(?:\.|,|$)/i,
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
  if (DIRECT_TITLE_CONTEXT_RE.test(message)) {
    const directMatch = TITLE_PATTERNS[1].exec(message);
    if (directMatch) return directMatch[0];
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
 * Treat null, undefined, and empty string as equivalent for drift
 * compare. Entity properties we compare are always strings/numbers in
 * practice, but the type is `unknown` — guard non-primitives so they
 * don't coerce into the useless `"[object Object]"` form (Sonar
 * flagged this as a maintainability smell).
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
        // Reuse the same normalizer the comparison used so non-string
        // property values don't surface as "[object Object]" in the UI
        // drift report. Normalizer returns '' for null/undefined, which
        // we map back to undefined to preserve the "no prior value"
        // signal.
        fresh_current_value:
          freshValue == null ? undefined : normalizeValue(freshValue),
      });
    }
  }
  return drift;
}
