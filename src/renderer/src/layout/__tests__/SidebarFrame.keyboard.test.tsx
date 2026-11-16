// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.4 — badge names and keyboard navigation in the rail, on the frame
 * with the shell's rail boundary inside it, as `AppShell` composes them:
 *
 * - the Classic nav is one Tab stop (roving tabindex: the `aria-current`
 *   item, else Dashboard), entered from outside and left for content by Tab;
 * - ↑ / ↓ across groups and the footer (no wrap), Home / End, Space on a
 *   link, prevented events ignored;
 * - the Duplicates row's accessible name carries the real count, the visual
 *   badge is `aria-hidden`;
 * - Graph mode has no `data-rail-item`.
 *
 * The uiStore, router, i18n test resources, frame, groups and items are
 * real; the data hooks and the footer widgets are stubbed.
 */
import React, { lazy } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { TooltipProvider } from '../../ui/Tooltip';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

const { duplicates } = vi.hoisted(() => ({
  duplicates: { count: 0, isLoading: false },
}));

vi.mock('../../hooks/domain/useDuplicateCount', () => ({
  useDuplicateCount: () => ({ ...duplicates, refresh: vi.fn() }),
}));
vi.mock('../../hooks/activity/useActivityCenter', () => ({
  useActivityCenter: () => ({
    activities: [],
    activeCount: 0,
    cancelActivity: vi.fn(),
    retryActivity: vi.fn(),
    dismissActivity: vi.fn(),
    getStageTimestamps: vi.fn(() => []),
  }),
}));
vi.mock('../../components/OfflineIndicator', () => ({
  OfflineIndicator: () => <span data-testid="offline-stub">offline</span>,
}));
vi.mock('../../components/activity/ActivitySection', () => ({
  ActivitySection: () => <div data-testid="activity-section" />,
}));

import { SidebarFrame } from '../../components/sidebar/SidebarFrame';
import { syncRailTabStops } from '../../components/sidebar/useRailRovingFocus';
import { RailBoundary } from '../RailBoundary';
import { ClassicRail } from '../ClassicRail';
import type { RailRegistry } from '../railRegistry';
import { useUIStore } from '../../stores/uiStore';
import type { SidebarMode } from '../../stores/uiStore';
import { resetShellState } from '../../../../../tests/unit/renderer/components/helpers/shellStore';

const GraphRailStub: React.FC = () => (
  <div data-testid="graph-rail-stub">
    <div role="radiogroup" aria-label="graph views">
      <button type="button" role="radio" aria-checked="true">
        one
      </button>
    </div>
  </div>
);

const registry: RailRegistry = {
  classic: ClassicRail,
  graph: async () => ({ default: GraphRailStub }),
};

const LocationProbe: React.FC = () => {
  const { pathname } = useLocation();
  return <div data-testid="location" data-pathname={pathname} />;
};

const frameTree = (pathname = '/contacts', rails: RailRegistry = registry) => (
  <MemoryRouter initialEntries={[pathname]}>
    <button type="button" data-testid="top-bar">
      top bar
    </button>
    <SidebarFrame>
      <RailBoundary registry={rails} />
    </SidebarFrame>
    <Routes>
      <Route path="*" element={<LocationProbe />} />
    </Routes>
    <button type="button" data-testid="content">
      content
    </button>
  </MemoryRouter>
);

const renderFrame = (pathname = '/contacts', rails: RailRegistry = registry) =>
  // The frame's pin (Story 87.8) has a tooltip; AppShell provides this.
  render(frameTree(pathname, rails), { wrapper: TooltipProvider });

const ORDER = [
  'dashboard',
  'contacts',
  'companies',
  'tasks',
  'network',
  'duplicates',
  'suggestions',
  'recheck-queue',
  'bookmarks',
  'settings',
];

const navLink = (segment: string) =>
  screen.getByTestId(`sidebar-nav-link-${segment}`);
const railItems = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-rail-item]'));
const tabStops = () => railItems().filter((item) => item.tabIndex === 0);
const focused = () => document.activeElement;

