/**
 * Duplicate Detection Factory - Test data for useDuplicateDetection hook
 *
 * Provides factories for creating mock API responses that match the
 * window.kg.duplicate.findAll() response format.
 *
 * @example
 * import { createDuplicateApiResponse, createDuplicateMember } from './duplicateDetection';
 *
 * // Simple: Create response with 1 duplicate group
 * const response = createDuplicateApiResponse();
 *
 * // Custom: Create response with specific confidence
 * const response = createDuplicateApiResponse({
 *   groups: [createDuplicateGroup({ confidence_score: 0.9 })]
 * });
 */

import { v4 as uuidv4 } from 'uuid';

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

export interface DuplicateMember {
  entity_id: string;
  is_representative: boolean;
  field_scores: Record<string, number>;
  entity: {
    id: string;
    entity_type: string;
    properties: {
      first_name?: string;
      last_name?: string;
      name?: string;
      email?: string;
      company?: string;
    };
  };
}

export interface DuplicateGroup {
  id: string;
  confidence_score: number;
  members: DuplicateMember[];
}

export interface DuplicateApiResponse {
  success: boolean;
  data?: {
    duplicate_groups: DuplicateGroup[];
    total_groups?: number;
    total_entities_affected?: number;
    detection_time_ms?: number;
  };
  error?: string;
}

// ============================================================================
// MEMBER FACTORIES
// ============================================================================

/**
 * Create a duplicate member (contact entity in a duplicate group)
 */
export const createDuplicateMember = (
  overrides: Partial<DuplicateMember> & {
    firstName?: string;
    lastName?: string;
    email?: string;
    company?: string;
  } = {}
): DuplicateMember => {
  const {
    firstName = 'John',
    lastName = 'Doe',
    email = 'john@example.com',
    company = 'ACME Corp',
    ...rest
  } = overrides;

  const entityId = rest.entity_id || uuidv4();

  return {
    entity_id: entityId,
    is_representative: false,
    field_scores: {},
    entity: {
      id: entityId,
      entity_type: 'Contact',
      properties: {
        first_name: firstName,
        last_name: lastName,
        email,
        company,
      },
    },
    ...rest,
  };
};

/**
 * Create a representative member (the primary contact in a group)
 */
export const createRepresentativeMember = (
  overrides: Partial<DuplicateMember> & {
    firstName?: string;
    lastName?: string;
    email?: string;
    company?: string;
  } = {}
): DuplicateMember => {
  return createDuplicateMember({
    is_representative: true,
    ...overrides,
  });
};

// ============================================================================
// GROUP FACTORIES
// ============================================================================

/**
 * Create a duplicate group with a representative and duplicate member
 */
export const createDuplicateGroup = (
  overrides: Partial<DuplicateGroup> & {
    representativeOverrides?: Parameters<typeof createRepresentativeMember>[0];
    duplicateOverrides?: Parameters<typeof createDuplicateMember>[0];
  } = {}
): DuplicateGroup => {
  const {
    representativeOverrides = {},
    duplicateOverrides = {},
    ...rest
  } = overrides;

  const representative = createRepresentativeMember({
    entity_id: '1',
    firstName: 'John',
    lastName: 'Doe',
    email: 'john@example.com',
    company: 'ACME Corp',
    ...representativeOverrides,
  });

  const duplicate = createDuplicateMember({
    entity_id: 'dup-1',
    firstName: 'Jon',
    lastName: 'Doe',
    email: 'john@example.com',
    company: 'ACME Corp',
    field_scores: { email: 1.0 },
    ...duplicateOverrides,
  });

  return {
    id: 'group-1',
    confidence_score: 0.95,
    members: [representative, duplicate],
    ...rest,
  };
};

/**
 * Create multiple duplicate groups with different confidence levels
 */
export const createMultipleDuplicateGroups = (
  confidenceScores: number[] = [0.9, 0.7, 0.5]
): DuplicateGroup[] => {
  return confidenceScores.map((confidence, index) =>
    createDuplicateGroup({
      id: `group-${index + 1}`,
      confidence_score: confidence,
      representativeOverrides: {
        entity_id: `${index + 1}`,
        firstName: `User${index + 1}`,
        lastName: 'Test',
      },
      duplicateOverrides: {
        entity_id: `dup-${index + 1}`,
        firstName: `User${index + 1}`,
        lastName: 'Test',
      },
    })
  );
};

// ============================================================================
// API RESPONSE FACTORIES
// ============================================================================

/**
 * Create a successful duplicate API response
 */
export const createDuplicateApiResponse = (
  overrides: {
    groups?: DuplicateGroup[];
    total_groups?: number;
    total_entities_affected?: number;
    detection_time_ms?: number;
  } = {}
): DuplicateApiResponse => {
  const groups = overrides.groups || [createDuplicateGroup()];

  return {
    success: true,
    data: {
      duplicate_groups: groups,
      total_groups: overrides.total_groups ?? groups.length,
      total_entities_affected:
        overrides.total_entities_affected ??
        groups.reduce((sum, g) => sum + g.members.length, 0),
      detection_time_ms: overrides.detection_time_ms ?? 100,
    },
  };
};

/**
 * Create a failed duplicate API response
 */
export const createFailedDuplicateResponse = (
  error: string = 'Failed to scan for duplicates'
): DuplicateApiResponse => ({
  success: false,
  error,
});

/**
 * Create an empty duplicate API response (no duplicates found)
 */
export const createEmptyDuplicateResponse = (): DuplicateApiResponse => ({
  success: true,
  data: {
    duplicate_groups: [],
    total_groups: 0,
    total_entities_affected: 0,
    detection_time_ms: 50,
  },
});

// ============================================================================
// MERGE RESPONSE FACTORIES
// ============================================================================

/**
 * Create a successful merge response
 */
export const createMergeResponse = (
  mergedContactId: string = 'contact-1'
): { success: boolean; data: { mergedContactId: string } } => ({
  success: true,
  data: { mergedContactId },
});

/**
 * Create a failed merge response
 */
export const createFailedMergeResponse = (
  error: string = 'Merge failed'
): { success: boolean; error: string } => ({
  success: false,
  error,
});

// ============================================================================
// PRESET SCENARIOS
// ============================================================================

/**
 * Preset scenarios for common test cases
 */
export const DuplicateScenarios = {
  /** Single duplicate with high confidence */
  singleHighConfidence: () =>
    createDuplicateApiResponse({
      groups: [createDuplicateGroup({ confidence_score: 0.95 })],
    }),

  /** Single duplicate with medium confidence */
  singleMediumConfidence: () =>
    createDuplicateApiResponse({
      groups: [createDuplicateGroup({ confidence_score: 0.7 })],
    }),

  /** Multiple duplicates with varying confidence */
  multipleVaryingConfidence: () =>
    createDuplicateApiResponse({
      groups: createMultipleDuplicateGroups([0.9, 0.7, 0.5]),
    }),

  /** No duplicates found */
  noDuplicates: () => createEmptyDuplicateResponse(),

  /** Service error */
  serviceError: () => createFailedDuplicateResponse('Service unavailable'),

  /** Response format error */
  invalidResponse: () =>
    createFailedDuplicateResponse('Failed to scan for duplicates'),
};
