// SPDX-License-Identifier: EUPL-1.2
/**
 * Shell hard-coded colour ratchet (Story 87.1, AD-114).
 *
 * Shell components consume colour only through the `@theme inline`
 * `--color-shell-*` utilities. This gate scans the shell directories for:
 *   - hex literals (`#F2994A`) — HTML entities such as `&#10003;` are not hex;
 *   - `dark:` hex overrides (`dark:bg-[#17304A]`);
 *   - arbitrary-value colour classes (`bg-[…]`, `text-[…]`, `border-[…]`,
 *     `from-/via-/to-/shadow-[…]` … holding a colour);
 *   - `rgb(a)(` / `hsl(a)(` colour functions.
 *
 * Baseline: today's offenders, counted exactly per file. It may only shrink;
 * Story 87.3 emptied it (`NavComponents.tsx` deleted) and Story 87.10 keeps
 * it empty (`components.tsx` and `GraphSidebar.tsx` deleted, the Graph rail
 * content `graph-mode/GraphRail.tsx` scanned too), so every shell file must
 * be free of hard-coded colours. Any
 * other file with an offender fails, naming file and line.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs — the global setup mocks it, but this test reads real source files
vi.unmock('fs');

import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, sep } from 'path';

const RENDERER_SRC = join(__dirname, '../../../src/renderer/src');

const SHELL_DIRS = [
  'components/sidebar',
  'components/TopBar',
  'components/Toolbar',
  'components/activity',
  'layout',
];

/** Shell files outside those directories (Story 87.10: the Graph rail content). */
const SHELL_FILES = ['graph-mode/GraphRail.tsx'];

/** Offending lines per file, relative to `src/renderer/src`. May only shrink. */
const BASELINE: Record<string, number> = {};

const HEX =
  /(?<![&\w])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/;
const COLOUR_FN =
  /(?<![a-zA-Z-])(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix)\(/;
const ARBITRARY_CLASS =
  /(?<![\w-])(?:bg|text|border(?:-[trblxyse])?|from|via|to|shadow|ring|ring-offset|outline|fill|stroke|divide|decoration|caret|accent|placeholder)-\[([^\]\s]+)\]/g;
/** Tailwind v4 paren shorthand, e.g. `bg-(--action-primary)`. */
const PAREN_CLASS =
  /(?<![\w-])(?:bg|text|border(?:-[trblxyse])?|from|via|to|shadow|ring|ring-offset|outline|fill|stroke|divide|decoration|caret|accent|placeholder)-\(([^)\s]+)\)/g;
/** A paren value reads a custom property — a palette or raw `--shell-*` one — unless typed as non-colour. */
const NON_COLOUR_HINT =
  /^(?:length|number|percentage|integer|line-width|family-name|absolute-size|relative-size):/;
const COLOUR_IN_VALUE =
  /#[0-9a-fA-F]{3,8}\b|(?<![a-zA-Z-])(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix)\(|^var\(--|^color:/;

interface ColourOffender {
  line: number;
  text: string;
}

/** Lines of `source` that hold a hard-coded colour (1-based line numbers). */
function findColourOffenders(source: string): ColourOffender[] {
  const offenders: ColourOffender[] = [];
  source.split('\n').forEach((text, index) => {
    const arbitraryColour = [...text.matchAll(ARBITRARY_CLASS)].some((m) =>
      COLOUR_IN_VALUE.test(m[1])
    );
    const parenColour = [...text.matchAll(PAREN_CLASS)].some(
      (m) => /--|var\(/.test(m[1]) && !NON_COLOUR_HINT.test(m[1])
    );
    if (
      HEX.test(text) ||
      COLOUR_FN.test(text) ||
      arbitraryColour ||
      parenColour
    ) {
      offenders.push({ line: index + 1, text: text.trim() });
    }
  });
  return offenders;
}

function isScannedSource(name: string): boolean {
  return (
    /\.(tsx?|css)$/.test(name) && !/\.(test|spec|stories)\.[^.]+$/.test(name)
  );
}

function collectFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__' || entry === '__stories__') continue;
      results.push(...collectFiles(full));
    } else if (isScannedSource(entry)) {
      results.push(full);
    }
  }
  return results;
}

const toKey = (file: string): string =>
  relative(RENDERER_SRC, file).split(sep).join('/');