beforeEach(() => {
  duplicates.count = 0;
  duplicates.isLoading = false;
  resetShellState();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('data-rail-item', () => {
  it('marks every Classic nav row and footer Settings, in DOM order, and nothing else', () => {
    renderFrame();

    expect(
      railItems().map((item) =>
        item.getAttribute('data-testid')?.replace('sidebar-nav-link-', '')
      )
    ).toEqual(ORDER);
  });

  it('is absent in Graph mode, where no tabindex is written into the radiogroup', async () => {
    renderFrame();

    act(() => useUIStore.setState({ viewMode: 'graph' }));
    await screen.findByTestId('graph-rail-stub');

    expect(railItems()).toHaveLength(0);
    expect(screen.getByRole('radio')).not.toHaveAttribute('tabindex');
  });
});

describe.each<SidebarMode>(['rail', 'pinned'])(
  'the roving tab stop (%s)',
  (sidebarMode) => {
    beforeEach(() => useUIStore.setState({ sidebarMode }));

    it('is the aria-current item: only Companies has tabIndex 0 on /companies', () => {
      renderFrame('/companies');

      expect(tabStops()).toEqual([navLink('companies')]);
      for (const item of railItems()) {
        if (item !== navLink('companies')) expect(item.tabIndex).toBe(-1);
      }
    });

    it('falls back to Dashboard on a route with no nav item', () => {
      renderFrame('/no-such-page');

      expect(tabStops()).toEqual([navLink('dashboard')]);
    });

    it('is Settings on /settings', () => {
      renderFrame('/settings');

      expect(tabStops()).toEqual([navLink('settings')]);
    });
  }
);

describe('recomputing the tab stop', () => {
  it('sets it once Classic content mounts after a Suspense boundary', async () => {
    let resolveRail: (module: { default: React.ComponentType }) => void = () =>
      undefined;
    const LazyClassic = lazy(
      () =>
        new Promise<{ default: React.ComponentType }>((resolve) => {
          resolveRail = resolve;
        })
    );
    const lazyRegistry: RailRegistry = {
      classic: () => <LazyClassic />,
      graph: registry.graph,
    };
    renderFrame('/companies', lazyRegistry);

    // Only footer Settings exists while the content is suspended.
    expect(screen.queryByTestId('sidebar-groups')).not.toBeInTheDocument();
    expect(tabStops()).toEqual([navLink('settings')]);

    await act(async () => resolveRail({ default: ClassicRail }));
    await screen.findByTestId('sidebar-groups');
    await act(async () => undefined);

    expect(tabStops()).toEqual([navLink('companies')]);
    expect(navLink('settings').tabIndex).toBe(-1);
  });

  it('sets it again on the return from Graph mode', async () => {
    renderFrame('/companies');
    act(() => useUIStore.setState({ viewMode: 'graph' }));
    await screen.findByTestId('graph-rail-stub');
    expect(railItems()).toHaveLength(0);

    act(() => useUIStore.setState({ viewMode: 'classic' }));
    await screen.findByTestId('sidebar-groups');
    await act(async () => undefined);

    expect(tabStops()).toEqual([navLink('companies')]);
    expect(railItems()).toHaveLength(ORDER.length);
  });
});

describe('Tab into and out of the nav', () => {
  it('lands one Tab stop on the current item, and the next Tab leaves for content', async () => {
    const user = userEvent.setup();
    useUIStore.setState({ sidebarMode: 'pinned' });
    renderFrame('/companies');
    screen.getByTestId('top-bar').focus();

    // Expanded, the pin is the stop before the nav (Story 87.8).
    await user.tab();
    expect(focused()).toBe(screen.getByTestId('sidebar-pin'));
    await user.tab();
    expect(focused()).toBe(navLink('companies'));

    await user.tab();
    expect(focused()).toBe(screen.getByTestId('content'));
  });

  it('on the rail the hidden pin is no Tab stop', async () => {
    const user = userEvent.setup();
    useUIStore.setState({ sidebarMode: 'rail' });
    renderFrame('/companies');
    screen.getByTestId('top-bar').focus();

    await user.tab();
    expect(focused()).toBe(navLink('companies'));

    await user.tab();
    expect(focused()).toBe(screen.getByTestId('content'));
  });

  it('follows aria-current after a navigation', async () => {
    const user = userEvent.setup();
    renderFrame('/contacts');

    await user.click(navLink('bookmarks'));
    // The observer runs as a microtask after the aria-current change.
    await act(async () => undefined);

    expect(tabStops()).toEqual([navLink('bookmarks')]);
  });
});

describe('arrow, Home and End keys', () => {
  const press = (key: string, target = focused() as HTMLElement) =>
    fireEvent.keyDown(target, { key });

  it.each([
    ['network', 'ArrowDown', 'duplicates'],
    ['bookmarks', 'ArrowDown', 'settings'],
    ['duplicates', 'ArrowUp', 'network'],
    ['settings', 'ArrowUp', 'bookmarks'],
    ['settings', 'ArrowDown', 'settings'],
    ['dashboard', 'ArrowUp', 'dashboard'],
    ['companies', 'Home', 'dashboard'],
    ['companies', 'End', 'settings'],
  ])('from %s, %s focuses %s', (from, key, to) => {
    renderFrame('/contacts');
    navLink(from).focus();

    press(key);

    expect(focused()).toBe(navLink(to));
  });

  it('prevents the default of the keys it handles', () => {
    renderFrame('/contacts');
    navLink('contacts').focus();

    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
      });
      (focused() as HTMLElement).dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
  });

  it('moving focus leaves the tab stop on the current item', () => {
    renderFrame('/contacts');
    navLink('contacts').focus();

    press('ArrowDown');
    press('ArrowDown');

    expect(focused()).toBe(navLink('tasks'));
    expect(tabStops()).toEqual([navLink('contacts')]);
  });

  it('ignores an arrow keydown that is already defaultPrevented', () => {
    renderFrame('/contacts');
    const contacts = navLink('contacts');
    contacts.addEventListener('keydown', (event) => event.preventDefault());
    contacts.focus();

    press('ArrowDown');

    expect(focused()).toBe(contacts);
  });

  it('ignores keys with a modifier and keys on anything but a rail item', () => {
    renderFrame('/contacts');
    navLink('contacts').focus();

    fireEvent.keyDown(navLink('contacts'), { key: 'ArrowDown', metaKey: true });
    expect(focused()).toBe(navLink('contacts'));

    fireEvent.keyDown(screen.getByTestId('sidebar-brand'), { key: 'End' });
    expect(focused()).toBe(navLink('contacts'));
  });

  it('ignores other keys', () => {
    renderFrame('/contacts');
    navLink('contacts').focus();

    press('a');

    expect(focused()).toBe(navLink('contacts'));
  });
});

