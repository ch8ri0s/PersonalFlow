// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import result and progress types.
 *
 * Extracted from BulkImportService during the god-file split so the
 * orchestration engine and CSV helper can share them without depending
 * on the public service module. BulkImportService re-exports these so
 * existing importers (and `helpers/BulkImportCSV`) keep working
 * unchanged.
 */

import type { Entity } from '../../EntityService.types';
import type { BulkImportItem } from '../helpers/types';

export interface BulkImportResult {
  total_processed: number;
  created: Entity[];
  updated: Entity[];
  merged: Entity[];
  /**
   * Existing contacts left untouched by `duplicate_handling: 'skip'`
   * (Story 90.1: the vCard report counts them).
   */
  skipped: Entity[];
  errors: Array<{ index: number; item: BulkImportItem; error: string }>;
  warnings: string[];
  processing_time_ms: number;
}

export interface BulkImportProgress {
  total: number;
  processed: number;
  created: number;
  updated: number;
  errors: number;
  current_batch: number;
  total_batches: number;
}
