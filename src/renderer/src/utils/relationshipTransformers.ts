/**
 * Relationship Data Transformers
 *
 * Transforms relationship data between backend (snake_case) and frontend (camelCase)
 * following PersonalFlow's architectural naming convention separation.
 *
 * CRITICAL: Backend uses snake_case, Frontend uses camelCase
 * This file is the transformation boundary between the two layers.
 */

import { z } from 'zod';

/**
 * Frontend relationship types (camelCase)
 */
export type FrontendRelationType =
  // Contact relationships
  | 'hasEmail'
  | 'hasPhone'
  | 'hasSocialProfile'
  | 'worksAt'
  | 'reportsTo'
  | 'manages'
  // Company relationships
  | 'subsidiaryOf'
  | 'partnerWith'
  | 'competitorOf'
  // Meeting relationships
  | 'participatedIn'
  | 'organized'
  | 'invitedTo'
  // Tag relationships
  | 'taggedWith'
  | 'categorizedAs'
  // Generic
  | 'relatedTo'
  | 'associatedWith'
  | 'derivedFrom'
  | string; // Allow custom types

/**
 * Backend relationship types (snake_case)
 */
export type BackendRelationType =
  // Contact relationships
  | 'has_email'
  | 'has_phone'
  | 'has_social_profile'
  | 'works_at'
  | 'employee_of' // Alias for works_at
  | 'reports_to'
  | 'manages'
  // Company relationships
  | 'subsidiary_of'
  | 'partner_with'
  | 'competitor_of'
  // Meeting relationships
  | 'participated_in'
  | 'organized'
  | 'invited_to'
  // Tag relationships
  | 'tagged_with'
  | 'categorized_as'
  // Generic
  | 'related_to'
  | 'associated_with'
  | 'derived_from'
  | string; // Allow custom types

/**
 * Frontend Relation interface (camelCase properties)
 */
export interface FrontendRelation {
  id: string;
  fromEntityId: string;
  toEntityId: string;
  relationType: FrontendRelationType;
  properties?: Record<string, any>;
  strength?: number;
  confidence?: number;
  source?: string;
  sourceMetadata?: Record<string, any>;
  validFrom?: Date | string;
  validTo?: Date | string;
  isCurrent?: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
  createdBy?: string;
}

/**
 * Backend Relation interface (snake_case properties)
 */
export interface BackendRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: BackendRelationType;
  properties?: Record<string, any>;
  strength?: number;
  confidence?: number;
  source?: string;
  source_metadata?: Record<string, any>;
  valid_from?: Date | string;
  valid_to?: Date | string;
  is_current?: boolean | number; // SQLite stores as 0/1
  created_at?: Date | string;
  updated_at?: Date | string;
  created_by?: string;
}

/**
 * Transform snake_case relation type to camelCase
 */
export function transformRelationType(
  backendType: BackendRelationType
): FrontendRelationType {
  // Map of known transformations
  const typeMap: Record<string, FrontendRelationType> = {
    has_email: 'hasEmail',
    has_phone: 'hasPhone',
    has_social_profile: 'hasSocialProfile',
    works_at: 'worksAt',
    employee_of: 'worksAt', // Normalize employee_of to worksAt
    reports_to: 'reportsTo',
    manages: 'manages',
    subsidiary_of: 'subsidiaryOf',
    partner_with: 'partnerWith',
    competitor_of: 'competitorOf',
    participated_in: 'participatedIn',
    organized: 'organized',
    invited_to: 'invitedTo',
    tagged_with: 'taggedWith',
    categorized_as: 'categorizedAs',
    related_to: 'relatedTo',
    associated_with: 'associatedWith',
    derived_from: 'derivedFrom',
  };

  // Return mapped type or convert snake_case to camelCase
  if (typeMap[backendType]) {
    return typeMap[backendType];
  }

  // Generic snake_case to camelCase conversion
  return backendType.replace(/_([a-z])/g, (_, letter) =>
    letter.toUpperCase()
  ) as FrontendRelationType;
}

/**
 * Transform camelCase relation type back to snake_case (for API calls)
 */
export function reverseTransformRelationType(
  frontendType: FrontendRelationType
): BackendRelationType {
  // Map of known reverse transformations
  const reverseMap: Record<string, BackendRelationType> = {
    hasEmail: 'has_email',
    hasPhone: 'has_phone',
    hasSocialProfile: 'has_social_profile',
    worksAt: 'works_at',
    reportsTo: 'reports_to',
    manages: 'manages',
    subsidiaryOf: 'subsidiary_of',
    partnerWith: 'partner_with',
    competitorOf: 'competitor_of',
    participatedIn: 'participated_in',
    organized: 'organized',
    invitedTo: 'invited_to',
    taggedWith: 'tagged_with',
    categorizedAs: 'categorized_as',
    relatedTo: 'related_to',
    associatedWith: 'associated_with',
    derivedFrom: 'derived_from',
  };

  // Return mapped type or convert camelCase to snake_case
  if (reverseMap[frontendType]) {
    return reverseMap[frontendType];
  }

  // Generic camelCase to snake_case conversion
  return frontendType.replace(
    /[A-Z]/g,
    (letter) => `_${letter.toLowerCase()}`
  ) as BackendRelationType;
}

/**
 * Transform backend relation to frontend format
 */
