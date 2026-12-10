// SPDX-License-Identifier: EUPL-1.2
import { bulkImportClient } from '../../../ipc/clients';

/**
 * Ask main to save the validation error report. No output path is sent:
 * main opens a save dialog (a renderer-built relative path always failed
 * validation). Resolves 'saved' or 'cancelled'; throws on failure.
 */
export async function requestErrorReport(
  validationResult: unknown
): Promise<'saved' | 'cancelled'> {
  const result = await bulkImportClient['generate-error-report']({
    validationResult,
  });
  if (result.success) return 'saved';
  if (result.code === 'CANCELLED') return 'cancelled';
  throw new Error(result.error || 'Failed to generate error report');
}
