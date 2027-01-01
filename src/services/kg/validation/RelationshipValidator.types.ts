// SPDX-License-Identifier: EUPL-1.2
/**
 * Types for `RelationshipValidator` and its rule modules (e.g.
 * `personRelationRules.ts`). A separate file so rule modules can import them
 * without an import cycle through the validator. `RelationshipValidator`
 * re-exports them for existing importers.
 */
import type { RelationType } from '../RelationshipService.types';
import type { PersonRelationType } from '../../../shared/relations/personRelationTypes';

export interface ValidationRule {
  name: string;
  validate: (context: ValidationContext) => Promise<ValidationResult>;
  severity: 'error' | 'warning';
}

export interface ValidationContext {
  from_entity_id: string;
  to_entity_id: string;
  relation_type: RelationType | string;
  properties?: Record<string, any>;
  from_entity?: any;
  to_entity?: any;
  existing_relations?: any[];
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings?: string[];
  /** Set when the person duplicate rule refused the create (Story 95.2). */
  duplicate?: PersonDuplicateRefusal;
}

/**
 * Story 95.2 — the stored relation that refused a person-relation create, so
 * the app can word the refusal itself (en/fr) and add the Past guidance when
 * the stored row has ended.
 */
export interface PersonDuplicateRefusal {
  from_entity_id: string;
  /** Null when the contact has no name (the app words it as unnamed). */
  from_name: string | null;
  to_entity_id: string;
  to_name: string | null;
  relation_type: PersonRelationType;
  is_ended: boolean;
}

export interface CardinalityRule {
  max?: number; // Maximum number of relations of this type
  min?: number; // Minimum number of relations of this type
  require_unique?: boolean; // Must have unique to_entity_id
  require_primary?: boolean; // Must have exactly one with is_primary=true
}

export interface TypeCompatibilityRule {
  from_types: string[]; // Allowed from_entity types
  to_types: string[]; // Allowed to_entity types
}
