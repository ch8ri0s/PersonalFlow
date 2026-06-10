// SPDX-License-Identifier: EUPL-1.2
/**
 * SubjectTagMatcher — deterministic, on-device subject → existing-tag matcher
 * for the email-metadata tag workflow (Epic 46, Story 46.2).
 *
 * Pure logic: no DB, no network, no LLM. Consumes an `EmailHeaderEnvelope`
 * (header-only — see Epic 46 NFR-EM1) and returns structured `TagHit` records
 * that Story 46.3 turns into `tagged_with` suggestions.
 *
 * Performance: ONE combined alternation regex is precompiled per matcher
 * instance, so a single `matchAll` pass over the subject finds every hit in
 * roughly linear time regardless of tag count (NFR-EM3 / AC11).
 */

import type { EmailHeaderEnvelope } from '../../../../plugins/core/types';
import { stripReplyForwardPrefix } from './stripReplyForwardPrefix';

/** A tag eligible for email-metadata matching (already filtered for opt-out). */
export interface MatcherTagConfig {
  readonly id: string;
  readonly name: string;
}

export type TagMatchKind =
  | 'subject_exact'
  | 'subject_normalized'
  | 'subject_after_strip';

export interface TagHit {
  readonly tagId: string;
  readonly tagName: string;
  readonly matchKind: TagMatchKind;
  readonly confidence: number;
  readonly matchedSpan: { start: number; end: number; text: string };
}

/** Internal compiled representation of one tag. */
interface CompiledTag {
  readonly id: string;
  readonly name: string;
  /** NFKC-normalized, lowercased, single-spaced — the lookup key. */
  readonly lookupKey: string;
  /** True when NFKC normalization changed the raw tag name. */
  readonly normChanged: boolean;
  /** Regex-source fragment for this tag (escaped, whitespace-tolerant). */
  readonly pattern: string;
  /** Length used for longest-match alternation ordering + tie-break. */
  readonly nameLength: number;
}

/**
 * Common words that are weak tag signals when they land at the END of a
 * subject (e.g. tag "Team" matching "Friday Update Team"). Kept intentionally
 * tiny — this is a heuristic penalty, not a dictionary.
 */
const TRAILING_WEAK_WORDS = new Set([
  'team',
  'update',
  'updates',
  'meeting',
  'sync',
  'call',
  'review',
  'notes',
  'planning',
  'reminder',
  'invite',
  'news',
]);

/** Escape regex metacharacters; collapse internal whitespace into `\s+`. */
function buildTagPattern(normalizedName: string): string {
  return normalizedName
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
    .replace(/\s+/g, String.raw`\s+`);
}

/** Pick the match kind from the normalization / strip signals (AC9). */
function resolveMatchKind(
  normChanged: boolean,
  didStrip: boolean
): TagMatchKind {
  if (normChanged) return 'subject_normalized';
  if (didStrip) return 'subject_after_strip';
  return 'subject_exact';
}

