// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.10 — the Graph rail content: a radiogroup of the two graph view
 * modes styled as nav rows (roving tabindex, ↑ / ↓ / Home / End select
 * within the group and are prevented), `sr-only` descriptions with a shell
 * tooltip only while labels show, the Network-stats tiles, the legacy
 * aliases, and no `data-rail-item` / `aria-current` / `title`.
 *
 * The uiStore and the i18n test resources are real.
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { TooltipProvider } from '../../ui/Tooltip';
import { GraphRail, graphViewModeForKey } from '../GraphRail';
import { useUIStore } from '../../stores/uiStore';
import type { SidebarMode } from '../../stores/uiStore';
import { resetShellState } from '../../../../../tests/unit/renderer/components/helpers/shellStore';

const renderRail = () =>
  render(
    <TooltipProvider delayDuration={0}>
      <GraphRail />
    </TooltipProvider>
  );

const radio = (mode: 'workRelationships' | 'tagLinked') =>
  screen.getByTestId(`graph-sidebar-viewmode-${mode}`);
const viewMode = () => useUIStore.getState().graphMode.graphViewMode;

const keyDown = (target: HTMLElement, key: string) => {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};

beforeEach(() => {
  resetShellState();
  useUIStore.setState({ viewMode: 'graph' });
  useUIStore.getState().setGraphViewMode('workRelationships');
  useUIStore.getState().setGraphStats({ nodeCount: 42, edgeCount: 7 });
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('the view-mode radiogroup', () => {
  it('is a named radiogroup of two radios with aria-checked and a roving tab stop', () => {
    renderRail();

    const group = screen.getByRole('radiogroup', { name: 'Graph view mode' });
    const radios = screen.getAllByRole('radio');
    expect(radios).toEqual([radio('workRelationships'), radio('tagLinked')]);
    expect(group).toContainElement(radios[0]);
    expect(radio('workRelationships')).toHaveAccessibleName(
      'Work Relationships'
    );
    expect(radio('tagLinked')).toHaveAccessibleName('Tag Linked');
    expect(radio('workRelationships')).toHaveAttribute('aria-checked', 'true');
    expect(radio('tagLinked')).toHaveAttribute('aria-checked', 'false');
    expect(radio('workRelationships').tabIndex).toBe(0);
    expect(radio('tagLinked').tabIndex).toBe(-1);
  });

  it('carries no data-rail-item, aria-current, title or Network / Duplicates item', () => {
    const { container } = renderRail();

    expect(container.querySelectorAll('[data-rail-item]')).toHaveLength(0);
    expect(container.querySelectorAll('[aria-current]')).toHaveLength(0);
    expect(container.querySelectorAll('[title]')).toHaveLength(0);
    expect(screen.queryByTestId('sidebar-nav-link-network')).toBeNull();
    expect(screen.queryByTestId('sidebar-nav-badge-duplicates')).toBeNull();
    expect(screen.queryByTestId('sidebar-groups')).toBeNull();
  });

  it('styles the checked row as nav-item-active and the other at rest', () => {
    renderRail();

    expect(radio('workRelationships')).toHaveClass('bg-shell-nav-active-bg');
    expect(
      radio('workRelationships').querySelector(
        '[data-testid="sidebar-nav-active-bar"]'
      )
    ).not.toBeNull();
    expect(radio('tagLinked')).toHaveClass('hover:bg-shell-nav-hover-bg');
    expect(radio('tagLinked')).not.toHaveClass('bg-shell-nav-active-bg');
    expect(radio('tagLinked')).toHaveClass('h-shell-nav-item-height');
  });

  it('a click selects through setGraphViewMode', () => {
    renderRail();

    fireEvent.click(radio('tagLinked'));

    expect(viewMode()).toBe('tagLinked');
    expect(radio('tagLinked')).toHaveAttribute('aria-checked', 'true');
    expect(radio('tagLinked').tabIndex).toBe(0);
    expect(radio('workRelationships').tabIndex).toBe(-1);
  });

  it.each([
    ['ArrowDown', 'workRelationships', 'tagLinked'],
    ['ArrowDown', 'tagLinked', 'tagLinked'],
    ['ArrowUp', 'tagLinked', 'workRelationships'],
    ['ArrowUp', 'workRelationships', 'workRelationships'],
    ['Home', 'tagLinked', 'workRelationships'],
    ['End', 'workRelationships', 'tagLinked'],
  ] as const)(
    '%s from %s checks and focuses %s, prevented',
    (key, from, to) => {
      useUIStore.getState().setGraphViewMode(from);
      renderRail();
      radio(from).focus();

      const event = keyDown(radio(from), key);

      expect(event.defaultPrevented).toBe(true);
      expect(viewMode()).toBe(to);
      expect(document.activeElement).toBe(radio(to));
      expect(radio(to)).toHaveAttribute('aria-checked', 'true');
    }
  );

  it('ignores prevented events, modified keys and other keys', () => {
    renderRail();
    const first = radio('workRelationships');
    first.focus();

    first.addEventListener('keydown', (e) => e.preventDefault(), {
      once: true,
    });
    keyDown(first, 'ArrowDown');
    expect(viewMode()).toBe('workRelationships');

    fireEvent.keyDown(first, { key: 'ArrowDown', metaKey: true });
    fireEvent.keyDown(first, { key: 'ArrowDown', shiftKey: true });
    expect(viewMode()).toBe('workRelationships');

    expect(keyDown(first, 'Tab').defaultPrevented).toBe(false);
    expect(keyDown(first, 'a').defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(first);
  });
});

describe('graphViewModeForKey', () => {
  it('returns null for keys it does not handle', () => {
    expect(graphViewModeForKey('ArrowLeft', 'tagLinked')).toBeNull();
    expect(graphViewModeForKey('Enter', 'workRelationships')).toBeNull();
  });
});

describe('the view-mode descriptions', () => {
  it('are sr-only text referenced by aria-describedby', () => {
    renderRail();

    expect(radio('workRelationships')).toHaveAccessibleDescription(
      'Explore company connections'
    );
    expect(radio('tagLinked')).toHaveAccessibleDescription(
      'View by contact tags'
    );
    const id = radio('tagLinked').getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(id)).toHaveClass('sr-only');
  });

  it.each<SidebarMode>(['pinned'])(
    'show as a shell tooltip on focus while %s',
    async (sidebarMode) => {
      useUIStore.setState({ sidebarMode });
      renderRail();

      act(() => radio('tagLinked').focus());

      const tooltip = await screen.findByTestId(
        'graph-sidebar-viewmode-tagLinked-tooltip'
      );
      expect(tooltip).toHaveTextContent('View by contact tags');
      expect(tooltip).toHaveAttribute('data-variant', 'inverted');
      expect(tooltip).toHaveAttribute('aria-hidden', 'true');
      // The tooltip never replaces the sr-only description.
      expect(radio('tagLinked')).toHaveAccessibleDescription(
        'View by contact tags'
      );
    }
  );

  it('show while hover-expanded', async () => {
    useUIStore.setState({ sidebarMode: 'rail', hoverExpanded: true });
    renderRail();

    act(() => radio('tagLinked').focus());

    expect(
      await screen.findByTestId('graph-sidebar-viewmode-tagLinked-tooltip')
    ).toBeInTheDocument();
  });

  it('show on pointer hover while expanded', async () => {
    useUIStore.setState({ sidebarMode: 'pinned' });
    renderRail();

    fireEvent.pointerMove(radio('workRelationships'), { pointerType: 'mouse' });

    expect(
      await screen.findByTestId(
        'graph-sidebar-viewmode-workRelationships-tooltip'
      )
    ).toHaveTextContent('Explore company connections');
  });

  it('close when the sidebar goes back to the rail while a radio is focused', async () => {
    useUIStore.setState({ sidebarMode: 'rail', hoverExpanded: true });
    renderRail();
    act(() => radio('tagLinked').focus());
    await screen.findByTestId('graph-sidebar-viewmode-tagLinked-tooltip');

    act(() => useUIStore.setState({ hoverExpanded: false }));
    await act(async () => undefined);

    expect(
      screen.queryByTestId('graph-sidebar-viewmode-tagLinked-tooltip')
    ).toBeNull();
    expect(document.activeElement).toBe(radio('tagLinked'));
  });

  it('never show on the rail', async () => {
    useUIStore.setState({ sidebarMode: 'rail' });
    renderRail();

    act(() => radio('tagLinked').focus());
    await act(async () => undefined);

    expect(
      screen.queryByTestId('graph-sidebar-viewmode-tagLinked-tooltip')
    ).toBeNull();
  });
});

describe('the network stats', () => {
  it('are two status-track tiles with nav-fg / dark accent-orange numerals', () => {
    useUIStore.setState({ sidebarMode: 'pinned' });
    renderRail();

    const nodes = screen.getByTestId('graph-sidebar-stat-nodes');
    const links = screen.getByTestId('graph-sidebar-stat-links');
    expect(nodes).toHaveClass('bg-shell-status-track');
    expect(links).toHaveClass('bg-shell-status-track');
    expect(nodes).toHaveTextContent('42');
    expect(links).toHaveTextContent('7');
    for (const id of [
      'graph-sidebar-stat-nodes-value',
      'graph-sidebar-stat-links-value',
    ]) {
      expect(screen.getByTestId(id)).toHaveClass(
        'text-shell-nav-fg',
        'dark:text-shell-accent-orange'
      );
    }
  });

  it('are a group named by the visible "Network Statistics" label', () => {
    renderRail();

    expect(screen.getByRole('group', { name: 'Network Statistics' })).toBe(
      screen.getByTestId('graph-sidebar-stats')
    );
  });

  it('re-render after setGraphStats', () => {
    renderRail();

    act(() =>
      useUIStore.getState().setGraphStats({ nodeCount: 5, edgeCount: 3 })
    );

    expect(
      screen.getByTestId('graph-sidebar-stat-nodes-value')
    ).toHaveTextContent('5');
    expect(
      screen.getByTestId('graph-sidebar-stat-links-value')
    ).toHaveTextContent('3');
  });

  it('are hidden on the rail (labels visible only)', () => {
    renderRail();

    expect(screen.getByTestId('graph-sidebar-stats')).toHaveClass(
      'group-data-[state=rail]/sidebar:hidden'
    );
  });
});

describe('legacy aliases', () => {
  it.each<[SidebarMode, string, string]>([
    ['rail', 'graph-sidebar-collapsed', 'graph-sidebar-expanded'],
    ['pinned', 'graph-sidebar-expanded', 'graph-sidebar-collapsed'],
  ])('%s: %s is the hidden inert first child', (sidebarMode, alias, other) => {
    useUIStore.setState({ sidebarMode });
    renderRail();

    const legacy = screen.getByTestId(alias);
    expect(screen.getByTestId('graph-rail').firstElementChild).toBe(legacy);
    expect(legacy).toHaveAttribute('hidden');
    expect(legacy).toHaveAttribute('inert');
    expect(screen.queryByTestId(other)).toBeNull();
  });
});
