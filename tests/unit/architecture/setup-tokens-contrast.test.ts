// SPDX-License-Identifier: EUPL-1.2
/**
 * Setup token contrast (Story 90.7, UX-DR1–UX-DR5, onboarding DESIGN
 * 2026-11-26 › Colors). Parses `styles/globals.css` the way
 * `shell-palette-contrast.test.ts` does and asserts:
 *   - every DESIGN colour token is defined in `:root` and `.dark` with the
 *     DESIGN frontmatter literal (graph-ring: light only, open item 1);
 *   - no `[data-palette]` block redefines a setup token, so every palette ×
 *     mode resolves the tested default values (UX-DR3);
 *   - the shared-name tokens still equal the default palette's shell / card /
 *     accent / success / hero-gradient values (drift guard);
 *   - every row of DESIGN's contrast table (plus review L5: offline-fg on
 *     card and content-bg) is computed, with graph edges flattened at 55% /
 *     40% on both hero stops. A row reaches its target unless it is one of
 *     DESIGN's accepted exceptions or carries no target ("not used", "the
 *     label identifies it"); those rows are pinned to DESIGN's recorded ratio;
 *   - the type roles never render below 11px and are exposed in @theme inline.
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

type Palette = 'default' | 'navy' | 'ocean' | 'slate';
type Mode = 'light' | 'dark';
type Decls = Map<string, string>;

const PALETTES: Palette[] = ['default', 'navy', 'ocean', 'slate'];
const MODES: Mode[] = ['light', 'dark'];

/** DESIGN frontmatter literals: [light, dark]. A token with no twin repeats its value. */
const DESIGN_COLOURS: Record<string, readonly [string, string]> = {
  'content-bg': ['#FBFBFF', '#060E18'],
  card: ['#FBFBFF', '#0B1A2B'],
  'nav-fg': ['#092C4C', '#E4E9EE'],
  'nav-fg-muted': ['#2F6B9D', '#6BA3D6'],
  'nav-active-bar': ['#C56F13', '#F2994A'],
  'status-track': ['#E4E9EE', '#122338'],
  'pill-border': ['#D7DCE4', '#092C4C'],
  'focus-ring': ['#3F88C5', '#3F88C5'],
  'offline-fg': ['#92400E', '#FBBF24'],
  'offline-bg': ['#FFFBEB', '#301D15'],
  'failed-fg': ['#D4183D', '#F87171'],
  'icon-tile-bg': ['#D6E8F5', '#122338'],
  'success-fg': ['#15803D', '#4ADE80'],
  'success-bg': ['#DCFCE7', '#0B2A1A'],
  'accent-orange': ['#F2994A', '#F2994A'],
  'accent-orange-fg': ['#092C4C', '#092C4C'],
  'hero-from': ['#C6DFF0', '#122338'],
  'hero-mid': ['#EAF2FB', '#0B1722'],
  'hero-to': ['#FBFBFF', '#060E18'],
  'brand-mark-from': ['#F2994A', '#F2994A'],
  'brand-mark-to': ['#E07740', '#E07740'],
  'graph-node': ['#3980BC', '#6BA3D6'],
  'graph-node-organisation': ['#328978', '#44BBA4'],
  'graph-edge': ['#092C4C', '#E4E9EE'],
};
/** Light only: the ring is not drawn in dark, and no dark ring value exists (open item 1). */
const GRAPH_RING = '#092C4C';
const EDGE_OPACITY: Record<Mode, number> = { light: 0.55, dark: 0.4 };

const COLOUR_TOKENS = [...Object.keys(DESIGN_COLOURS), 'graph-ring'];