export function transformRelation(
  backendRelation: BackendRelation
): FrontendRelation {
  return {
    id: backendRelation.id,
    fromEntityId: backendRelation.from_entity_id,
    toEntityId: backendRelation.to_entity_id,
    relationType: transformRelationType(backendRelation.relation_type),
    properties: backendRelation.properties,
    strength: backendRelation.strength,
    confidence: backendRelation.confidence,
    source: backendRelation.source,
    sourceMetadata: backendRelation.source_metadata,
    validFrom: backendRelation.valid_from,
    validTo: backendRelation.valid_to,
    isCurrent:
      typeof backendRelation.is_current === 'number'
        ? backendRelation.is_current === 1
        : backendRelation.is_current,
    createdAt: backendRelation.created_at,
    updatedAt: backendRelation.updated_at,
    createdBy: backendRelation.created_by,
  };
}

/**
 * Transform frontend relation back to backend format
 */
export function reverseTransformRelation(
  frontendRelation: FrontendRelation
): BackendRelation {
  return {
    id: frontendRelation.id,
    from_entity_id: frontendRelation.fromEntityId,
    to_entity_id: frontendRelation.toEntityId,
    relation_type: reverseTransformRelationType(frontendRelation.relationType),
    properties: frontendRelation.properties,
    strength: frontendRelation.strength,
    confidence: frontendRelation.confidence,
    source: frontendRelation.source,
    source_metadata: frontendRelation.sourceMetadata,
    valid_from: frontendRelation.validFrom,
    valid_to: frontendRelation.validTo,
    // FIX: Preserve undefined to avoid losing information
    is_current: frontendRelation.isCurrent === true
      ? 1
      : frontendRelation.isCurrent === false
      ? 0
      : undefined,
    created_at: frontendRelation.createdAt,
    updated_at: frontendRelation.updatedAt,
    created_by: frontendRelation.createdBy,
  };
}

/**
 * Transform array of backend relations to frontend format
 */
export function transformRelations(
  backendRelations: BackendRelation[]
): FrontendRelation[] {
  return backendRelations.map(transformRelation);
}

/**
 * Format relation type for display (human-readable labels)
 */
export function formatRelationLabel(relationType: FrontendRelationType): string {
  const labelMap: Record<string, string> = {
    hasEmail: 'Has Email',
    hasPhone: 'Has Phone',
    hasSocialProfile: 'Social Profile',
    worksAt: 'Works at',
    employeeOf: 'Works at', // Alias
    reportsTo: 'Reports to',
    manages: 'Manages',
    subsidiaryOf: 'Subsidiary of',
    partnerWith: 'Partner',
    competitorOf: 'Competitor',
    participatedIn: 'Participated in',
    organized: 'Organized',
    invitedTo: 'Invited to',
    taggedWith: 'Tagged with',
    categorizedAs: 'Categorized as',
    relatedTo: 'Related to',
    associatedWith: 'Associated with',
    derivedFrom: 'Derived from',
  };

  // Return mapped label or convert camelCase to Title Case
  if (labelMap[relationType]) {
    return labelMap[relationType];
  }

  // Generic camelCase to Title Case conversion
  return relationType
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}

/**
 * Get relation type category for grouping/filtering
 */
export function getRelationCategory(
  relationType: FrontendRelationType
): 'contact' | 'company' | 'meeting' | 'tag' | 'generic' {
  if (['hasEmail', 'hasPhone', 'hasSocialProfile', 'worksAt', 'reportsTo', 'manages'].includes(relationType)) {
    return 'contact';
  }
  if (['subsidiaryOf', 'partnerWith', 'competitorOf'].includes(relationType)) {
    return 'company';
  }
  if (['participatedIn', 'organized', 'invitedTo'].includes(relationType)) {
    return 'meeting';
  }
  if (['taggedWith', 'categorizedAs'].includes(relationType)) {
    return 'tag';
  }
  return 'generic';
}

/**
 * Extract employment details from worksAt relationship properties
 */
export interface EmploymentDetails {
  jobTitle?: string;
  department?: string;
  startDate?: Date | string;
  endDate?: Date | string;
  isCurrent: boolean;
  role?: string;
}

export function extractEmploymentDetails(
  relation: FrontendRelation
): EmploymentDetails | null {
  if (relation.relationType !== 'worksAt') {
    return null;
  }

  // NULL SAFETY FIX: Use nullish coalescing to handle null properties
  const props = relation.properties ?? {};

  return {
    jobTitle: props.job_title ?? props.jobTitle ?? props.title,
    department: props.department,
    startDate: props.start_date ?? props.startDate,
    endDate: props.end_date ?? props.endDate,
    isCurrent: relation.isCurrent !== false,
    role: props.role ?? props.job_title ?? props.jobTitle,
  };
}

/**
 * Extract tag metadata from taggedWith relationship properties
 */
export interface TagDetails {
  tagName?: string;
  category?: string;
  addedAt?: Date | string;
  addedBy?: string;
}

export function extractTagDetails(
  relation: FrontendRelation
): TagDetails | null {
  if (relation.relationType !== 'taggedWith') {
    return null;
  }

  // NULL SAFETY FIX: Use nullish coalescing to handle null properties
  const props = relation.properties ?? {};

  return {
    tagName: props.tag_name ?? props.tagName,
    category: props.category,
    addedAt: relation.createdAt,
    addedBy: relation.createdBy,
  };
}
