// SPDX-License-Identifier: EUPL-1.2
/**
 * Relationship Data Transformers
 *
 * Transforms relationship data between backend (snake_case) and frontend (camelCase)
 * following PersonalFlow's architectural naming convention separation.
 *
 * CRITICAL: Backend uses snake_case, Frontend uses camelCase
 * This file is the transformation boundary between the two layers.
 */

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
  /**
   * @deprecated Backing column dropped by migration 20260712000000 (Story
   * 56.1) — always `undefined`. Employment start lives in
   * `properties.start_date`. Do not read.
   */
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
  /**
   * @deprecated Column dropped by migration 20260712000000 (Story 56.1) —
   * always `undefined`. Employment start lives in `properties.start_date`.
   */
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
  return backendType.replaceAll(/_([a-z])/g, (_, letter) =>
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
  return frontendType.replaceAll(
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
    valid_from: frontendRelation.validFrom,
    valid_to: frontendRelation.validTo,
    // FIX: Preserve undefined to avoid losing information
    is_current:
      frontendRelation.isCurrent === true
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
 * Format employment relation label with job title if available
 */
function formatEmploymentLabel(employmentDetails: EmploymentDetails): string {
  const { jobTitle, isCurrent } = employmentDetails;
  const verb = isCurrent ? 'Works at' : 'Worked at';
  return jobTitle ? `${verb} (${jobTitle})` : verb;
}

/**
 * Format tag relation label with tag name if available
 */
function formatTagLabel(tagDetails?: TagDetails): string {
  const tagName = tagDetails?.tagName;
  return tagName ? `Tagged: ${tagName}` : 'Tagged';
}

/**
 * Get default label map for relation types
 */
function getRelationLabelMap(): Record<string, string> {
  return {
    hasEmail: 'Has Email',
    hasPhone: 'Has Phone',
    hasSocialProfile: 'Has Social Profile',
    worksAt: 'Works at',
    employeeOf: 'Works at',
    reportsTo: 'Reports to',
    manages: 'Manages',
    subsidiaryOf: 'Subsidiary of',
    partnerWith: 'Partner',
    competitorOf: 'Competitor',
    participatedIn: 'Participated In',
    organized: 'Organized',
    invitedTo: 'Invited to',
    taggedWith: 'Tagged with',
    categorizedAs: 'Categorized as',
    relatedTo: 'Related to',
    associatedWith: 'Associated with',
    derivedFrom: 'Derived from',
  };
}

/**
 * Format relation type for display (human-readable labels)
 */
export function formatRelationLabel(
  relationType: FrontendRelationType,
  metadata?: {
    employmentDetails?: EmploymentDetails;
    tagDetails?: TagDetails;
  } | null
): string {
  // Handle special cases with metadata
  if (relationType === 'worksAt' && metadata?.employmentDetails) {
    return formatEmploymentLabel(metadata.employmentDetails);
  }

  if (relationType === 'taggedWith') {
    return formatTagLabel(metadata?.tagDetails);
  }

  // Check standard label map
  const labelMap = getRelationLabelMap();
  if (labelMap[relationType]) {
    return labelMap[relationType];
  }

  // Fallback: convert camelCase to Title Case
  return relationType
    .replaceAll(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}

/**
 * Get relation type category for grouping/filtering
 */
export function getRelationCategory(
  relationType: FrontendRelationType
): 'contact' | 'company' | 'meeting' | 'tag' | 'generic' {
  if (
    [
      'hasEmail',
      'hasPhone',
      'hasSocialProfile',
      'worksAt',
      'reportsTo',
      'manages',
    ].includes(relationType)
  ) {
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
  startDate?: Date | string;
  endDate?: Date | string;
  isCurrent: boolean;
  role?: string;
}

export function extractEmploymentDetails(
  properties?: Record<string, any> | null
): EmploymentDetails {
  const props = properties ?? {};

  const isCurrent =
    props.is_current !== undefined
      ? typeof props.is_current === 'number'
        ? props.is_current === 1
        : Boolean(props.is_current)
      : true;

  return {
    jobTitle: props.job_title,
    startDate: props.start_date,
    endDate: props.end_date,
    isCurrent,
    role: props.role,
  };
}

/**
 * Extract tag metadata from taggedWith relationship properties
 */
export interface TagDetails {
  tagName?: string;
  category?: string;
  color?: string;
}

export function extractTagDetails(
  properties?: Record<string, any> | null
): TagDetails {
  const props = properties ?? {};

  return {
    tagName: props.tag_name,
    category: props.category,
    color: props.color,
  };
}
