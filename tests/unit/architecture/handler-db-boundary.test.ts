// SPDX-License-Identifier: EUPL-1.2
/**
 * Handler DB Boundary Gate
 *
 * Epic A4.1 — Ensures IPC handlers never bypass the repository layer
 * with raw database access. All SQL must live in repositories.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs — the global setup mocks it, but this test reads real source files
vi.unmock('fs');

import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

const HANDLER_DIR = join(__dirname, '../../../src/electron/handlers');

function findTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...findTsFiles(fullPath));
    } else if (
      entry.endsWith('.ts') &&
      !entry.endsWith('.test.ts') &&
      !entry.endsWith('.d.ts')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

// Patterns that indicate raw DB access in handlers
const RAW_DB_PATTERNS = [
  /services\.db\.db\.prepare\(/,
  /services\.db\.db\.exec\(/,
  /services\.db\.db\.run\(/,
  /services\.db\.db\.get\(/,
  /services\.db\.db\.all\(/,
];

// Files that are ALLOWED to access DB directly (infrastructure, not business logic)
const EXEMPT_FILES = [
  'ipcHandlerFactory.ts', // Factory infrastructure
  'securityConfig.ts', // Security infrastructure
  'channelRegistry.ts', // Channel registry
];

describe('Handler DB Boundary', () => {
  const handlerFiles = findTsFiles(HANDLER_DIR);

  it('finds handler files to scan', () => {
    expect(handlerFiles.length).toBeGreaterThan(30);
  });

  it('no handler files contain raw DB access', () => {
    const violations: Array<{ file: string; line: number; match: string }> = [];

    for (const file of handlerFiles) {
      const filename = file.split('/').pop() || '';
      if (EXEMPT_FILES.includes(filename)) continue;

      const content = readFileSync(file, 'utf-8');
      const lines = content.split('\n');

      for (let i = 0; i < lines.length; i++) {
        for (const pattern of RAW_DB_PATTERNS) {
          if (pattern.test(lines[i])) {
            violations.push({
              file: relative(join(__dirname, '../../..'), file),
              line: i + 1,
              match: lines[i].trim(),
            });
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