function toLookupKey(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export class SubjectTagMatcher {
  private readonly denylistPatterns: RegExp[];
  private readonly byLookupKey: Map<string, CompiledTag>;
  private readonly combinedRegex: RegExp | null;

  constructor(options: {
    tags: MatcherTagConfig[];
    denylistPatterns?: RegExp[];
  }) {
    this.denylistPatterns = options.denylistPatterns ?? [];
    this.byLookupKey = new Map();

    const compiled: CompiledTag[] = [];
    for (const tag of options.tags) {
      const rawName = (tag.name ?? '').trim();
      if (!rawName) continue;
      const normalizedName = rawName.normalize('NFKC');
      const lookupKey = toLookupKey(rawName);
      if (!lookupKey || this.byLookupKey.has(lookupKey)) continue;

      const entry: CompiledTag = {
        id: tag.id,
        name: rawName,
        lookupKey,
        normChanged: normalizedName !== rawName,
        pattern: buildTagPattern(normalizedName),
        nameLength: normalizedName.length,
      };
      compiled.push(entry);
      this.byLookupKey.set(lookupKey, entry);
    }

    if (compiled.length === 0) {
      this.combinedRegex = null;
    } else {
      // Longest names first so the alternation prefers the longest match at a
      // given offset (e.g. "AI Strategy" wins over "AI") — AC12.
      const alternation = compiled
        .slice()
        .sort((a, b) => b.nameLength - a.nameLength)
        .map((t) => t.pattern)
        .join('|');
      this.combinedRegex = new RegExp(
        String.raw`\b(?:${alternation})\b`,
        'giu'
      );
    }
  }

  /** Number of eligible tags compiled into the matcher (test/observability). */
  get tagCount(): number {
    return this.byLookupKey.size;
  }

  match(envelope: EmailHeaderEnvelope): TagHit[] {
    const rawSubject = envelope.subject ?? '';
    // Fast paths (AC10).
    if (rawSubject.trim() === '' || this.combinedRegex === null) return [];

    // Denylist suppresses the whole envelope (AC5) — matched against the raw,
    // un-stripped subject. We deliberately do NOT log the subject text (PII).
    for (const pattern of this.denylistPatterns) {
      if (pattern.test(rawSubject)) return [];
    }

    const { stripped, didStrip } = stripReplyForwardPrefix(rawSubject);
    const nfkcSubject = stripped.normalize('NFKC');
    const subjectNormChanged = nfkcSubject !== stripped;

    const hits: TagHit[] = [];
    this.combinedRegex.lastIndex = 0;
    for (const m of nfkcSubject.matchAll(this.combinedRegex)) {
      const text = m[0];
      const start = m.index ?? 0;
      const end = start + text.length;
      const tag = this.byLookupKey.get(toLookupKey(text));
      if (!tag) continue;

      const normChanged = subjectNormChanged || tag.normChanged;
      const matchKind = resolveMatchKind(normChanged, didStrip);

      const confidence = this.scoreHit({
        normChanged,
        didStrip,
        subject: nfkcSubject,
        end,
        text,
      });

      hits.push({
        tagId: tag.id,
        tagName: tag.name,
        matchKind,
        confidence,
        matchedSpan: { start, end, text },
      });
    }

    // Stable ordering: by start asc, ties by name length DESC (AC12).
    hits.sort((a, b) => {
      if (a.matchedSpan.start !== b.matchedSpan.start) {
        return a.matchedSpan.start - b.matchedSpan.start;
      }
      return b.matchedSpan.text.length - a.matchedSpan.text.length;
    });
    return hits;
  }

  private scoreHit(args: {
    normChanged: boolean;
    didStrip: boolean;
    subject: string;
    end: number;
    text: string;
  }): number {
    let confidence = 1;
    if (args.normChanged) confidence -= 0.05; // AC8 / AC3
    if (args.didStrip) confidence -= 0.05; // AC8 / AC4

    // Trailing-position weak-word penalty (AC8).
    const isTrailing = args.subject.slice(args.end).trim() === '';
    if (isTrailing && TRAILING_WEAK_WORDS.has(args.text.toLowerCase().trim())) {
      confidence -= 0.1;
    }

    // Clamp to a sane band — never below 0, never above 1.
    return Math.min(1, Math.max(0, Number(confidence.toFixed(4))));
  }
}

/** Default subject denylist patterns (AC5). Overridable via settings (46.7). */
export const DEFAULT_SUBJECT_DENYLIST: readonly string[] = [
  String.raw`^automated\s+notification:`,
  '^do[- ]not[- ]reply',
  String.raw`^undelivered\s+mail\s+returned`,
];

/** Compile string patterns into RegExp, skipping invalid entries safely. */
export function compileDenylist(patterns: readonly string[]): RegExp[] {
  const compiled: RegExp[] = [];
  for (const p of patterns) {
    try {
      compiled.push(new RegExp(p, 'i'));
    } catch {
      // Invalid user-supplied regex — skip rather than crash the batch.
    }
  }
  return compiled;
}
