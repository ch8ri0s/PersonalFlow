// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * GraphLegend — Unit Tests (Story 61.6d)
 *
 * The legend used to be a filter control: each edge-type row was a
 * `<button>` carrying `aria-pressed` that pushed a relation-type filter up
 * to `KnowledgeGraphView`. Story 61.6d retires that behaviour, so the
 * contract these tests pin is the *absence* of interactivity.
 *
 * Which assertions actually discriminate the new component from the old one
 * matters, so it is stated rather than implied:
 *   - no `<button>` / no `button` role  → the old rows WERE buttons
 *   - no `[aria-pressed]`               → the old rows carried it
 *   - no `cursor-*` affordance class    → the old rows had `cursor-pointer`
 *                                          or `cursor-default`
 * A click that leaves the DOM byte-identical does NOT discriminate — the old
 * component was also inert when rendered without `onFilterChange`, which is
 * how it is rendered here. That check is retained as a smoke test only.
 *
 * The i18n block is the real regression guard for this story: 61.6d deleted
 * 14 neighbouring locale keys, and nothing else in the repo proves a `t()`
 * call resolves (`locale-parity` compares en↔fr, not source↔locale).
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';

import en from '../../../i18n/locales/en.json';
import fr from '../../../i18n/locales/fr.json';

// Identity translator: asserting on the raw key proves the component still
// asks for that exact label. Key *existence* is asserted separately against
// the real locale files, since an identity mock cannot detect a missing key.
vi.mock('../../../hooks/app/useTranslation', () => ({
  useTranslation: () => ({ tGraphMode: (key: string) => key }),
  default: () => ({ tGraphMode: (key: string) => key }),
}));

import { GraphLegend, ENTITY_COLORS } from '../GraphLegend';

/** The nine labels the legend is contractually required to render. */
const LEGEND_LABELS = [
  'legend.contact',
  'legend.company',
  'legend.tag',
  'legend.worksAtCurrent',
  'legend.worksAtFormer',
  'legend.taggedWith',
  'legend.social',
  'legend.bridge',
  'legend.community',
];

const EDGE_TYPE_LABELS = [
  'legend.worksAtCurrent',
  'legend.worksAtFormer',
  'legend.taggedWith',
  'legend.social',
];

/** Resolve a dotted key path against a locale object. */
const resolve = (locale: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (acc, k) =>
        acc && typeof acc === 'object'
          ? (acc as Record<string, unknown>)[k]
          : undefined,
      locale
    );

// The production render site passes an inert `@deprecated standalone` prop;
// it is destructured as `_standalone` and never read, so it is omitted here.
const renderLegend = () => render(<GraphLegend />);

describe('GraphLegend', () => {
  it('renders all nine legend labels', () => {
    renderLegend();
    for (const label of LEGEND_LABELS) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it.each(LEGEND_LABELS)(
    'requests a key that exists in both locales: graphMode.%s',
    (label) => {
      expect(typeof resolve(en.graphMode, label)).toBe('string');
      expect(typeof resolve(fr.graphMode, label)).toBe('string');
    }
  );

  it('exposes no interactive control — no button role, no <button>', () => {
    const { container } = renderLegend();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });

  it('carries no aria-pressed state anywhere', () => {
    const { container } = renderLegend();
    expect(container.querySelectorAll('[aria-pressed]')).toHaveLength(0);
  });

  it('gives edge-type rows no clickable affordance', () => {
    renderLegend();
    for (const label of EDGE_TYPE_LABELS) {
      // `closest` rather than `parentElement`: survives an extra wrapper.
      const row = screen.getByText(label).closest('div');
      expect(row).not.toBeNull();
      // The retired button set `cursor-pointer` / `cursor-default`; an
      // informational row sets neither, and takes no focus or role.
      expect(row?.className).not.toMatch(/cursor-/);
      expect(row?.getAttribute('role')).toBeNull();
      expect(row?.getAttribute('tabindex')).toBeNull();
    }
  });

  it('smoke: clicking every edge-type row leaves the DOM untouched', () => {
    const { container } = renderLegend();
    const before = container.innerHTML;

    for (const label of EDGE_TYPE_LABELS) {
      const row = screen.getByText(label).closest('div');
      fireEvent.click(row as HTMLElement);
    }

    expect(container.innerHTML).toBe(before);
  });

  it('still exports ENTITY_COLORS covering every entity type it renders', () => {
    // The legend renders Contact / Company / Tag; consumers index with a
    // fallback (`ENTITY_COLORS[x] || '#64748b'`), so the key COUNT is not a
    // contract — only that these three resolve to colours.
    for (const type of ['Contact', 'Company', 'Tag'] as const) {
      expect(ENTITY_COLORS[type]).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
