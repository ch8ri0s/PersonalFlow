// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleScript Execution Helper
 * Secure AppleScript execution using temporary files
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { logger } from '../../../utils/logger';

const execFileAsync = promisify(execFile);

/**
 * Execute AppleScript securely using temporary file
 * Prevents command injection by avoiding shell interpolation
 */
export async function executeAppleScript(
  script: string,
  options?: { timeout?: number; maxBuffer?: number }
): Promise<{ stdout: string; stderr: string }> {
  const tmpFile = join(
    tmpdir(),
    `personalflow-${Date.now()}-${Math.random().toString(36).substring(2, 9)}.scpt`
  );

  try {
    // Write script to temporary file
    await writeFile(tmpFile, script, 'utf-8');

    // Execute using execFile (no shell interpolation - secure)
    const { stdout, stderr } = await execFileAsync('osascript', [tmpFile], {
      timeout: options?.timeout || 30000, // 30 second default timeout
      maxBuffer: options?.maxBuffer || 10 * 1024 * 1024, // 10MB default
    });

    return { stdout, stderr };
  } finally {
    // Always cleanup temp file
    try {
      await unlink(tmpFile);
    } catch (err) {
      logger.debug('Failed to cleanup temp AppleScript file:', {
        tmpFile,
        error: err,
      });
    }
  }
}

/**
 * Escape strings for safe use in AppleScript
 * Prevents script injection by escaping quotes and backslashes
 */
export function escapeAppleScriptString(str: string): string {
  if (!str) return '';
  return str
    .replace(/\\/g, '\\\\') // Escape backslashes first
    .replace(/"/g, '\\"') // Escape double quotes
    .replace(/\n/g, '\\n') // Escape newlines
    .replace(/\r/g, '\\r'); // Escape carriage returns
}