describe('activation', () => {
  it('Space on a link navigates and focus stays on it', () => {
    renderFrame('/companies');
    const contacts = navLink('contacts');
    contacts.focus();

    const event = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      contacts.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByTestId('location')).toHaveAttribute(
      'data-pathname',
      '/contacts'
    );
    expect(focused()).toBe(contacts);
  });

  it('a held Space (auto-repeat keydowns) clicks the link once', () => {
    renderFrame('/companies');
    const contacts = navLink('contacts');
    contacts.focus();
    const click = vi.spyOn(contacts, 'click');

    const repeats = [false, true, true].map((repeat) => {
      const event = new KeyboardEvent('keydown', {
        key: ' ',
        repeat,
        bubbles: true,
        cancelable: true,
      });
      act(() => {
        contacts.dispatchEvent(event);
      });
      return event.defaultPrevented;
    });

    expect(click).toHaveBeenCalledTimes(1);
    expect(repeats).toEqual([true, true, true]);
  });

  it('Space on a button is left to native activation', () => {
    renderFrame('/companies');
    const settings = navLink('settings');
    settings.focus();
    const click = vi.spyOn(settings, 'click');

    const event = new KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true,
    });
    settings.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(click).not.toHaveBeenCalled();
  });

  it('Enter is left to native activation', () => {
    renderFrame('/companies');
    navLink('contacts').focus();

    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    navLink('contacts').dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });
});

