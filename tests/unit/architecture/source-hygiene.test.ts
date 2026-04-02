// SPDX-License-Identifier: EUPL-1.2
/**
 * Source Tree Hygiene Gate
 *
 * Story A5.1 — CI gate that prevents backup files, example scaffolding,
 * and legacy stubs from creeping back into src/.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs — the global setup mocks it, but this test reads real source files
vi.unmock('fs');

import { readdirSync, statSync } from 'fs';
import { join } from 'path';

/** Recursively find all files in a directory. */
function findAllFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      // Skip node_modules and .git
      if (entry === 'node_modules' || entry === '.git') continue;
      results.push(...findAllFiles(fullPath));
    } else {
      results.push(fullPath);
    }
  }
  return results;
}

const SRC_DIR = join(__dirname, '../../../src');
const allFiles = findAllFiles(SRC_DIR);

describe('Source Tree Hygiene', () => {
  it('no .bak files in src/', () => {
    const bakFiles = allFiles.filter((f) => f.endsWith('.bak'));
    expect(bakFiles).toEqual([]);
  });

  it('no .backup files in src/', () => {
    const backupFiles = allFiles.filter((f) => f.endsWith('.backup'));
    expect(backupFiles).toEqual([]);
  });

  it('no .old files in src/', () => {
    const oldFiles = allFiles.filter((f) => f.endsWith('.old'));
    expect(oldFiles).toEqual([]);
  });

  it('no .example.ts files in src/', () => {
    const exampleFiles = allFiles.filter((f) => f.endsWith('.example.ts'));
    expect(exampleFiles).toEqual([]);
  });

  it('no .sample.ts files in src/', () => {
    const sampleFiles = allFiles.filter((f) => f.endsWith('.sample.ts'));
    expect(sampleFiles).toEqual([]);
  });
});
