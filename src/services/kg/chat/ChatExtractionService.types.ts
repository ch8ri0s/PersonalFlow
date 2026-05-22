// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared compat shapes used across ChatExtractionService and its
 * sibling helper modules. Kept in a tiny standalone file so the
 * helpers can import them without dragging in the whole service.
 */

/** Minimal entity record returned by IntelligenceService.extractEntities.
 *
 * `properties` is `Record<string, any>` rather than `unknown` to mirror
 * the looser shape produced by both the LLM and heuristic extractors —
 * narrowing it would force every consumer to add type guards for fields
 * the upstream contract has always treated as best-effort.
 */
export interface ExtractedEntityCompat {
  type: string;
  name: string;
  properties: Record<string, any>;
  confidence: number;
  source_text?: string;
}
