// SPDX-License-Identifier: EUPL-1.2
/**
 * Architecture gate — vec_entities write discipline (contract §B3b)
 *
 * Asserts: no file in src/ outside the canonical write path
 * (EntityEmbeddingRepository.ts) contains a direct SQL mutation
 * targeting vec_entities (INSERT, UPDATE, DELETE).
 *
 * Traces to: contract-sketch.md §B3b
 * Gherkin:   (architecture invariant — no Gherkin scenario needed)
 */

import { describe, it, expect, vi } from 'vitest';

vi.unmock('fs');

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// ── Helpers ──────────────────────────────────────────────────────────────────

function findTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      if (entry === 'node_modules' || entry === '.git') continue;
      results.push(...findTsFiles(fullPath));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.d.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

/** Return lines containing a vec_entities write SQL statement. */
function findVecWriteViolations(
  filePath: string
): Array<{ line: number; text: string }> {
  const content = readFileSync(filePath, 'utf-8');
  const violations: Array<{ line: number; text: string }> = [];
  content.split('\n').forEach((text, idx) => {
    // Case-insensitive match on DML targeting vec_entities
    if (/\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+vec_entities\b/i.test(text)) {
      violations.push({ line: idx + 1, text: text.trim() });
    }
  });
  return violations;
}

// ── Constants ────────────────────────────────────────────────────────────────

const SRC_DIR = join(__dirname, '../../../src');

/**
 * The one file allowed to write to vec_entities directly.
 * §B2 decision: Option A — writes land in EntityEmbeddingRepository.
 */
const CANONICAL_WRITE_PATH = join(
  SRC_DIR,
  'repositories/entity/EntityEmbeddingRepository.ts'
);

// ── Tests ────────────────────────────────────────────────────────────────────

describe('vec_entities write discipline (§B3b)', () => {
  const tsFiles = findTsFiles(SRC_DIR).filter(
    (f) => f !== CANONICAL_WRITE_PATH
  );

  it('no src/ file outside EntityEmbeddingRepository.ts mutates vec_entities directly', () => {
    const violations: string[] = [];

    for (const filePath of tsFiles) {
      const hits = findVecWriteViolations(filePath);
      if (hits.length > 0) {
        const rel = relative(SRC_DIR, filePath);
        for (const hit of hits) {
          violations.push(`  ${rel}:${hit.line}  ${hit.text}`);
        }
      }
    }

    if (violations.length > 0) {
      throw new Error(
        `Direct vec_entities mutations found outside EntityEmbeddingRepository.ts (§B3b):\n` +
          violations.join('\n') +
          `\n\nAll writes to vec_entities must go through EntityEmbeddingRepository.`
      );
    }

    expect(violations).toHaveLength(0);
  });

  it('EntityEmbeddingRepository.ts is in src/ (canonical write path exists)', () => {
    // Guard: if the file is renamed the discipline test becomes vacuous
    let exists = false;
    try {
      statSync(CANONICAL_WRITE_PATH);
      exists = true;
    } catch {
      // file not found
    }
    expect(exists).toBe(true);
  });
});
