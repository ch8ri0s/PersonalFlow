// SPDX-License-Identifier: EUPL-1.2
/**
 * Bare-name extraction fallback helpers for ChatExtractionService.
 *
 * When the LLM + heuristic extractor returns no entities for a short
 * message that *looks* like a proper name ("Philippe Schaer", "Sarah
 * Chen", "Jean-Pierre Dupont"), we synthesize a Contact entity from
 * the tokens so the renderer shows a create-card preview instead of
 * the confusing "I could not extract enough information" clarify
 * message.
 *
 * Extracted to a sibling module so ChatExtractionService stays under
 * the project's per-file line cap.
 */

import type { ExtractedEntityCompat } from './ChatExtractionService.types';

/**
 * Wrapper that returns the original list when the model already
 * produced entities, or appends a synthesized Contact when the list
 * was empty AND the message looks like a bare proper name.
 */
export function applyBareNameFallback(
  message: string,
  entities: ExtractedEntityCompat[]
): ExtractedEntityCompat[] {
  if (entities.length > 0) return entities;
  const synthesized = synthesizeContactFromBareName(message);
  return synthesized ? [synthesized] : [];
}

/**
 * Detect whether a message is just a bare proper name. Accepts 1–4
 * tokens, each starting with a capital letter and made of letters /
 * hyphens / apostrophes / accented characters. Returns a synthesized
 * Contact entity matching the IntelligenceService shape so downstream
 * code paths don't need to change.
 *
 * Rejects sentences (any of `.!?`), prose, and inputs longer than 4
 * tokens — the fallback is a UX nicety, not a security boundary.
 */
export function synthesizeContactFromBareName(
  message: string
): ExtractedEntityCompat | null {
  const trimmed = message.trim();
  if (!trimmed) return null;
  if (/[.!?]/.test(trimmed)) return null;
  const tokenRe = /^[A-ZÀ-Ý][A-Za-zÀ-ÿ'-]+$/;
  const tokens = trimmed.split(/\s+/);
  if (tokens.length < 1 || tokens.length > 4) return null;
  if (!tokens.every((t) => tokenRe.test(t))) return null;

  const [first, ...rest] = tokens;
  const last = rest.length > 0 ? rest.join(' ') : undefined;

  return {
    type: 'Contact',
    name: trimmed,
    properties: {
      first_name: first,
      ...(last ? { last_name: last } : {}),
    },
    confidence: 0.6,
    source_text: trimmed,
  };
}
