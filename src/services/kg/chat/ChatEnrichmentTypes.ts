// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared types for the chat enrichment pipeline.
 *
 * Extracted from ChatEnrichmentService.ts so the service, its parser helpers,
 * and its relation helpers can share these shapes without forming an import
 * cycle. Re-exported from ChatEnrichmentService.ts for backward compatibility.
 */

export interface FieldUpdate {
  field: string; // snake_case: 'title', 'email', 'phone'
  current_value?: string;
  proposed_value: string;
}

export interface RelationProposal {
  relation_type: string; // e.g. 'works_at'
  target_entity_type: string;
  target_entity_name: string;
  target_entity_id?: string; // set if existing entity found
  action: 'create-relation' | 'update-relation';
}

export interface EnrichmentResult {
  enrichment_id: string;
  target_entity_id: string;
  target_entity_name?: string;
  updates: FieldUpdate[];
  relations: RelationProposal[];
}
