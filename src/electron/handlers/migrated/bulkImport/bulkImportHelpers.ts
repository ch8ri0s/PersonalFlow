// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared helpers for the bulk-import handler subtree.
 *
 * Phase 2.10 split — extracted from `bulkImportHandlers.ts`.
 * `assertPathWithinHome` is used by both `uploadHandlers`
 * (`bulk-import:upload-csv`, `bulk-import:get-preview`) and
 * `validationHandlers` (`bulk-import:generate-error-report` for
 * `output_path`). Pulling it here removes the duplication and gives
 * the path-safety check a single source of truth.
 */

import * as fsSync from 'node:fs';
import * as path from 'node:path';
import { app } from 'electron';

/**
 * Validates that a file path is within the user's home directory.
 * Uses realpathSync to resolve symlinks before checking (prevents symlink attacks).
 * Defence-in-depth: complements the Zod schema refine in schemas.ts.
 * Note: realpathSync throws if the file does not exist, which is a desirable fail-safe.
 */
export function assertPathWithinHome(file_path: string): string {
  const resolved = fsSync.realpathSync(file_path);
  const home_path = app.getPath('home');
  if (!resolved.startsWith(home_path + path.sep) && resolved !== home_path) {
    throw new Error('File path must be within user home directory');
  }
  return resolved;
}
