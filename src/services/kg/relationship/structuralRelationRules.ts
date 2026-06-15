// SPDX-License-Identifier: EUPL-1.2
import type { RelationType } from '../RelationshipService.types';

export type { RelationTier } from '../RelationshipService.types';

/**
 * Deterministic mapping from import source-field keys to relation types.
 * Only these four fields are wired structurally (no LLM). All other fields
 * are left for the inference tier.
 */
export const STRUCTURAL_RELATION_RULES: ReadonlyMap<string, RelationType> =
  new Map([
    ['company', 'works_at'],
    ['email', 'has_email'],
    ['phone', 'has_phone'],
    ['linkedin_url', 'has_social_profile'],
  ]);