describe('the Duplicates accessible name', () => {
  it.each<[string, number, boolean, string]>([
    ['3', 3, false, 'Duplicates, 3 pending'],
    ['120 (the real count, not 99+)', 120, false, 'Duplicates, 120 pending'],
    ['0', 0, false, 'Duplicates'],
    ['loading', 7, true, 'Duplicates'],
  ])('count %s → "%s"', (_case, count, isLoading, name) => {
    duplicates.count = count;
    duplicates.isLoading = isLoading;
    renderFrame();

    expect(navLink('duplicates')).toHaveAccessibleName(name);
    expect(navLink('duplicates')).toHaveAttribute('aria-label', name);
  });

  it.each<SidebarMode>(['rail', 'pinned'])(
    'names the row with the real count and hides the visual badge (%s)',
    (sidebarMode) => {
      useUIStore.setState({ sidebarMode });
      duplicates.count = 120;
      renderFrame();

      expect(screen.getByTestId('sidebar')).toHaveAttribute(
        'data-state',
        sidebarMode
      );
      expect(navLink('duplicates')).toHaveAccessibleName(
        'Duplicates, 120 pending'
      );
      expect(
        screen.getByTestId('sidebar-nav-badge-duplicates')
      ).toHaveAttribute('aria-hidden', 'true');
    }
  );

  it('unbadged rows keep their bare label', () => {
    duplicates.count = 3;
    renderFrame();

    expect(navLink('contacts')).toHaveAttribute('aria-label', 'Contacts');
    expect(navLink('settings')).toHaveAttribute('aria-label', 'Settings');
  });

  it('a count change renames the same row in place, without a live region', () => {
    duplicates.count = 3;
    const { rerender } = renderFrame();
    const row = navLink('duplicates');
    duplicates.count = 4;
    rerender(frameTree());

    expect(navLink('duplicates')).toBe(row);
    expect(row).toHaveAccessibleName('Duplicates, 4 pending');
    expect(document.querySelector('[aria-live]')).toBeNull();
  });
});

describe('syncRailTabStops', () => {
  it('does nothing without rail items', () => {
    const root = document.createElement('div');
    root.innerHTML = '<button type="button">x</button>';

    syncRailTabStops(root);

    expect(root.querySelector('button')).not.toHaveAttribute('tabindex');
  });

  it('skips items inside a radiogroup', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<a data-rail-item href="#a">a</a><div role="radiogroup"><button data-rail-item type="button">r</button></div>';

    syncRailTabStops(root);

    expect(root.querySelector('a')?.tabIndex).toBe(0);
    expect(root.querySelector('button')).not.toHaveAttribute('tabindex');
  });
});

