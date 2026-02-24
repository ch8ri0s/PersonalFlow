// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared types for BulkImport helpers
 * Extracted to avoid circular dependencies
 */

import type { EntityType } from '../../EntityService.types';

export interface BulkImportItem {
  entity_type: EntityType;
  data: Record<string, any>;
  external_id?: string;
  source?: string;
}

export interface BulkImportOptions {
  data?: BulkImportItem[]; // Legacy parameter name
  items?: BulkImportItem[]; // Preferred parameter name
  batch_size?: number;
  auto_deduplicate?: boolean;
  create_relations?: boolean;
  fail_on_error?: boolean;
  user_id?: string;
  source?: string;
}
