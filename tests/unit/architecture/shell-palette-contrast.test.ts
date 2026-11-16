// SPDX-License-Identifier: EUPL-1.2
/**
 * Shell palette contrast (Story 87.1, AD-114, DESIGN › Colors › Palette derivation).
 *
 * Parses `styles/globals.css`, resolves every `--shell-*` colour token for the
 * 8 palette × mode combinations (`default` / `navy` / `ocean` / `slate`, light
 * and dark) following the CSS cascade on <html>, and asserts:
 *   - every shell colour token is defined in every palette block;
 *   - every load-bearing pair reaches at least its WCAG 2.1 target (text 4.5:1,
 *     indicators 3:1) — never an exact value;
 *   - the ocean light `--ring` is `#009EA7`;
 *   - the shell type tokens never render below the 10px floor.
 */
import { describe, it, expect, vi } from 'vitest';

// Unmock fs — the global setup mocks it, but this test reads real source files
vi.unmock('fs');

import { readFileSync } from 'fs';
import { join } from 'path';

const CSS = readFileSync(
  join(__dirname, '../../../src/renderer/src/styles/globals.css'),
  'utf8'
);

/** The 27 DESIGN › Colors tokens plus the brand-mark gradient stops. */
const SHELL_COLOUR_TOKENS = [
  'sidebar-bg',
  'topbar-bg',
  'content-bg',
  'sidebar-border',
  'nav-fg',
  'nav-fg-muted',
  'nav-hover-bg',
  'nav-active-bg',
  'nav-active-bar',
  'accent-orange',
  'accent-orange-deep',
  'accent-orange-fg',
  'badge-bg',
  'badge-fg',
  'badge-dot',
  'status-progress',
  'status-track',
  'offline-fg',
  'offline-bg',
  'focus-ring',
  'tooltip-bg',
  'tooltip-fg',
  'toggle-track',
  'toggle-thumb',
  'pill-bg',
  'pill-border',
  'overlay-shadow',
  'brand-mark-from',
  'brand-mark-to',
] as const;

type Palette = 'default' | 'navy' | 'ocean' | 'slate';
type Mode = 'light' | 'dark';
type Decls = Map<string, string>;

const PALETTES: Palette[] = ['default', 'navy', 'ocean', 'slate'];
const MODES: Mode[] = ['light', 'dark'];

const normaliseSelector = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Every flat `selector { decls }` rule in the file, merged per selector in source order. */
function parseRules(css: string): Map<string, Decls> {
  const rules = new Map<string, Decls>();
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    // At-rule statements (`@import …;`) can precede a selector: keep what follows the last `;`.
    const selector = normaliseSelector(m[1].split(';').pop() ?? '');
    const decls = rules.get(selector) ?? new Map<string, string>();
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      decls.set(d[1], d[2].trim());
    }
    rules.set(selector, decls);
  }
  return rules;
}

const RULES = parseRules(CSS);

function blockSelector(palette: Palette, mode: Mode): string {
  if (palette === 'default') return mode === 'light' ? ':root' : '.dark';
  return mode === 'light'
    ? `[data-palette="${palette}"]`
    : `[data-palette="${palette}"].dark, .dark[data-palette="${palette}"]`;
}

/** The own declarations of one palette × mode block. */
function ownBlock(palette: Palette, mode: Mode): Decls {
  return RULES.get(blockSelector(palette, mode)) ?? new Map();
}

/**
 * Cascade on <html>: `:root` < `.dark` < `[data-palette]` < `.dark[data-palette]`
 * (equal-specificity blocks win by source order, which globals.css keeps).
 */
function cascade(palette: Palette, mode: Mode): Decls {
  const layers: Decls[] = [ownBlock('default', 'light')];
  if (mode === 'dark') layers.push(ownBlock('default', 'dark'));
  if (palette !== 'default') {
    layers.push(ownBlock(palette, 'light'));
    if (mode === 'dark') layers.push(ownBlock(palette, 'dark'));
  }
  const merged: Decls = new Map();
  for (const layer of layers) for (const [k, v] of layer) merged.set(k, v);
  return merged;
}