const normaliseSelector = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Every flat `selector { decls }` rule in the file, merged per selector in source order. */
function parseRules(css: string): Map<string, Decls> {
  const rules = new Map<string, Decls>();
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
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

function ownBlock(palette: Palette, mode: Mode): Decls {
  return RULES.get(blockSelector(palette, mode)) ?? new Map();
}

/** Cascade on <html>: `:root` < `.dark` < `[data-palette]` < `.dark[data-palette]`. */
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

const channels = (hex: string): number[] =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** WCAG 2.1 relative luminance. */
function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `fg` drawn at `alpha` over the opaque `bg`, flattened to one hex colour. */
function flatten(fg: string, bg: string, alpha: number): string {
  const f = channels(fg);
  const b = channels(bg);
  const mixed = f.map((v, i) => Math.round(v * alpha + b[i] * (1 - alpha)));
  return `#${mixed
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

const TEXT = 4.5;
const UI = 3;

interface Row {
  fg: string;
  bg: string;
  /** null: DESIGN sets no target for this row; it is pinned to `recorded` instead. */
  target: number | null;
  why: string;
  /** Flatten fg at the mode's edge opacity first. */
  edge?: boolean;
  /** DESIGN's accepted exception: may fall below target, pinned to `recorded`. */
  exception?: string;
  /** DESIGN's recorded ratio, checked for pinned rows. */
  recorded?: number;
}

/** DESIGN › Colors contrast table, one entry per pair, for one mode. */
function tableFor(mode: Mode): Row[] {
  const light = mode === 'light';
  const pick = (l: number, d: number): number => (light ? l : d);
  const heroStops = ['hero-from', 'hero-to'] as const;
  const rows: Row[] = [
    ...(['content-bg', 'card'] as const).flatMap((bg) => [
      { fg: 'nav-fg', bg, target: TEXT, why: 'titles and row titles' },
      { fg: 'nav-fg-muted', bg, target: TEXT, why: 'ledes, row details' },
      {
        fg: 'failed-fg',
        bg,
        target: TEXT,
        why: 'failed text, icon, chip border',
      },
      { fg: 'focus-ring', bg, target: UI, why: 'focus ring' },
      // Review L5: the notice icon and Needs attention words off their tint
      {
        fg: 'offline-fg',
        bg,
        target: TEXT,
        why: 'offline-fg on surfaces (review L5)',
      },
    ]),
    { fg: 'nav-fg', bg: 'hero-from', target: TEXT, why: 'all graph text' },
    {
      fg: 'nav-fg-muted',
      bg: 'hero-from',
      target: null,
      why: 'not used on the gradient (DESIGN › Text)',
      recorded: pick(4.1, 5.92),
    },
    {
      fg: 'nav-fg-muted',
      bg: 'icon-tile-bg',
      target: TEXT,
      why: 'thin margin',
    },
    {
      fg: 'accent-orange-fg',
      bg: 'accent-orange',
      target: TEXT,
      why: 'primary button',
    },
    {
      fg: 'accent-orange',
      bg: 'content-bg',
      target: null,
      why: 'button fill; the label identifies it',
      recorded: pick(2.16, 8.7),
    },
    {
      fg: 'nav-active-bar',
      bg: 'content-bg',
      target: UI,
      why: 'privacy icon, current segment',
    },
    {
      fg: 'nav-fg-muted',
      bg: 'content-bg',
      target: UI,
      why: 'upcoming segment, field border',
    },
    { fg: 'success-fg', bg: 'success-bg', target: TEXT, why: 'Done mark' },
    {
      fg: 'offline-fg',
      bg: 'offline-bg',
      target: TEXT,
      why: 'Needs attention mark',
    },
    {
      fg: 'nav-fg',
      bg: 'status-track',
      target: TEXT,
      why: 'pressed row title',
    },
    {
      fg: 'nav-fg-muted',
      bg: 'status-track',
      target: TEXT,
      why: 'Not available chip',
    },
    {
      fg: 'focus-ring',
      bg: 'status-track',
      target: UI,
      why: 'focus ring, thin margin',
    },
    {
      fg: 'focus-ring',
      bg: 'icon-tile-bg',
      target: UI,
      why: 'focus ring, thin margin',
    },
    { fg: 'content-bg', bg: 'nav-fg', target: TEXT, why: 'In progress mark' },
    ...(['content-bg', 'card'] as const).map((bg) => ({
      fg: 'pill-border',
      bg,
      target: UI,
      why: 'choice-row border and Waiting outline',
      exception: 'decorative border (pill-border, Waiting outline)',
      recorded: bg === 'card' ? pick(1.33, 1.23) : pick(1.33, 1.36),
    })),
    ...heroStops.flatMap((bg) => [
      { fg: 'graph-node', bg, target: UI, why: 'contact node' },
      {
        fg: 'graph-node-organisation',
        bg,
        target: UI,
        why: 'organisation node',
      },
      { fg: 'graph-edge', bg, target: UI, why: 'edge, flattened', edge: true },
      {
        fg: 'accent-orange',
        bg,
        target: UI,
        why: '"You" fill, helper stroke',
        // The navy ring carries it in light; orange passes on its own in dark.
        exception: light ? '"You" fill (ring carries it in light)' : undefined,
        recorded: bg === 'hero-from' ? pick(1.61, 7.13) : pick(2.16, 8.7),
      },
      {
        fg: 'card',
        bg,
        target: UI,
        why: 'helper fill',
        exception: 'helper fill (ring in light, stroke in dark)',
        recorded: bg === 'hero-from' ? pick(1.34, 1.11) : pick(1.0, 1.1),
      },
    ]),
    {
      fg: 'accent-orange',
      bg: 'card',
      target: UI,
      why: 'helper stroke against its fill',
      exception: light
        ? 'helper fill (the ring carries the helper in light)'
        : undefined,
      recorded: pick(2.16, 7.88),
    },
  ];
  if (light) {
    rows.push(
      ...heroStops.map((bg) => ({
        fg: 'graph-ring',
        bg,
        target: UI,
        why: 'ring (light only)',
      }))
    );
  }
  return rows;
}

function colourOf(decls: Decls, token: string, label: string): string {
  return toHex(
    resolve(decls, `--setup-${token}`),
    `${label}: --setup-${token}`
  );
}

function ratioOf(row: Row, mode: Mode): number {
  const decls = cascade('default', mode);
  const bg = colourOf(decls, row.bg, mode);
  const fgRaw = colourOf(decls, row.fg, mode);
  const fg = row.edge ? flatten(fgRaw, bg, EDGE_OPACITY[mode]) : fgRaw;
  return contrast(fg, bg);
}

const COMBOS = PALETTES.flatMap((palette) =>
  MODES.map((mode) => ({ palette, mode }))
);

describe('Setup tokens (Story 90.7)', () => {
  it.each(MODES)(
    '%s block defines every DESIGN colour token with its literal',
    (mode) => {
      const own = ownBlock('default', mode);
      const wrong = Object.entries(DESIGN_COLOURS)
        .map(([token, values]) => {
          const expected = values[mode === 'light' ? 0 : 1];
          const actual = own.get(`--setup-${token}`);
          return actual?.toUpperCase() === expected
            ? null
            : `${token}: ${actual} ≠ ${expected}`;
        })
        .filter(Boolean);
      expect(wrong, wrong.join('\n')).toEqual([]);
    }
  );

  it('defines graph-ring in light only (DESIGN open item 1: no dark ring token)', () => {
    expect(
      ownBlock('default', 'light').get('--setup-graph-ring')?.toUpperCase()
    ).toBe(GRAPH_RING);
    expect(ownBlock('default', 'dark').has('--setup-graph-ring')).toBe(false);
  });

  it('defines the edge opacity and the row shadow in both modes', () => {
    const light = ownBlock('default', 'light');
    const dark = ownBlock('default', 'dark');
    expect(light.get('--setup-graph-edge-opacity')).toBe('0.55');
    expect(dark.get('--setup-graph-edge-opacity')).toBe('0.4');
    expect(light.get('--setup-row-shadow')).toBe(
      '0 1px 2px rgba(9, 44, 76, 0.06), 0 8px 24px rgba(9, 44, 76, 0.07)'
    );
    expect(dark.get('--setup-row-shadow')).toBe('0 1px 2px rgba(0, 0, 0, 0.4)');
  });

  it('defines no -dark suffixed setup properties', () => {
    expect(CSS).not.toMatch(/--setup-[\w-]+-dark\s*:/);
  });

  it('redefines no setup token in any [data-palette] block (UX-DR3: default palette only)', () => {
    const offenders = [...RULES.entries()]
      .filter(([selector]) => selector.includes('data-palette'))
      .flatMap(([selector, decls]) =>
        [...decls.keys()]
          .filter((k) => k.startsWith('--setup-'))
          .map((k) => `${selector} ${k}`)
      );
    expect(offenders).toEqual([]);
  });

  it.each(COMBOS)(
    '$palette · $mode resolves every setup colour to the default value',
    ({ palette, mode }) => {
      const reference = cascade('default', mode);
      const decls = cascade(palette, mode);
      const drift = COLOUR_TOKENS.filter(
        (t) =>
          colourOf(decls, t, `${palette} · ${mode}`) !==
          colourOf(reference, t, `default · ${mode}`)
      );
      expect(drift).toEqual([]);
    }
  );

  it.each(MODES)(
    '%s shared-name tokens equal the default palette app values',
    (mode) => {
      const decls = cascade('default', mode);
      const hex = (name: string): string =>
        toHex(resolve(decls, name), `${mode}: ${name}`);
      const shared: Record<string, string> = {
        'content-bg': '--shell-content-bg',
        'nav-fg': '--shell-nav-fg',
        'nav-fg-muted': '--shell-nav-fg-muted',
        'nav-active-bar': '--shell-nav-active-bar',
        'status-track': '--shell-status-track',
        'pill-border': '--shell-pill-border',
        'focus-ring': '--shell-focus-ring',
        'offline-fg': '--shell-offline-fg',
        'offline-bg': '--shell-offline-bg',
        'failed-fg': '--shell-badge-dot',
        'accent-orange': '--shell-accent-orange',
        'accent-orange-fg': '--shell-accent-orange-fg',
        'brand-mark-from': '--shell-brand-mark-from',
        'brand-mark-to': '--shell-brand-mark-to',
        card: '--card',
        'icon-tile-bg': '--accent',
        'success-fg':
          mode === 'light' ? '--color-success-700' : '--color-success-400',
        ...(mode === 'light' ? { 'success-bg': '--color-success-100' } : {}),
      };
      const drift = Object.entries(shared)
        .filter(([token, app]) => colourOf(decls, token, mode) !== hex(app))
        .map(([token, app]) => `--setup-${token} ≠ ${app}`);
      expect(drift, drift.join('\n')).toEqual([]);
    }
  );

  it.each(MODES)(
    '%s hero stops equal the --gradient-hero 0% / 55% / 100% stops',
    (mode) => {
      const decls = cascade('default', mode);
      const gradient = decls.get('--gradient-hero') ?? '';
      const stop = (pct: number): string | undefined =>
        new RegExp(`(#[0-9a-fA-F]{6}) ${pct}%`)
          .exec(gradient)?.[1]
          ?.toUpperCase();
      expect(colourOf(decls, 'hero-from', mode)).toBe(stop(0));
      expect(colourOf(decls, 'hero-mid', mode)).toBe(stop(55));
      expect(colourOf(decls, 'hero-to', mode)).toBe(stop(100));
    }
  );

  it.each(MODES)(
    '%s contrast table: every row reaches its target or is a listed exception',
    (mode) => {
      const failures = tableFor(mode)
        .filter((row) => row.target !== null && !row.exception)
        .map((row) => ({ row, ratio: ratioOf(row, mode) }))
        .filter(({ row, ratio }) => ratio < (row.target ?? 0))
        .map(
          ({ row, ratio }) =>
            `${mode}: ${row.fg} on ${row.bg} (${row.why}) = ${ratio.toFixed(2)}:1 < ${row.target}:1`
        );
      expect(failures, failures.join('\n')).toEqual([]);
    }
  );

  /**
   * Below target: the listed exceptions ("You" fill, helper fill — including the
   * helper stroke against that fill in light — and pill-border, which is also the
   * Waiting outline) plus the two DESIGN rows that set no target (muted text on
   * the gradient, "not used"; the orange button fill, "the label identifies it").
   */
  const BELOW_TARGET: Record<Mode, string[]> = {
    light: [
      'accent-orange on card',
      'accent-orange on content-bg',
      'accent-orange on hero-from',
      'accent-orange on hero-to',
      'card on hero-from',
      'card on hero-to',
      'nav-fg-muted on hero-from',
      'pill-border on card',
      'pill-border on content-bg',
    ],
    dark: [
      'accent-orange on content-bg',
      'card on hero-from',
      'card on hero-to',
      'nav-fg-muted on hero-from',
      'pill-border on card',
      'pill-border on content-bg',
    ],
  };

  it.each(MODES)(
    '%s contrast table: below-target rows are exactly the accepted ones',
    (mode) => {
      const below = tableFor(mode).filter(
        (row) => row.target === null || ratioOf(row, mode) < row.target
      );
      const unaccepted = below
        .filter((row) => row.target !== null && !row.exception)
        .map((row) => `${row.fg} on ${row.bg}`);
      expect(unaccepted).toEqual([]);
      expect(below.map((row) => `${row.fg} on ${row.bg}`).sort()).toEqual(
        BELOW_TARGET[mode]
      );
    }
  );

  it.each(MODES)(
    '%s contrast table: pinned rows match the ratio DESIGN records',
    (mode) => {
      const drift = tableFor(mode)
        .filter((row) => row.recorded !== undefined)
        .map((row) => ({ row, ratio: ratioOf(row, mode) }))
        .filter(
          ({ row, ratio }) => Math.abs(ratio - (row.recorded ?? 0)) > 0.01
        )
        .map(
          ({ row, ratio }) =>
            `${mode}: ${row.fg} on ${row.bg} = ${ratio.toFixed(2)} ≠ ${row.recorded}`
        );
      expect(drift, drift.join('\n')).toEqual([]);
    }
  );

  it('keeps every setup type size at or above the 11px floor (14px root)', () => {
    const root = ownBlock('default', 'light');
    expect(root.get('--font-size')).toBe('14px');
    const sizes = [...root.entries()].filter(([k]) =>
      /^--setup-text-.*-size$/.test(k)
    );
    expect(sizes).toHaveLength(11);
    const tooSmall = sizes
      .map(([k, v]) => {
        const calc = /^calc\(([\d.]+)rem \/ 14\)$/.exec(v);
        return { k, px: calc ? Number(calc[1]) : NaN };
      })
      .filter(({ px }) => !(px >= 11));
    expect(tooSmall).toEqual([]);
  });

  it('defines the radius and spacing scales in px', () => {
    const root = ownBlock('default', 'light');
    const expected: Record<string, string> = {
      '--setup-radius-sm': '2px',
      '--setup-radius-md': '10px',
      '--setup-radius-lg': '12px',
      '--setup-radius-xl': '14px',
      '--setup-radius-full': '9999px',
      '--setup-pane-width': '480px',
      '--setup-pane-padding-x': '44px',
      '--setup-min-window-width': '1024px',
      '--setup-dialog-margin': '48px',
      '--setup-link-min-height': '24px',
    };
    const wrong = Object.entries(expected).filter(
      ([k, v]) => root.get(k) !== v
    );
    expect(wrong).toEqual([]);
  });

  it('exposes every setup token through @theme inline', () => {
    const theme = /@theme inline\s*\{([^}]*)\}/.exec(CSS)?.[1] ?? '';
    const roles = [...ownBlock('default', 'light').keys()]
      .map((k) => /^--setup-text-(.*)-size$/.exec(k)?.[1])
      .filter((r): r is string => Boolean(r));
    const required = [
      ...COLOUR_TOKENS.map((t) => `--color-setup-${t}: var(--setup-${t});`),
      ...['sm', 'md', 'lg', 'xl', 'full'].map(
        (r) => `--radius-setup-${r}: var(--setup-radius-${r});`
      ),
      ...[
        'pane-width',
        'pane-padding-x',
        'min-window-width',
        'dialog-margin',
        'link-min-height',
      ].map((s) => `--spacing-setup-${s}: var(--setup-${s});`),
      '--shadow-setup-row: var(--setup-row-shadow);',
      ...roles.flatMap((r) => [
        `--text-setup-${r}: var(--setup-text-${r}-size);`,
        `--text-setup-${r}--line-height: var(--setup-text-${r}-line-height);`,
        `--text-setup-${r}--font-weight: var(--setup-text-${r}-weight);`,
      ]),
      '--text-setup-step-count--letter-spacing: var(--setup-text-step-count-letter-spacing);',
    ];
    expect(roles).toHaveLength(11);
    expect(required.filter((line) => !theme.includes(line))).toEqual([]);
  });
});