describe('Graph mode keyboard (Story 87.10)', () => {
  const graphRegistry: RailRegistry = {
    classic: ClassicRail,
    graph: () => import('../../graph-mode/GraphRail'),
  };
  const radio = (mode: string) =>
    screen.getByTestId(`graph-sidebar-viewmode-${mode}`);

  const renderGraph = async () => {
    useUIStore.setState({ sidebarMode: 'pinned', viewMode: 'graph' });
    renderFrame('/contacts', graphRegistry);
    await screen.findByRole('radiogroup');
    await act(async () => undefined);
  };

  it('Tab: pin → radiogroup (one stop) → Settings → content, and Shift+Tab back', async () => {
    const user = userEvent.setup();
    await renderGraph();
    screen.getByTestId('top-bar').focus();

    const forward = [
      screen.getByTestId('sidebar-pin'),
      radio('workRelationships'),
      navLink('settings'),
      screen.getByTestId('content'),
    ];
    for (const stop of forward) {
      await user.tab();
      expect(focused()).toBe(stop);
    }
    for (const stop of [...forward].reverse().slice(1)) {
      await user.tab({ shift: true });
      expect(focused()).toBe(stop);
    }
    await user.tab({ shift: true });
    expect(focused()).toBe(screen.getByTestId('top-bar'));
  });

  it('Home / End stay inside the radios and never reach Dashboard or Settings', async () => {
    await renderGraph();
    radio('workRelationships').focus();

    fireEvent.keyDown(focused() as HTMLElement, { key: 'End' });
    expect(focused()).toBe(radio('tagLinked'));
    fireEvent.keyDown(focused() as HTMLElement, { key: 'End' });
    expect(focused()).toBe(radio('tagLinked'));
    fireEvent.keyDown(focused() as HTMLElement, { key: 'Home' });
    expect(focused()).toBe(radio('workRelationships'));
    fireEvent.keyDown(focused() as HTMLElement, { key: 'ArrowUp' });
    expect(focused()).toBe(radio('workRelationships'));
    expect(screen.queryByTestId('sidebar-nav-link-dashboard')).toBeNull();
  });

  it('has no rail items and the frame writes no tabindex into the radiogroup', async () => {
    await renderGraph();

    expect(railItems()).toHaveLength(0);
    expect(document.querySelector('[aria-current]')).toBeNull();
    expect(radio('workRelationships').tabIndex).toBe(0);
    expect(radio('tagLinked').tabIndex).toBe(-1);
    syncRailTabStops(screen.getByTestId('sidebar'));
    expect(radio('tagLinked').tabIndex).toBe(-1);
  });
});

describe('Graph mode and back (Story 87.10)', () => {
  const graphRegistry: RailRegistry = {
    classic: ClassicRail,
    graph: () => import('../../graph-mode/GraphRail'),
  };
  const radio = (mode: string) =>
    screen.getByTestId(`graph-sidebar-viewmode-${mode}`);

  it('Graph → Classic restores one Classic Tab stop, with Settings back at -1', async () => {
    renderFrame('/companies', graphRegistry);
    act(() => useUIStore.setState({ viewMode: 'graph' }));
    await screen.findByRole('radiogroup');
    await act(async () => undefined);
    expect(navLink('settings').tabIndex).toBe(0);
    expect(navLink('settings')).not.toHaveAttribute('data-rail-item');

    act(() => useUIStore.setState({ viewMode: 'classic' }));
    await screen.findByTestId('sidebar-groups');
    await act(async () => undefined);

    expect(tabStops()).toEqual([navLink('companies')]);
    expect(navLink('settings')).toHaveAttribute('data-rail-item');
    expect(navLink('settings').tabIndex).toBe(-1);
  });

  it('a collapse with focus on the pin hands focus to the checked radio', async () => {
    useUIStore.setState({ sidebarMode: 'rail', hoverExpanded: true });
    useUIStore.getState().setGraphViewMode('tagLinked');
    renderFrame('/contacts', graphRegistry);
    act(() => useUIStore.setState({ viewMode: 'graph' }));
    await screen.findByRole('radiogroup');
    await act(async () => undefined);
    act(() => screen.getByTestId('sidebar-pin').focus());
    expect(focused()).toBe(screen.getByTestId('sidebar-pin'));

    act(() => useUIStore.setState({ hoverExpanded: false }));

    expect(screen.getByTestId('sidebar')).toHaveAttribute('data-state', 'rail');
    expect(focused()).toBe(radio('tagLinked'));
  });

  it('with the Graph rail content not loaded, a collapse from the pin focuses Settings', async () => {
    const pendingRegistry: RailRegistry = {
      classic: ClassicRail,
      graph: () => new Promise(() => undefined),
    };
    useUIStore.setState({ sidebarMode: 'rail', hoverExpanded: true });
    renderFrame('/contacts', pendingRegistry);
    act(() => useUIStore.setState({ viewMode: 'graph' }));
    await act(async () => undefined);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    act(() => screen.getByTestId('sidebar-pin').focus());

    act(() => useUIStore.setState({ hoverExpanded: false }));

    expect(focused()).toBe(navLink('settings'));
  });
});
