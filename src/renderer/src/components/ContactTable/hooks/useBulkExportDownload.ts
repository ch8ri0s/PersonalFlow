// SPDX-License-Identifier: EUPL-1.2
/**
 * useBulkExportDownload Hook
 * Story 1.13: Bulk Operations on Contacts
 *
 * Handles file download logic for bulk export operations.
 */

import type { ExportFormat } from '../BulkExportDialog';

export interface BulkExportResult {
  exportedCount: number;
  requestedCount: number;
  format: 'csv' | 'json' | 'vcard';
  headers?: string[];
  rows?: string[][];
  content?: string;
  contacts?: unknown[];
}

/**
 * Creates a downloadable file from export result
 */
export function downloadExportFile(
  result: BulkExportResult,
  format: ExportFormat
): boolean {
  let blob: Blob;
  let filename: string;

  if (format === 'csv' && result.headers && result.rows) {
    const csvContent = [
      result.headers.join(','),
      ...result.rows.map((row: string[]) =>
        row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')
      ),
    ].join('\n');
    blob = new Blob([csvContent], { type: 'text/csv' });
    filename = `contacts-export-${Date.now()}.csv`;
  } else if (format === 'vcard' && result.content) {
    blob = new Blob([result.content], { type: 'text/vcard' });
    filename = `contacts-export-${Date.now()}.vcf`;
  } else if (format === 'json') {
    blob = new Blob([JSON.stringify(result.contacts || result, null, 2)], {
      type: 'application/json',
    });
    filename = `contacts-export-${Date.now()}.json`;
  } else {
    return false;
  }

  // Download the file
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return true;
}
