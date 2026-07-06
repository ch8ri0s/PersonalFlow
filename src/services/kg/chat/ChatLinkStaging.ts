// SPDX-License-Identifier: EUPL-1.2
/**
 * Staged link suggestions (Epic 38 close-out).
 *
 * `action: 'link'` proposals must NOT go through the persisted
 * AISuggestion approval pipeline — approving a persisted suggestion
 * creates a new entity, which is exactly wrong for "link to existing".
 * They are staged in-memory (mirroring ChatEnrichmentService's staged
 * enrichments: TTL + LRU cap) and resolved by the confirm handler
 * without any KG mutation.
 */

interface StagedLinkSuggestion {
  existing_entity_id: string;
  entity_name: string;
  staged_at: number;
}

const LINK_STAGING_TTL_MS = 30 * 60 * 1000;
const LINK_STAGING_MAX = 1000;
const stagedLinks = new Map<string, StagedLinkSuggestion>();

function sweepStagedLinks(): void {
  const now = Date.now();
  for (const [id, entry] of stagedLinks) {
    if (now - entry.staged_at > LINK_STAGING_TTL_MS) stagedLinks.delete(id);
  }
  // LRU-ish cap: Map iteration order is insertion order.
  while (stagedLinks.size > LINK_STAGING_MAX) {
    const oldest = stagedLinks.keys().next().value;
    if (oldest === undefined) break;
    stagedLinks.delete(oldest);
  }
}

/** Stage a link proposal so confirm-suggestion can resolve it without a KG write. */
export function stageLinkSuggestion(
  suggestionId: string,
  existingEntityId: string,
  entityName: string
): void {
  sweepStagedLinks();
  stagedLinks.set(suggestionId, {
    existing_entity_id: existingEntityId,
    entity_name: entityName,
    staged_at: Date.now(),
  });
}

/** Peek a staged link proposal (returns null when missing or expired). */
export function getStagedLinkSuggestion(
  suggestionId: string
): { existing_entity_id: string; entity_name: string } | null {
  const entry = stagedLinks.get(suggestionId);
  if (!entry) return null;
  if (Date.now() - entry.staged_at > LINK_STAGING_TTL_MS) {
    stagedLinks.delete(suggestionId);
    return null;
  }
  return {
    existing_entity_id: entry.existing_entity_id,
    entity_name: entry.entity_name,
  };
}

/** Remove a staged link proposal (confirm or dismiss consumed it). */
export function clearStagedLinkSuggestion(suggestionId: string): void {
  stagedLinks.delete(suggestionId);
}
