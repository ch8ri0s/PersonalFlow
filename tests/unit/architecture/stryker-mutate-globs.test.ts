// SPDX-License-Identifier: EUPL-1.2
/**
 * Mutation-allowlist rot guard (issue #590).
 *
 * PR #577's dead-code sweep (b6c5836) deleted the deduplication
 * `similarity/`, `scoring/` and `clustering/` modules, but the Stryker
 * `mutate` allowlist kept referencing them. Globs that match nothing are
 * silently ignored by Stryker AND by scripts/mutation-diff.cjs, so the
 * nightly mutation baseline quietly stopped measuring the dedup domain.
 *
 * This test reads stryker.config.json and asserts every non-negated
 * `mutate` glob matches at least one file on disk, so allowlist rot fails
 * loudly at PR time instead of rotting for weeks.
 *
 * Glob semantics deliberately mirror `globToRegExp` in
 * scripts/mutation-diff.cjs ('**', '*' and literals) — the only syntax the
 * allowlist uses, and the semantics its consumers apply.
 */

import { describe, it, expect } from 'vitest';
import { join, relative, sep } from 'path';
import { walkFiles, readFileUtf8, fileExists } from './_helpers/walkFiles';

const REPO_ROOT = process.cwd();

/**
 * Convert a Stryker mutate glob to a RegExp. Supports '**', '*' and
 * literals — kept in sync with scripts/mutation-diff.cjs.
 */
function globToRegExp(glob: string): RegExp {
  const GLOBSTAR_TOKEN = '__GLOBSTAR__';
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, GLOBSTAR_TOKEN)
    .replace(/\*/g, '[^/]*')
    .split(GLOBSTAR_TOKEN)
    .join('.*');
  return new RegExp(`^${escaped}$`);
}

/** True when the glob matches at least one file that exists on disk. */
function matchesAtLeastOneFile(pattern: string): boolean {
  const wildcardIndex = pattern.indexOf('*');
  if (wildcardIndex === -1) {
    // Literal path — the common case in this allowlist.
    return fileExists(join(REPO_ROOT, pattern));
  }

  // Walk the static directory prefix and regex-match repo-relative paths.
  const dirEnd = pattern.lastIndexOf('/', wildcardIndex);
  const baseDir = dirEnd === -1 ? '.' : pattern.slice(0, dirEnd);
  if (!fileExists(join(REPO_ROOT, baseDir))) {
    return false; // the glob's base directory itself was deleted
  }
  const regex = globToRegExp(pattern);
  return walkFiles(join(REPO_ROOT, baseDir), () => true)
    .map((abs) => relative(REPO_ROOT, abs).split(sep).join('/'))
    .some((rel) => regex.test(rel));
}

function loadMutatePatterns(): string[] {
  const raw = readFileUtf8(join(REPO_ROOT, 'stryker.config.json'));
  const config = JSON.parse(raw) as { mutate?: unknown };
  expect(Array.isArray(config.mutate)).toBe(true);
  const mutate = config.mutate as unknown[];
  for (const entry of mutate) {
    expect(typeof entry).toBe('string');
  }
  return mutate as string[];
}

describe('Architecture: stryker mutate allowlist rot guard (#590)', () => {
  it('declares a non-empty allowlist with at least one non-negated glob', () => {
    const patterns = loadMutatePatterns();
    const nonNegated = patterns.filter((p) => !p.startsWith('!'));
    expect(nonNegated.length).toBeGreaterThan(0);
  });

  it('every non-negated mutate glob matches at least one existing file', () => {
    const nonNegated = loadMutatePatterns().filter((p) => !p.startsWith('!'));
    const deadPatterns = nonNegated.filter((p) => !matchesAtLeastOneFile(p));
    // A non-empty list means the named globs resolve to zero files: the
    // referenced code was deleted or moved. Point the entry at its live
    // equivalent (or remove it deliberately) — do not ignore this failure,
    // it means the nightly mutation baseline is no longer measuring that
    // domain.
    expect(deadPatterns).toEqual([]);
  });
});
