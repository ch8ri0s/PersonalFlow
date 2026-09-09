// SPDX-License-Identifier: EUPL-1.2
/**
 * NFR4 — one renderer writer of `granted: true` (Story 62.2 AC14, Task 6.6).
 *
 * Epic 62 turns "the user clicked Allow" into an auditable claim, which only
 * holds if exactly one code path can make it. Before this story the tree had
 * two: `useConsent().grantConsent` behind the disclosure gate, and
 * `consentGate.ts`'s `enableConsentFromContext` — dead, unimported, and with
 * hardcoded English labels. This is a static sweep, not a behavioural test:
 * it fails the moment a second writer appears, including a revived helper.
 */
import { describe, it, expect } from 'vitest';
import { join, relative } from 'path';
import { walkFiles, readFileUtf8, fileExists } from './_helpers/walkFiles';

const REPO_ROOT = join(__dirname, '../../..');
const RENDERER_ROOT = join(REPO_ROOT, 'src/renderer');

/** Repo-relative, POSIX separators, so a failure names the offending file. */
function relPath(file: string): string {
  return relative(REPO_ROOT, file).split('\\').join('/');
}

describe('consent grant single-writer property (NFR4)', () => {
  const files = walkFiles(RENDERER_ROOT, (name) => /\.tsx?$/.test(name));

  it('finds renderer sources to sweep', () => {
    // Guards against a silently empty scan passing the sweeps below.
    expect(files.length).toBeGreaterThan(100);
  });

  it('only useConsent reaches privacyClient.grantConsent', () => {
    const callers = files
      .filter((file) =>
        /privacyClient\s*\.\s*grantConsent/.test(readFileUtf8(file))
      )
      .map(relPath)
      .sort();

    expect(callers).toEqual(['src/renderer/src/hooks/useConsent.ts']);
  });

  it('only the consent gate calls useConsent().grantConsent', () => {
    const callers = files
      .filter((file) => {
        // useConsent.ts declares the function; it is not a second call site.
        if (file.endsWith(join('src/renderer/src/hooks/useConsent.ts'))) {
          return false;
        }
        return /\bgrantConsent\s*\(/.test(readFileUtf8(file));
      })
      .map(relPath)
      .sort();

    expect(callers).toEqual([
      'src/renderer/src/hooks/privacy/useConsentGatedConnect.ts',
    ]);
  });

  it('the dead parallel writer consentGate.ts stays deleted (AC14)', () => {
    expect(fileExists(join(RENDERER_ROOT, 'src/utils/consentGate.ts'))).toBe(
      false
    );
  });
});
