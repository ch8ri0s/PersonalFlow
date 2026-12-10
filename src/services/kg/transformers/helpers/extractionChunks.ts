// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared chunking for LLM entity extraction (Story 91.7, FR-L27, NFR-CF8).
 *
 * Extraction text is never cut: text whose sanitized form would overflow the
 * per-chunk budget is split into chunks that each fit, extracted chunk by
 * chunk and merged. The budget is derived from `OLLAMA_NUM_CTX`.
 *
 * Budget (bytes bound tokens from above: every token covers ≥ 1 UTF-8 byte):
 *   bytes(sanitized chunk) ≤ OLLAMA_NUM_CTX − output reserve − template
 *   overhead − bytes(prompt without the text) − retry/hint reserve.
 *
 * Splitting prefers paragraph, then line, then sentence, then whitespace
 * boundaries; a hard split happens only inside a run with no boundary, and
 * never inside a surrogate pair. The chunks are raw slices that partition the
 * text exactly (`chunks.join('') === text`): no overlap, nothing dropped.
 * The caller supplies `measure` (UTF-8 bytes of the chunk AFTER its own
 * sanitizer), because sanitizing is not additive (tag escaping across a
 * boundary, whitespace collapsing, trimming) — every emitted chunk is
 * measured exactly.
 */
import { OLLAMA_NUM_CTX } from '../../../ai/ollamaConfig';

/**
 * Output-token reserve of one extraction request, sent as the request's
 * output budget (`max_new_tokens` / `maxOutputTokens`) and kept free in the
 * context budget. Story 51.3 derivation: the largest golden fixtures yield
 * 4 entities at ≈120–150 tokens each plus array overhead ≈ 600 tokens worst
 * case; 768 adds ~25% headroom.
 */
export const EXTRACTION_MAX_OUTPUT_TOKENS = 768;

/**
 * Tokens the chat template adds around the prompt (role markers, special
 * tokens). Same generous value as the NL query budget (Story 91.5).
 */
export const EXTRACTION_TEMPLATE_OVERHEAD_TOKENS = 512;

/** UTF-8 byte length. */
export function utf8Bytes(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

export interface ExtractionChunkBudgetInput {
  /** Bytes of the prompt built with empty content (everything but the text). */
  fixedPromptBytes: number;
  /** Output reserve, also sent as the request's output-token budget. */
  outputTokens: number;
  /** Retry prompt / JSON hint bytes the request may add; 0 when none. */
  reserveBytes: number;
}

/**
 * Bytes one sanitized chunk may take. Throws when the fixed parts alone do
 * not fit `OLLAMA_NUM_CTX` (a configuration error, never a silent cut).
 */
export function extractionChunkBudget({
  fixedPromptBytes,
  outputTokens,
  reserveBytes,
}: ExtractionChunkBudgetInput): number {
  const budget =
    OLLAMA_NUM_CTX -
    outputTokens -
    EXTRACTION_TEMPLATE_OVERHEAD_TOKENS -
    fixedPromptBytes -
    reserveBytes;
  if (budget <= 0) {
    throw new Error(
      `extraction_budget_exhausted: the prompt leaves no room for text within num_ctx ${OLLAMA_NUM_CTX}`
    );
  }
  return budget;
}

/** Boundary levels, coarsest first. A cut falls right AFTER each match. */
const BOUNDARY_LEVELS: readonly RegExp[] = [
  /\n[ \t]*\n/g, // paragraph
  /\n/g, // line
  /[.!?]\s+/g, // sentence (last mark of a run; no backtracking)
  /\s+/g, // whitespace
];

/** Pieces of `text` cut right after every match of `boundary`. */
function cutAfter(text: string, boundary: RegExp): string[] {
  const pieces: string[] = [];
  let start = 0;
  for (const match of text.matchAll(boundary)) {
    const end = match.index + match[0].length;
    if (end > start && end < text.length) {
      pieces.push(text.slice(start, end));
      start = end;
    }
  }
  pieces.push(text.slice(start));
  return pieces;
}

/** True when a surrogate pair (one astral code point) starts at `index`. */
function startsSurrogatePair(text: string, index: number): boolean {
  return (text.codePointAt(index) ?? 0) > 0xffff;
}

/**
 * Length (UTF-16 units) of the longest prefix of `text` that fits, found by
 * binary search, never ending on a high surrogate, and at least one code
 * point (so a tiny budget cannot loop forever).
 */
function fittingPrefixLength(
  text: string,
  maxBytes: number,
  measure: (chunk: string) => number
): number {
  let lo = 1;
  let hi = text.length;
  let best = 0;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (measure(text.slice(0, mid)) <= maxBytes) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best > 0 && startsSurrogatePair(text, best - 1)) best -= 1;
  if (best > 0) return best;
  return startsSurrogatePair(text, 0) ? 2 : 1;
}

