// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.3 — the sidebar frame with the shell's rail boundary inside it, as
 * `AppShell` composes them: one `<aside data-testid="sidebar">` whose width
 * the frame alone sets, the brand, `<nav>` around the rail content, and the
 * footer with Settings; the Classic groups; `aria-current` from
 * `activeNavRoute` only (Dashboard on `/`); the Duplicates badge; a rail
 * content error that leaves the brand and footer; Graph mode keeping the
 * same brand, pin and footer around its own rail content (Story 87.10).
 *
 * The uiStore, router, i18n test resources, frame, groups and items are
 * real; the data hooks and the footer widgets are stubbed.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { TooltipProvider } from '../../ui/Tooltip';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

const { duplicates, activity } = vi.hoisted(() => ({
  duplicates: { count: 0, isLoading: false },
  activity: { activeCount: 0 },
}));

vi.mock('../../hooks/domain/useDuplicateCount', () => ({
  useDuplicateCount: () => ({ ...duplicates, refresh: vi.fn() }),
}));
vi.mock('../../hooks/activity/useActivityCenter', () => ({
  useActivityCenter: () => ({
    activities: [],
    activeCount: activity.activeCount,
    cancelActivity: vi.fn(),
    retryActivity: vi.fn(),
    dismissActivity: vi.fn(),
    getStageTimestamps: vi.fn(() => []),
  }),
}));
vi.mock('../../components/OfflineIndicator', () => ({
  OfflineIndicator: ({ compact }: { compact?: boolean }) => (
    <span data-testid="offline-stub" data-compact={String(Boolean(compact))}>
      offline
    </span>
  ),
}));
vi.mock('../../components/activity/ActivitySection', () => ({
  ActivitySection: ({
    onNavigate,
  }: {
    onNavigate?: (path: string) => void;
  }) => (
    <button
      type="button"
      data-testid="activity-section"
      onClick={() => onNavigate?.('/contacts')}
    >
      activity
    </button>
  ),
}));

import { SidebarFrame } from '../../components/sidebar/SidebarFrame';
import { RailBoundary } from '../RailBoundary';
import { ClassicRail } from '../ClassicRail';
import type { RailRegistry } from '../railRegistry';
import { useUIStore } from '../../stores/uiStore';
import type { SidebarMode } from '../../stores/uiStore';
import {
  resetShellState,
  spyOnNavigateClassic,
} from '../../../../../tests/unit/renderer/components/helpers/shellStore';

const rail = { failing: false };

/** The Classic rail, throwing while `rail.failing` is set. */
const ThrowingClassicRail: React.FC = () => {
  if (rail.failing) throw new Error('rail exploded');
  return <ClassicRail />;
};

const GraphRailStub: React.FC = () => <div data-testid="graph-rail-stub" />;

const registry: RailRegistry = {
  classic: ThrowingClassicRail,
  graph: async () => ({ default: GraphRailStub }),
};

const LocationProbe: React.FC = () => {
  const { pathname } = useLocation();
  return <div data-testid="location" data-pathname={pathname} />;
};

const renderFrame = (pathname = '/contacts') =>
  render(
    <MemoryRouter initialEntries={[pathname]}>
      <SidebarFrame>
        <RailBoundary registry={registry} />
      </SidebarFrame>
      <Routes>
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
    // The frame's pin (Story 87.8) has a tooltip; AppShell provides this.
    { wrapper: TooltipProvider }
  );

const sidebar = () => screen.getByTestId('sidebar');
const navLink = (segment: string) =>
  screen.getByTestId(`sidebar-nav-link-${segment}`);
const currentItems = () =>
  Array.from(document.querySelectorAll('[aria-current="page"]'));

