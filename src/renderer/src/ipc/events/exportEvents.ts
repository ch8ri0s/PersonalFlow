// SPDX-License-Identifier: EUPL-1.2

/**
 * Export event payloads.
 * Channel prefix: 'export' → 'export:progress'
 */
export interface ExportEvents {
  progress: {
    current: number;
    total: number;
    percentage: number;
    phase: 'fetching' | 'processing' | 'writing';
  };
}