/** Hard split of a run with no boundary, prefix by fitting prefix. */
function hardSplit(
  text: string,
  maxBytes: number,
  measure: (chunk: string) => number
): string[] {
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > 0) {
    if (measure(rest) <= maxBytes) {
      chunks.push(rest);
      break;
    }
    const length = fittingPrefixLength(rest, maxBytes, measure);
    chunks.push(rest.slice(0, length));
    rest = rest.slice(length);
  }
  return chunks;
}

/**
 * Number of leading `pieces` (from `start`) whose joined text fits, by
 * galloping then binary search, so packing costs O(log n) exact measures per chunk instead
 * of one per piece. Every accepted count is measured exactly; 0 means the
 * first piece alone is over budget.
 */
function fittingPieceCount(
  pieces: readonly string[],
  start: number,
  maxBytes: number,
  measure: (chunk: string) => number
): number {
  const available = pieces.length - start;
  const fits = (count: number): boolean =>
    measure(pieces.slice(start, start + count).join('')) <= maxBytes;
  // Gallop: double until a count does not fit, so each probe joins at most
  // about twice a chunk's worth of text, never the whole remainder.
  let best = 0;
  let probe = 1;
  while (probe <= available && fits(probe)) {
    best = probe;
    probe *= 2;
  }
  let lo = best + 1;
  let hi = Math.min(probe, available + 1) - 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid)) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

function splitAtLevel(
  text: string,
  level: number,
  maxBytes: number,
  measure: (chunk: string) => number
): string[] {
  if (measure(text) <= maxBytes) return [text];
  if (level >= BOUNDARY_LEVELS.length) {
    return hardSplit(text, maxBytes, measure);
  }

  const pieces = cutAfter(text, BOUNDARY_LEVELS[level]);
  const chunks: string[] = [];
  let start = 0;
  while (start < pieces.length) {
    const count = fittingPieceCount(pieces, start, maxBytes, measure);
    if (count === 0) {
      // One piece over budget on its own: split it at the next level.
      chunks.push(...splitAtLevel(pieces[start], level + 1, maxBytes, measure));
      start += 1;
    } else {
      chunks.push(pieces.slice(start, start + count).join(''));
      start += count;
    }
  }
  return chunks;
}

/**
 * Split `text` into chunks whose `measure` is ≤ `maxBytes`. The chunks
 * concatenate back to `text` exactly. Text that fits is returned whole.
 */
export function splitForExtraction(
  text: string,
  maxBytes: number,
  measure: (chunk: string) => number
): string[] {
  if (Number.isNaN(maxBytes) || maxBytes <= 0) {
    throw new Error('splitForExtraction: maxBytes must be positive');
  }
  if (text === '') return [];
  return splitAtLevel(text, 0, maxBytes, measure);
}

type PropertyBag = Record<string, unknown>;

function isPropertyBag(value: unknown): value is PropertyBag {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `kept[bag]` with the keys it lacks filled from `later[bag]`; first value wins. */
function fillMissing<T extends object>(
  kept: T,
  later: T,
  bag: 'properties' | 'fields'
): T {
  const keptBag = (kept as PropertyBag)[bag];
  const laterBag = (later as PropertyBag)[bag];
  if (!isPropertyBag(laterBag)) return kept;
  if (keptBag !== undefined && !isPropertyBag(keptBag)) return kept;
  const keptProps = isPropertyBag(keptBag) ? keptBag : undefined;
  return { ...kept, [bag]: { ...laterBag, ...keptProps } };
}

/**
 * Merge per-chunk results: entities are deduplicated by type + lower-cased
 * trimmed name, the first occurrence wins. A later duplicate (another chunk)
 * still contributes the `properties` / `fields` keys the first one lacks
 * (shallow; the first value wins on conflicts). Inputs are not mutated.
 */
export function dedupeExtracted<T extends { type: string; name: string }>(
  entities: readonly T[]
): T[] {
  const indexByKey = new Map<string, number>();
  const merged: T[] = [];
  for (const entity of entities) {
    const key = `${entity.type}\u0000${entity.name.trim().toLowerCase()}`;
    const index = indexByKey.get(key);
    if (index === undefined) {
      indexByKey.set(key, merged.length);
      merged.push(entity);
      continue;
    }
    merged[index] = fillMissing(
      fillMissing(merged[index], entity, 'properties'),
      entity,
      'fields'
    );
  }
  return merged;
}