function resolve(decls: Decls, name: string, depth = 0): string {
  const raw = decls.get(name);
  if (raw === undefined) throw new Error(`${name} is not defined`);
  const ref = /^var\((--[\w-]+)\)$/.exec(raw);
  if (!ref) return raw;
  if (depth > 10) throw new Error(`var() cycle at ${name}`);
  return resolve(decls, ref[1], depth + 1);
}

function toHex(value: string, label: string): string {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(value);
  if (!m)
    throw new Error(
      `${label} does not resolve to a hex colour (got "${value}")`
    );
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${h.toUpperCase()}`;
}

/** WCAG 2.1 relative luminance. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

interface Pair {
  fg: string;
  bg: string;
  target: number;
  why: string;
}

const TEXT = 4.5;
const UI = 3;

function pairsFor(mode: Mode): Pair[] {
  return [
    { fg: 'nav-fg', bg: 'sidebar-bg', target: TEXT, why: 'nav label' },
    { fg: 'nav-fg', bg: 'topbar-bg', target: TEXT, why: 'top-bar text' },
    { fg: 'nav-fg', bg: 'nav-hover-bg', target: TEXT, why: 'hovered label' },
    { fg: 'nav-fg', bg: 'nav-active-bg', target: TEXT, why: 'active label' },
    {
      fg: 'nav-fg-muted',
      bg: 'sidebar-bg',
      target: TEXT,
      why: 'section label',
    },
    { fg: 'badge-fg', bg: 'badge-bg', target: TEXT, why: 'count badge' },
    { fg: 'tooltip-fg', bg: 'tooltip-bg', target: TEXT, why: 'tooltip' },
    { fg: 'offline-fg', bg: 'offline-bg', target: TEXT, why: 'offline row' },
    {
      fg: 'accent-orange-fg',
      bg: 'accent-orange',
      target: TEXT,
      why: 'text on orange',
    },
    {
      fg: mode === 'light' ? 'nav-fg' : 'accent-orange',
      bg: 'status-track',
      target: TEXT,
      why: 'graph-stats numerals',
    },
    { fg: 'nav-active-bar', bg: 'sidebar-bg', target: UI, why: 'active bar' },
    {
      fg: 'nav-active-bar',
      bg: 'nav-active-bg',
      target: UI,
      why: 'active bar / pressed pin',
    },
    { fg: 'badge-dot', bg: 'sidebar-bg', target: UI, why: 'rail badge dot' },
    {
      fg: 'badge-dot',
      bg: 'nav-active-bg',
      target: UI,
      why: 'rail badge dot on active row',
    },
    { fg: 'focus-ring', bg: 'sidebar-bg', target: UI, why: 'focus ring' },
    { fg: 'nav-fg-muted', bg: 'sidebar-bg', target: UI, why: 'finished ring' },
    {
      fg: 'nav-fg-muted',
      bg: 'nav-hover-bg',
      target: UI,
      why: 'finished ring on hover',
    },
    {
      fg: mode === 'light' ? 'badge-fg' : 'sidebar-bg',
      bg: 'badge-dot',
      target: UI,
      why: 'failed "!" glyph',
    },
  ];
}

const COMBOS = PALETTES.flatMap((palette) =>
  MODES.map((mode) => ({ palette, mode }))
);

describe('Shell palette tokens (Story 87.1)', () => {
  it.each(COMBOS)(
    '$palette · $mode block defines every shell colour token',
    ({ palette, mode }) => {
      const own = ownBlock(palette, mode);
      const missing = SHELL_COLOUR_TOKENS.filter(
        (t) => !own.has(`--shell-${t}`)
      ).map((t) => `${palette} · ${mode}: --shell-${t} missing`);
      expect(missing, missing.join('\n')).toEqual([]);
    }
  );

  it('defines no -dark suffixed shell properties', () => {
    expect(CSS).not.toMatch(/--shell-[\w-]+-dark\s*:/);
  });

  it.each(COMBOS)(
    '$palette · $mode load-bearing pairs reach their targets',
    ({ palette, mode }) => {
      const decls = cascade(palette, mode);
      const colour = (t: string): string =>
        toHex(
          resolve(decls, `--shell-${t}`),
          `${palette} · ${mode}: --shell-${t}`
        );
      const failures = pairsFor(mode)
        .map((p) => ({ ...p, ratio: contrast(colour(p.fg), colour(p.bg)) }))
        .filter((p) => p.ratio < p.target)
        .map(
          (p) =>
            `${palette} · ${mode}: ${p.fg} on ${p.bg} (${p.why}) = ${p.ratio.toFixed(2)}:1 < ${p.target}:1`
        );
      expect(failures, failures.join('\n')).toEqual([]);
    }
  );

  it.each([
    {
      palette: 'default',
      mode: 'light',
      bar: '#C56F13',
      from: '#F2994A',
      to: '#E07740',
    },
    {
      palette: 'slate',
      mode: 'dark',
      bar: '#818CF8',
      from: '#818CF8',
      to: '#6A73DC',
    },
  ] as const)(
    '$palette · $mode resolves the recorded accent values',
    ({ palette, mode, bar, from, to }) => {
      const decls = cascade(palette, mode);
      expect(resolve(decls, '--shell-nav-active-bar')).toBe(bar);
      expect(resolve(decls, '--shell-brand-mark-from')).toBe(from);
      expect(resolve(decls, '--shell-brand-mark-to')).toBe(to);
    }
  );

  it('raises the ocean light --ring to #009EA7 and keeps ocean dark at #3EBDC6', () => {
    expect(resolve(cascade('ocean', 'light'), '--ring')).toBe('#009EA7');
    expect(resolve(cascade('ocean', 'dark'), '--ring')).toBe('#3EBDC6');
  });

  it('exposes every shell colour as an @theme inline --color-shell-* utility', () => {
    const theme = /@theme inline\s*\{([^}]*)\}/.exec(CSS)?.[1] ?? '';
    const missing = SHELL_COLOUR_TOKENS.filter(
      (t) => !theme.includes(`--color-shell-${t}: var(--shell-${t});`)
    );
    expect(missing).toEqual([]);
  });

  it('exposes the brand glow shadows and shell radius scale in @theme inline', () => {
    const theme = /@theme inline\s*\{([^}]*)\}/.exec(CSS)?.[1] ?? '';
    const glow =
      'color-mix(in srgb, var(--shell-brand-mark-from) 35%, transparent);';
    const required = [
      `--shadow-shell-brand-glow: 0 2px 8px ${glow}`,
      `--shadow-shell-brand-glow-sm: 0 1px 6px ${glow}`,
      ...['sm', 'md', 'lg', 'xl', 'full'].map(
        (r) => `--radius-shell-${r}: var(--shell-radius-${r});`
      ),
    ];
    expect(required.filter((line) => !theme.includes(line))).toEqual([]);
  });

  it('keeps every shell type size at or above the 10px floor (14px root)', () => {
    const root = ownBlock('default', 'light');
    expect(root.get('--font-size')).toBe('14px');
    const sizes = [...root.entries()].filter(([k]) =>
      /^--shell-text-.*-size$/.test(k)
    );
    expect(sizes).toHaveLength(14);
    const tooSmall = sizes
      .map(([k, v]) => {
        const calc = /^calc\(([\d.]+)rem \/ 14\)$/.exec(v);
        const rem = /^([\d.]+)rem$/.exec(v);
        const px = calc ? Number(calc[1]) : rem ? Number(rem[1]) * 14 : NaN;
        return { k, px };
      })
      .filter(({ px }) => !(px >= 10));
    expect(tooSmall).toEqual([]);
  });
});