beforeEach(() => {
  rail.failing = false;
  duplicates.count = 0;
  duplicates.isLoading = false;
  activity.activeCount = 0;
  resetShellState();
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe.each<{ sidebarMode: SidebarMode; width: string; legacy: string }>([
  { sidebarMode: 'rail', width: 'w-shell-rail-width', legacy: 'collapsed' },
  {
    sidebarMode: 'pinned',
    width: 'w-shell-pinned-width',
    legacy: 'expanded',
  },
])('the frame ($sidebarMode)', ({ sidebarMode, width, legacy }) => {
  beforeEach(() => useUIStore.setState({ sidebarMode }));

  it('is one named <aside> carrying data-state, the only width, and the legacy root id first', () => {
    renderFrame();

    const root = sidebar();
    expect(root.tagName).toBe('ASIDE');
    expect(root).toHaveAttribute('data-state', sidebarMode);
    expect(root).toHaveAccessibleName('Sidebar');
    expect(root).toHaveClass(
      width,
      'bg-shell-sidebar-bg',
      'relative',
      'after:w-px',
      'after:right-0',
      'after:bg-shell-sidebar-border',
      'rounded-b-shell-xl'
    );
    expect(root.className).not.toMatch(/shadow/);
    // The right border is an overlay strip: it takes no layout width, so
    // rail rows stay exactly 40px (64 − 2 × 12).
    expect(root.className).not.toMatch(/(^|\s)border-r(\s|$)/);
    const legacyRoot = screen.getByTestId(`sidebar-${legacy}`);
    expect(root.firstElementChild).toBe(legacyRoot);
    expect(legacyRoot).toHaveAttribute('hidden');
    expect(legacyRoot).toHaveAttribute('inert');
    // Only the frame sets a width: nothing inside it carries w-16 / w-64.
    expect(root.querySelector('.w-16, .w-64')).toBeNull();
  });

  it('renders brand → <nav> with the groups → spacer → footer with Settings', () => {
    renderFrame();

    const root = sidebar();
    const nav = screen.getByRole('navigation', { name: 'Navigation' });
    const brand = screen.getByTestId('sidebar-brand');
    const footer = screen.getByTestId('sidebar-footer');
    expect(root).toContainElement(nav);
    expect(nav).toContainElement(screen.getByTestId('sidebar-groups'));
    const children = Array.from(root.children);
    expect(children.indexOf(brand)).toBeLessThan(children.indexOf(nav));
    expect(children.indexOf(nav)).toBeLessThan(children.indexOf(footer));
    expect(within(footer).getByTestId('sidebar-nav-link-settings')).toBe(
      navLink('settings')
    );
  });

  it('gives every item its sidebar-nav-link id with the legacy id matching the state first', () => {
    renderFrame();

    for (const segment of [
      'dashboard',
      'contacts',
      'companies',
      'network',
      'duplicates',
      'suggestions',
      'recheck-queue',
      'bookmarks',
      'settings',
    ]) {
      const link = navLink(segment);
      const legacyLink = screen.getByTestId(
        `sidebar-${legacy}-content-nav-link-${segment}`
      );
      expect(link.firstElementChild).toBe(legacyLink);
      expect(legacyLink).toHaveAttribute('hidden');
      expect(legacyLink).toHaveAttribute('inert');
      expect(link).toHaveAccessibleName();
      expect(link).not.toHaveAttribute('title');
    }
  });

  it('groups VIEWS, SMART LISTS and LIBRARY as lists named by their section label', () => {
    renderFrame();

    const lists = screen.getAllByRole('list');
    for (const list of lists) {
      expect(list.tagName).toBe('UL');
    }
    const names = lists.map((list) => {
      const label = document.getElementById(
        list.getAttribute('aria-labelledby') ?? ''
      );
      return label?.textContent;
    });
    expect(names).toEqual(['Views', 'Smart Lists', 'Library']);
    const segments = lists.map((list) =>
      within(list)
        .getAllByRole('listitem')
        .map((li) =>
          li.firstElementChild
            ?.getAttribute('data-testid')
            ?.replace('sidebar-nav-link-', '')
        )
    );
    expect(segments).toEqual([
      ['dashboard', 'contacts', 'companies', 'tasks', 'network'],
      ['duplicates', 'suggestions', 'recheck-queue'],
      ['bookmarks'],
    ]);
  });
});

describe('the brand', () => {
  it('on the rail is the 34px mark: a non-interactive img named PersonalFLOW', () => {
    useUIStore.setState({ sidebarMode: 'rail' });
    renderFrame();

    const mark = screen.getByTestId('sidebar-brand-mark');
    expect(mark).toHaveAttribute('role', 'img');
    expect(mark).toHaveAccessibleName('PersonalFLOW');
    expect(mark).toHaveClass('w-[34px]', 'h-[34px]');
    expect(mark).not.toHaveAttribute('tabindex');
    expect(
      screen.queryByTestId('sidebar-brand-lockup')
    ).not.toBeInTheDocument();
  });

  it('pinned is the lockup in a 40px header row, its wordmark aria-hidden', () => {
    renderFrame();

    const lockup = screen.getByTestId('sidebar-brand-lockup');
    expect(lockup).toHaveAttribute('role', 'img');
    expect(lockup).toHaveAccessibleName('PersonalFLOW');
    expect(lockup.parentElement).toHaveClass('h-10');
    for (const word of ['Personal', 'FLOW']) {
      expect(screen.getByText(word)).toHaveAttribute('aria-hidden', 'true');
    }
    expect(screen.queryByTestId('sidebar-brand-mark')).not.toBeInTheDocument();
  });
});

describe('section labels on the rail', () => {
  it('become an aria-hidden divider (none above VIEWS) while the label text stays sr-only', () => {
    useUIStore.setState({ sidebarMode: 'rail' });
    renderFrame();

    expect(
      screen.queryByTestId('sidebar-group-divider-views')
    ).not.toBeInTheDocument();
    for (const section of ['smartLists', 'library']) {
      const divider = screen.getByTestId(`sidebar-group-divider-${section}`);
      expect(divider.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(divider).toHaveClass('h-px', 'bg-shell-sidebar-border');
    }
    expect(screen.getByText('Smart Lists')).toHaveClass(
      'group-data-[state=rail]/sidebar:sr-only'
    );
  });
});

describe('aria-current comes from activeNavRoute only', () => {
  it.each([
    ['/', 'dashboard'],
    ['/dashboard', 'dashboard'],
    ['/contacts', 'contacts'],
    ['/contacts/42', 'contacts'],
    ['/companies', 'companies'],
    ['/duplicates', 'duplicates'],
    ['/suggestions', 'suggestions'],
    ['/recheck-queue', 'recheck-queue'],
    ['/bookmarks', 'bookmarks'],
    ['/settings', 'settings'],
  ])('on %s exactly one item is current: %s', (pathname, segment) => {
    renderFrame(pathname);

    expect(currentItems()).toEqual([navLink(segment)]);
  });

  it.each([
    '/no-such-page',
    '/dev/error-boundary-test',
    '/network',
    '/merge-history',
    '/import-contacts',
  ])('on %s no item is current', (pathname) => {
    renderFrame(pathname);

    expect(currentItems()).toHaveLength(0);
  });

  it('marks the active row with the tint, the bar and a bold label', () => {
    renderFrame('/contacts');

    const active = navLink('contacts');
    expect(active).toHaveClass('bg-shell-nav-active-bg');
    expect(within(active).getByTestId('sidebar-nav-active-bar')).toHaveClass(
      'bg-shell-nav-active-bar',
      'w-shell-active-bar-width'
    );
    expect(within(active).getByText('Contacts')).toHaveClass('font-bold');
    const rest = navLink('companies');
    expect(rest).toHaveClass('hover:bg-shell-nav-hover-bg');
    expect(rest).not.toHaveClass('bg-shell-nav-active-bg');
    expect(
      within(rest).queryByTestId('sidebar-nav-active-bar')
    ).not.toBeInTheDocument();
    expect(rest.querySelector('.opacity-70')).not.toBeNull();
    expect(rest).toHaveClass(
      'focus-visible:ring-2',
      'focus-visible:ring-shell-focus-ring',
      'focus-visible:ring-offset-2'
    );
  });

  it('clicking the active item navigates to its surface root', () => {
    renderFrame('/contacts/42');
    const contacts = navLink('contacts');
    expect(contacts.tagName).toBe('A');

    fireEvent.click(contacts);

    expect(screen.getByTestId('location')).toHaveAttribute(
      'data-pathname',
      '/contacts'
    );
  });

  it('a link click navigates and moves aria-current; focus stays on the clicked item', () => {
    renderFrame('/contacts');
    const bookmarks = navLink('bookmarks');
    bookmarks.focus();
    expect(document.activeElement).toBe(bookmarks);

    fireEvent.click(bookmarks);

    expect(screen.getByTestId('location')).toHaveAttribute(
      'data-pathname',
      '/bookmarks'
    );
    expect(currentItems()).toEqual([navLink('bookmarks')]);
    expect(navLink('bookmarks')).toBe(bookmarks);
    expect(document.activeElement).toBe(bookmarks);
  });
});

describe('Network and Settings are buttons', () => {
  it('Network calls switchToGraph(), is never current, and is not a link', () => {
    const switchToGraph = vi.fn();
    useUIStore.setState({ switchToGraph });
    renderFrame('/network');

    const network = navLink('network');
    expect(network.tagName).toBe('BUTTON');
    expect(network).not.toHaveAttribute('aria-current');
    fireEvent.click(network);
    expect(switchToGraph).toHaveBeenCalledTimes(1);
  });

  it('Settings calls navigateClassic("/settings")', () => {
    const navigateClassic = spyOnNavigateClassic();
    renderFrame('/contacts');

    const settings = navLink('settings');
    expect(settings.tagName).toBe('BUTTON');
    fireEvent.click(settings);
    expect(navigateClassic).toHaveBeenCalledExactlyOnceWith('/settings');
  });
});

describe('the Duplicates badge', () => {
  const badge = () => screen.queryByTestId('sidebar-nav-badge-duplicates');

  it.each<SidebarMode>(['rail', 'pinned'])(
    'shows nothing while the count loads (%s)',
    (sidebarMode) => {
      useUIStore.setState({ sidebarMode });
      duplicates.count = 7;
      duplicates.isLoading = true;
      renderFrame();

      expect(badge()).not.toBeInTheDocument();
    }
  );

  it.each<SidebarMode>(['rail', 'pinned'])(
    'is hidden at 0 (%s)',
    (sidebarMode) => {
      useUIStore.setState({ sidebarMode });
      renderFrame();

      expect(badge()).not.toBeInTheDocument();
    }
  );

  it.each([
    [5, '5'],
    [99, '99'],
    [150, '99+'],
  ])('pinned, %i shows the %s pill', (count, text) => {
    duplicates.count = count;
    renderFrame();

    const pill = badge();
    expect(pill).toHaveAttribute('data-variant', 'pill');
    expect(pill).toHaveTextContent(text);
    expect(pill).toHaveClass(
      'bg-shell-badge-bg',
      'text-shell-badge-fg',
      'h-shell-badge-flyout-height'
    );
  });

  it.each([5, 150])(
    'on the rail, %i shows the 7px dot without a number',
    (count) => {
      useUIStore.setState({ sidebarMode: 'rail' });
      duplicates.count = count;
      renderFrame();

      const dot = badge();
      expect(dot).toHaveAttribute('data-variant', 'dot');
      expect(dot).toBeEmptyDOMElement();
      expect(dot).toHaveAttribute('aria-hidden', 'true');
      expect(dot).toHaveClass(
        'bg-shell-badge-dot',
        'size-shell-badge-dot-size',
        'ring-shell-sidebar-bg'
      );
    }
  );

  it('on the rail, the dot of the active item is ringed in the active tint', () => {
    useUIStore.setState({ sidebarMode: 'rail' });
    duplicates.count = 3;
    renderFrame('/duplicates');

    expect(badge()).toHaveClass('ring-shell-nav-active-bg');
  });
});

describe('the footer', () => {
  it('pinned, shows the activity card, whose links go through navigateClassic', () => {
    const navigateClassic = spyOnNavigateClassic();
    renderFrame();

    fireEvent.click(screen.getByTestId('activity-section'));
    expect(navigateClassic).toHaveBeenCalledExactlyOnceWith('/contacts');
    expect(
      screen.queryByTestId('sidebar-activity-dot')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('offline-stub')).toHaveAttribute(
      'data-compact',
      'false'
    );
  });

  it('on the rail, shows a dot while activities run, and no card', () => {
    useUIStore.setState({ sidebarMode: 'rail' });
    activity.activeCount = 2;
    renderFrame();

    expect(screen.getByTestId('sidebar-activity-dot')).toHaveAttribute(
      'role',
      'img'
    );
    expect(screen.queryByTestId('activity-section')).not.toBeInTheDocument();
    expect(screen.getByTestId('offline-stub')).toHaveAttribute(
      'data-compact',
      'true'
    );
  });

  it('on the rail, shows no dot while nothing runs', () => {
    useUIStore.setState({ sidebarMode: 'rail' });
    renderFrame();

    expect(
      screen.queryByTestId('sidebar-activity-dot')
    ).not.toBeInTheDocument();
  });
});

describe('a rail content error', () => {
  it('renders the fallback inside <nav>; the brand mark and footer Settings stay', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    useUIStore.setState({ sidebarMode: 'rail' });
    rail.failing = true;
    renderFrame();

    const fallback = screen.getByTestId('shell-rail-error');
    expect(screen.getByRole('navigation')).toContainElement(fallback);
    expect(fallback).toHaveClass('w-full', 'h-full');
    expect(fallback.className).not.toMatch(/\bw-(16|64)\b|bg-sidebar/);
    expect(screen.getByTestId('sidebar-brand-mark')).toBeInTheDocument();
    expect(navLink('settings')).toBeInTheDocument();
    expect(screen.queryByTestId('sidebar-groups')).not.toBeInTheDocument();

    rail.failing = false;
    fireEvent.click(screen.getByTestId('shell-rail-retry'));
    expect(screen.getByTestId('sidebar-groups')).toBeInTheDocument();
  });
});

describe('a mode switch', () => {
  it('keeps the same <aside> and box, with the same brand, pin and footer in Graph mode', async () => {
    useUIStore.setState({ sidebarMode: 'pinned' });
    renderFrame();
    const root = sidebar();
    const brand = screen.getByTestId('sidebar-brand');
    const pin = screen.getByTestId('sidebar-pin');
    const footer = screen.getByTestId('sidebar-footer');
    const classicClass = root.className;

    act(() => useUIStore.setState({ viewMode: 'graph' }));

    const graphRail = await screen.findByTestId('graph-rail-stub');
    // 0px: the same element with the same width / position classes.
    expect(sidebar()).toBe(root);
    expect(root.className).toBe(classicClass);
    expect(screen.getByRole('navigation')).toContainElement(graphRail);
    expect(screen.getByTestId('sidebar-brand')).toBe(brand);
    expect(screen.getByTestId('sidebar-pin')).toBe(pin);
    expect(screen.getByTestId('sidebar-footer')).toBe(footer);
    expect(screen.getByTestId('sidebar-brand-lockup')).toBeInTheDocument();
    // The frame's legacy root ids are Classic-only.
    expect(screen.queryByTestId('sidebar-expanded')).not.toBeInTheDocument();
    expect(root).toHaveAttribute('data-state', 'pinned');

    act(() => useUIStore.setState({ sidebarMode: 'rail' }));
    expect(sidebar()).toBe(root);
    expect(root).toHaveClass('w-shell-rail-width');
    expect(screen.getByTestId('sidebar-brand-mark')).toBeInTheDocument();
    expect(screen.queryByTestId('sidebar-collapsed')).not.toBeInTheDocument();

    act(() => useUIStore.setState({ viewMode: 'classic' }));
    expect(sidebar()).toBe(root);
    expect(screen.getByTestId('sidebar-collapsed')).toBeInTheDocument();
  });
});

describe('footer Settings per mode', () => {
  it.each(['classic', 'graph'] as const)(
    'is a button calling navigateClassic("/settings") in %s mode',
    async (viewMode) => {
      const navigateClassic = spyOnNavigateClassic();
      renderFrame();
      act(() => useUIStore.setState({ viewMode }));
      if (viewMode === 'graph') await screen.findByTestId('graph-rail-stub');

      const settings = navLink('settings');
      expect(settings.tagName).toBe('BUTTON');
      expect(settings).not.toHaveAttribute('href');
      fireEvent.click(settings);

      expect(navigateClassic).toHaveBeenCalledWith('/settings');
    }
  );

  it('in Graph mode leaves the rail set, is a Tab stop and has the legacy alias first', async () => {
    renderFrame('/settings');
    expect(navLink('settings')).toHaveAttribute('data-rail-item');
    expect(navLink('settings')).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByTestId('graph-sidebar-settings')).toBeNull();

    act(() => useUIStore.setState({ viewMode: 'graph' }));
    await screen.findByTestId('graph-rail-stub');

    const settings = navLink('settings');
    expect(settings).not.toHaveAttribute('data-rail-item');
    expect(settings).not.toHaveAttribute('aria-current');
    expect(settings.tabIndex).toBe(0);
    const alias = settings.firstElementChild as HTMLElement;
    expect(alias).toHaveAttribute('data-testid', 'graph-sidebar-settings');
    expect(alias).toHaveAttribute('hidden');
    expect(alias).toHaveAttribute('inert');
    expect(document.querySelectorAll('[data-rail-item]')).toHaveLength(0);
    expect(currentItems()).toHaveLength(0);
  });
});
