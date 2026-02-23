// SPDX-License-Identifier: EUPL-1.2
/**
 * SavedPath Shared Domain Types
 *
 * Types for bookmarked relationship paths (Story 3-9)
 * Shared between backend services and frontend renderer.
 *
 * Backend convention: snake_case (SavedPathProperties)
 * Frontend convention: camelCase (SavedPath, SavedPathSummary)
 */

/**
 * Endpoint entity summary for display
 */
export interface PathEndpoint {
  /** Entity ID */
  id: string;
  /** Entity type (Contact, Company, etc.) */
  type: string;
  /** Entity display name */
  name: string;
}

/**
 * Frontend SavedPath entity (camelCase)
 */
export interface SavedPath {
  id: string;
  createdAt: string;
  updatedAt: string;
  source?: string;
  tags?: string[];
  /** User-provided name for the path (optional) */
  name?: string;
  /** Array of entity IDs in traversal order */
  path: string[];
  /** Number of hops in the path */
  pathLength: number;
  /** Starting entity */
  startEntity: PathEndpoint;
  /** Ending entity */
  endEntity: PathEndpoint;
  /** When the path was saved */
  savedAt: string;
  /** Optional notes about this path */
  notes?: string;
  /** Whether all entities in path still exist */
  isValid: boolean;
  /** IDs of entities that no longer exist (for broken paths) */
  brokenEntityIds?: string[];
}

/**
 * Backend SavedPath properties (snake_case, stored in entity.properties)
 */
export interface SavedPathProperties {
  /** User-provided name for the path */
  name?: string;
  /** JSON-serialized array of entity IDs */
  path_json: string;
  /** Starting entity ID */
  start_entity_id: string;
  /** Ending entity ID */
  end_entity_id: string;
  /** ISO timestamp when saved */
  saved_at: string;
  /** Optional notes */
  notes?: string;
  /** Validation status */
  is_valid: boolean;
  /** JSON-serialized array of broken entity IDs */
  broken_entity_ids_json?: string;
}

/**
 * Summary for list display
 */
export interface SavedPathSummary {
  id: string;
  name?: string;
  pathLength: number;
  startEntityName: string;
  startEntityType: string;
  endEntityName: string;
  endEntityType: string;
  savedAt: string;
  isValid: boolean;
}

/**
 * Result of path validation
 */
export interface PathValidationResult {
  /** Whether the path is still valid */
  isValid: boolean;
  /** IDs of entities that no longer exist */
  brokenEntityIds: string[];
  /** Total entities in path */
  totalEntities: number;
  /** Entities that still exist */
  validEntities: number;
}
