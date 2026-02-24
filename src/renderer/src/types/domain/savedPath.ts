// SPDX-License-Identifier: EUPL-1.2
/**
 * SavedPath Domain Types
 *
 * Types for bookmarked relationship paths (Story 3-9)
 * Re-exports shared types from src/types/domain/savedPath.ts
 * and adds frontend-only types.
 */

import type { EntityId } from './base';

// Re-export shared types used by both backend and frontend
export type {
  PathEndpoint,
  SavedPath,
  SavedPathProperties,
  SavedPathSummary,
  PathValidationResult,
} from '../../../../types/domain/savedPath';

/**
 * Input for creating a saved path
 */
export interface CreateSavedPathInput {
  /** Array of entity IDs in order */
  path: EntityId[];
  /** Optional user-provided name */
  name?: string;
  /** Optional notes */
  notes?: string;
}

/**
 * Input for updating a saved path (name/notes only)
 */
export interface UpdateSavedPathInput {
  id: EntityId;
  name?: string;
  notes?: string;
}

/**
 * Response from save path operation
 */
export interface SavedPathResponse {
  success: boolean;
  data?: import('../../../../types/domain/savedPath').SavedPath;
  error?: string;
}

/**
 * Response from list saved paths operation
 */
export interface SavedPathListResponse {
  success: boolean;
  data?: import('../../../../types/domain/savedPath').SavedPathSummary[];
  error?: string;
}