describe('findColourOffenders (fixtures)', () => {
  it('ignores HTML entities such as &#10003;', () => {
    expect(findColourOffenders('<span>&#10003;</span>')).toEqual([]);
    expect(findColourOffenders('<span>&#9679; &#x2713;</span>')).toEqual([]);
  });

  it('catches dark: hex overrides', () => {
    const found = findColourOffenders(
      'const a = 1;\n<div className="bg-muted dark:bg-[#17304A]" />'
    );
    expect(found).toEqual([
      { line: 2, text: '<div className="bg-muted dark:bg-[#17304A]" />' },
    ]);
  });

  it('catches hex literals, colour functions and arbitrary colour classes', () => {
    expect(findColourOffenders("const c = '#3b82f6';")).toHaveLength(1);
    expect(
      findColourOffenders("box-shadow: '0 0 1px rgba(0,0,0,0.4)'")
    ).toHaveLength(1);
    expect(
      findColourOffenders('className="bg-[var(--action-primary)]"')
    ).toHaveLength(1);
    expect(
      findColourOffenders('className="shadow-[0_2px_8px_rgba(1,2,3,0.3)]"')
    ).toHaveLength(1);
    expect(
      findColourOffenders('className="from-[#F2994A] to-[#e07740]"')
    ).toHaveLength(1);
    expect(
      findColourOffenders(
        "boxShadow: '0 0 1px color-mix(in srgb, var(--x) 35%, transparent)'"
      )
    ).toHaveLength(1);
    expect(findColourOffenders("color: 'oklch(0.7 0.1 50)'")).toHaveLength(1);
  });

  it('catches Tailwind v4 paren shorthand reading a custom property', () => {
    expect(
      findColourOffenders('className="bg-(--action-primary)"')
    ).toHaveLength(1);
    expect(
      findColourOffenders('className="dark:text-(--shell-nav-fg)"')
    ).toHaveLength(1);
    expect(findColourOffenders('className="text-(length:--my-size)"')).toEqual(
      []
    );
  });

  it('does not flag non-colour arbitrary values or token utilities', () => {
    expect(
      findColourOffenders(
        'className="text-[10px] w-[34px] rounded-[9px] h-[calc(100%-4px)] bg-shell-toggle-track dark:text-shell-accent-orange"'
      )
    ).toEqual([]);
  });
});

describe('Shell hard-coded colour ratchet (Story 87.1)', () => {
  const files = [
    ...SHELL_DIRS.flatMap((d) => collectFiles(join(RENDERER_SRC, d))),
    ...SHELL_FILES.map((f) => join(RENDERER_SRC, f)),
  ];
  const offendersByFile = new Map(
    files.map((f) => [toKey(f), findColourOffenders(readFileSync(f, 'utf8'))])
  );

  it.each(SHELL_DIRS)('shell directory %s exists', (dir) => {
    expect(existsSync(join(RENDERER_SRC, dir)), `${dir} is missing`).toBe(true);
  });

  it('scans the shell directories', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(SHELL_FILES)('shell file %s exists and is scanned', (file) => {
    expect(existsSync(join(RENDERER_SRC, file)), `${file} is missing`).toBe(
      true
    );
    expect(offendersByFile.has(file)).toBe(true);
  });

  it('no shell file outside the baseline holds a hard-coded colour', () => {
    const violations = [...offendersByFile.entries()]
      .filter(([key]) => !(key in BASELINE))
      .flatMap(([key, list]) => list.map((o) => `${key}:${o.line}  ${o.text}`));
    expect(violations, violations.join('\n')).toEqual([]);
  });

  it.each(Object.entries(BASELINE))(
    'baseline file %s holds exactly %i offending lines',
    (key, allowed) => {
      expect(
        existsSync(join(RENDERER_SRC, key)),
        `${key} no longer exists — remove it from BASELINE`
      ).toBe(true);
      const list = offendersByFile.get(key) ?? [];
      const detail = list.map((o) => `${key}:${o.line}  ${o.text}`).join('\n');
      const message =
        list.length < allowed
          ? `lower the baseline to ${list.length}`
          : `baseline may only shrink`;
      expect(list.length, `${message}:\n${detail}`).toBe(allowed);
    }
  );
});
