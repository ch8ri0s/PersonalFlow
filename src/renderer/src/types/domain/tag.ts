// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag Domain Types
 *
 * Canonical type definitions for Tag entities.
 * All frontend types use camelCase naming convention.
 */

import type { BaseEntity, EntityId } from './base';

// =============================================================================
// Tag Entity Types
// =============================================================================

/**
 * Tag entity type (camelCase frontend format)
 */
export interface Tag extends BaseEntity {
  name: string;
  color?: string;
  description?: string;
  entityCount?: number;
}

/**
 * Minimal tag type for simple displays
 */
export interface TagSummary {
  id: EntityId;
  name: string;
  color?: string;
}

// =============================================================================
// Tag Input Types
// =============================================================================

// =============================================================================
// Tag Response Types
// =============================================================================

/**
 * Response type for tag operations
 */
export interface TagResponse {
  success: boolean;
  data?: Tag;
  error?: string;
}
