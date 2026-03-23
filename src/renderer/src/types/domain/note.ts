// SPDX-License-Identifier: EUPL-1.2
/**
 * Note Domain Types
 *
 * Canonical type definitions for Note entities.
 * All frontend types use camelCase naming convention.
 */

import type { BaseEntity, EntityId } from './base';

// =============================================================================
// Note Entity Types
// =============================================================================

/**
 * Note entity type (camelCase frontend format)
 * Generic note that can be attached to any entity
 */
export interface Note extends BaseEntity {
  content: string;
  entityId: EntityId;
  entityType: string;
  title?: string;
  source?: string;
}

/**
 * Note summary for lists
 */
export interface NoteSummary {
  id: EntityId;
  title?: string;
  content: string;
  createdAt: string;
}

// =============================================================================
// Note Input Types
// =============================================================================

/**
 * Input data for creating a note
 */
export interface CreateNoteInput {
  content: string;
  entityId: EntityId;
  entityType: string;
  title?: string;
}

/**
 * Input data for updating a note
 */
export interface UpdateNoteInput {
  content?: string;
  title?: string;
}

// =============================================================================
// Note Response Types
// =============================================================================

/**
 * Response type for note operations
 */
export interface NoteResponse {
  success: boolean;
  data?: Note;
  error?: string;
}
