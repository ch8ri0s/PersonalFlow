// SPDX-License-Identifier: EUPL-1.2
/**
 * Architecture: the onboarding graph helpers stay in onboarding (Story 93.8
 * AC2, UX OQ6 open: "You" and helper nodes are not drawn outside
 * onboarding).
 *
 * No module under `src/` outside `pages/onboarding/` may import
 * `graphHelpers`, `useOnboardingGraphHelpers` or `aiChoiceSession` (stricter
 * than AC2's `pages/onboarding/` + `components/onboarding/`: the graph
 * components only draw the `GraphHelpers` the frame passes them, so a
 * component importing the pages layer would be a layer inversion). Every static import,
 * re-export, dynamic `import()`, `require()` and `vi.mock()` specifier is
 * resolved against its file (relative and `@renderer/` aliased). Fails
 * closed: a specifier naming one of the modules that cannot be resolved is
 * a failure, not a pass.
 */
import { describe, expect, it } from 'vitest';
import { dirname, join, relative, resolve, sep } from 'path';
import { fileExists, readFileUtf8, walkFiles } from './_helpers/walkFiles';

const ROOT = resolve(__dirname, '../../..');
const SRC = join(ROOT, 'src');
const RENDERER = join(SRC, 'renderer', 'src');
const STEP2 = join(RENDERER, 'pages', 'onboarding', 'step2');

const GUARDED = [
  'graphHelpers',
  'useOnboardingGraphHelpers',
  'aiChoiceSession',
];
const GUARDED_FILES = new Set(GUARDED.map((name) => join(STEP2, `${name}.ts`)));
const ALLOWED_DIRS = [join(RENDERER, 'pages', 'onboarding') + sep];

const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|\bvi\.mock\s*\(\s*)['"]([^'"]+)['"]/g;
const EXTENSIONS = [
  '',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '/index.ts',
  '/index.tsx',
];

function specifiersOf(source: string): string[] {
  return [...source.matchAll(SPECIFIER)].map((match) => match[1]);
}

/** The file a specifier names, or `null` (bare package, or unresolvable). */
function resolveSpecifier(file: string, specifier: string): string | null {
  let base: string | null = null;
  if (specifier.startsWith('.')) base = resolve(dirname(file), specifier);
  else if (specifier.startsWith('@renderer/'))
    base = join(RENDERER, specifier.slice('@renderer/'.length));
  if (!base) return null;
  for (const extension of EXTENSIONS) {
    const candidate = base + extension;
    if (fileExists(candidate) && !candidate.endsWith(sep)) {
      if (extension === '' && !/\.[cm]?[jt]sx?$/.test(candidate)) continue;
      return candidate;
    }
  }
  return null;
}

const namesGuarded = (specifier: string) =>
  GUARDED.some(
    (name) =>
      specifier
        .split('/')
        .pop()
        ?.replace(/\.[jt]sx?$/, '') === name
  );

interface Finding {
  file: string;
  specifier: string;
  problem: 'imports a guarded module' | 'unresolvable';
}

function scan(files: readonly string[]): {
  findings: Finding[];
  allowedHits: number;
} {
  const findings: Finding[] = [];
  let allowedHits = 0;
  for (const file of files) {
    const allowed = ALLOWED_DIRS.some((dir) => file.startsWith(dir));
    for (const specifier of specifiersOf(readFileUtf8(file))) {
      const target = resolveSpecifier(file, specifier);
      const guarded = target ? GUARDED_FILES.has(target) : false;
      if (guarded && allowed) allowedHits += 1;
      if (allowed) continue;
      if (guarded) {
        findings.push({
          file: relative(ROOT, file),
          specifier,
          problem: 'imports a guarded module',
        });
      } else if (!target && namesGuarded(specifier)) {
        findings.push({
          file: relative(ROOT, file),
          specifier,
          problem: 'unresolvable',
        });
      }
    }
  }
  return { findings, allowedHits };
}

const SOURCE_FILES = walkFiles(SRC, (name) =>
  /\.(ts|tsx|js|jsx|mts|cts)$/.test(name)
).filter((file) => !file.includes(`${sep}node_modules${sep}`));

describe('Architecture: onboarding graph helpers boundary (Story 93.8)', () => {
  it('the guarded modules exist', () => {
    for (const file of GUARDED_FILES) expect(fileExists(file)).toBe(true);
  });

  it('nothing under src/ outside pages/onboarding imports them (components/onboarding included)', () => {
    const { findings, allowedHits } = scan(SOURCE_FILES);
    expect(findings).toEqual([]);
    // Positive control: the scan sees the frame's own import, so it is
    // resolving real specifiers rather than passing vacuously.
    expect(allowedHits).toBeGreaterThan(0);
  });

  it('flags a relative or aliased import from outside, and fails closed on an unresolvable one', () => {
    const outside = join(RENDERER, 'pages', 'Network.tsx');
    expect(resolveSpecifier(outside, './onboarding/step2/graphHelpers')).toBe(
      join(STEP2, 'graphHelpers.ts')
    );
    expect(
      resolveSpecifier(
        outside,
        '@renderer/pages/onboarding/step2/aiChoiceSession'
      )
    ).toBe(join(STEP2, 'aiChoiceSession.ts'));
    expect(resolveSpecifier(outside, './missing/aiChoiceSession')).toBeNull();
    expect(namesGuarded('./missing/aiChoiceSession')).toBe(true);
    expect(namesGuarded('./aiChoiceSessionX')).toBe(false);
    expect(
      specifiersOf(
        [
          "import { a } from './x/graphHelpers';",
          "export * from '../y/aiChoiceSession';",
          "const m = await import('./useOnboardingGraphHelpers');",
          "vi.mock('../z/graphHelpers', () => ({}));",
        ].join('\n')
      )
    ).toEqual([
      './x/graphHelpers',
      '../y/aiChoiceSession',
      './useOnboardingGraphHelpers',
      '../z/graphHelpers',
    ]);
  });
});
