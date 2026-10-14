// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * SlotBoundary (Stories 86.3, 86.7; AD-110): Suspense with a slot-filling
 * spinner, plus an error boundary whose fallback offers Go home through
 * `navigateClassic('/')` — and, in Graph mode, Back to Classic through
 * `navigateClassic()`. The error clears on every navigation (a new
 * `location.key`, including a same-path one) and on a view-mode change; a
 * page that did not fail is never remounted. Errors are logged through the
 * safe-context helper, and `throw null` still shows the fallback.
 *
 * The slot registers the router the way `AppRoutes` does, so the real
 * store's `navigateClassic` navigates.
 */
import React, { lazy, useEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import {
  MemoryRouter,
  Routes,
  Route,
  Link,
  Outlet,
  useLocation,
  useParams,
} from 'react-router-dom';
import '@testing-library/jest-dom';

import { SlotBoundary } from '../SlotBoundary';
import { useClassicRouterRegistration } from '../useClassicRouterRegistration';
import { useUIStore } from '../../stores/uiStore';
import { logger } from '../../utils/logger';
import {
  resetShellState,
  spyOnNavigateClassic,
} from '../../../../../tests/unit/renderer/components/helpers/shellStore';

const failing = { ids: new Set<string>(), throwNull: false, graph: false };
const mounts = { count: 0 };

/** Throws while its `:id` (or `home` on `/`) is in `failing.ids`. */
const Page: React.FC = () => {
  const { id = 'home' } = useParams();
  useEffect(() => {
    mounts.count += 1;
  }, []);
  if (failing.ids.has(id)) {
    // A falsy thrown value is a case under test.
    if (failing.throwNull) throw null;
    throw new Error(`page ${id} exploded`);
  }
  return <div data-testid="page" data-id={id} />;
};

const PendingPage = lazy(
  () => new Promise<{ default: React.FC }>(() => undefined)
);

/** Throws in Graph mode while `failing.graph` is set. */
const GraphContent: React.FC = () => {
  if (failing.graph) throw new Error('graph content exploded');
  return <div data-testid="graph-content" />;
};

/** The routed page, or the Graph content — the slot's view-mode branch. */
const SlotContent: React.FC = () =>
  useUIStore((state) => state.viewMode) === 'graph' ? (
    <GraphContent />
  ) : (
    <Outlet />
  );

/** The slot as the shell renders it: the boundary around the content. */
const Slot: React.FC = () => {
  useClassicRouterRegistration();
  const { pathname } = useLocation();
  return (
    <>
      <span data-testid="pathname" data-pathname={pathname} />
      <nav>
        <Link to="/" data-testid="to-home">
          home
        </Link>
        <Link to="/items/1" data-testid="to-item-1">
          item 1
        </Link>
        <Link to="/items/2" data-testid="to-item-2">
          item 2
        </Link>
      </nav>
      <SlotBoundary>
        <SlotContent />
      </SlotBoundary>
    </>
  );
};

const renderSlot = (initialPath: string) =>
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route element={<Slot />}>
          <Route path="/" element={<Page />} />
          <Route path="/items/:id" element={<Page />} />
          <Route path="/pending" element={<PendingPage />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

describe('SlotBoundary', () => {
  beforeEach(() => {
    failing.ids = new Set();
    failing.throwNull = false;
    failing.graph = false;
    mounts.count = 0;
    resetShellState();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(logger.error).mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('shows a slot-filling spinner while a lazy page loads', () => {
    renderSlot('/pending');

    expect(screen.getByTestId('shell-slot-loading')).toHaveClass('h-full');
  });

  it('renders a slot-filling fallback with Go home when a page throws', () => {
    failing.ids.add('1');
    renderSlot('/items/1');

    const fallback = screen.getByRole('alert');
    expect(fallback).toHaveAttribute('data-testid', 'shell-slot-error');
    expect(fallback).toHaveClass('h-full');
    expect(screen.getByTestId('shell-slot-go-home')).toBeInTheDocument();
    // Logged through getSafeErrorContext (no raw error string or stack).
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'Shell slot error',
      expect.objectContaining({ errorType: 'Error', hash: expect.any(String) })
    );
    const [, context] = vi.mocked(logger.error).mock.calls[0]!;
    expect(context).not.toHaveProperty('error');
    expect(context).not.toHaveProperty('componentStack');
  });

  it('shows the fallback for a falsy thrown value (throw null)', () => {
    failing.ids.add('1');
    failing.throwNull = true;
    renderSlot('/items/1');

    expect(screen.getByTestId('shell-slot-error')).toBeInTheDocument();
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'Shell slot error',
      expect.objectContaining({ errorType: 'Error' })
    );
  });

  it('offers no Back to Classic in Classic mode, and names the page', () => {
    failing.ids.add('1');
    renderSlot('/items/1');

    // The test i18n resources have no `errors.pageNotFound`: i18next shows the key.
    expect(screen.getByTestId('shell-slot-error')).toHaveTextContent(
      'errors.pageNotFound'
    );
    expect(screen.getByTestId('shell-slot-error')).not.toHaveTextContent(
      'The graph could not be loaded.'
    );
    expect(screen.getByTestId('shell-slot-go-home')).toBeInTheDocument();
    expect(
      screen.queryByTestId('shell-slot-back-to-classic')
    ).not.toBeInTheDocument();
  });

  it('Go home navigates through the router to /, not window.location.href', () => {
    failing.ids.add('1');
    const hrefBefore = window.location.href;
    renderSlot('/items/1');

    fireEvent.click(screen.getByTestId('shell-slot-go-home'));

    expect(screen.getByTestId('page')).toHaveAttribute('data-id', 'home');
    expect(window.location.href).toBe(hrefBefore);
  });

  it('Go home on / clears the error, though the pathname does not change', () => {
    failing.ids.add('home');
    renderSlot('/');
    expect(screen.getByTestId('shell-slot-error')).toBeInTheDocument();

    failing.ids.delete('home');
    fireEvent.click(screen.getByTestId('shell-slot-go-home'));

    expect(screen.getByTestId('page')).toHaveAttribute('data-id', 'home');
  });

  it('clears the error when the pathname changes', () => {
    failing.ids.add('1');
    renderSlot('/items/1');
    expect(screen.getByTestId('shell-slot-error')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('to-item-2'));

    expect(screen.getByTestId('page')).toHaveAttribute('data-id', '2');
    expect(screen.queryByTestId('shell-slot-error')).not.toBeInTheDocument();
  });

  it('clears the error on a same-path navigation (re-clicking the current page)', () => {
    failing.ids.add('1');
    renderSlot('/items/1');
    expect(screen.getByTestId('shell-slot-error')).toBeInTheDocument();

    failing.ids.delete('1');
    fireEvent.click(screen.getByTestId('to-item-1'));

    expect(screen.getByTestId('page')).toHaveAttribute('data-id', '1');
  });

  it('keeps, and logs once, an error thrown by the page the user navigated to', () => {
    failing.ids.add('2');
    renderSlot('/items/1');

    fireEvent.click(screen.getByTestId('to-item-2'));

    expect(screen.getByTestId('shell-slot-error')).toBeInTheDocument();
    expect(vi.mocked(logger.error)).toHaveBeenCalledTimes(1);
  });

  it('does not remount a healthy page when the pathname changes', () => {
    renderSlot('/items/1');
    expect(screen.getByTestId('page')).toHaveAttribute('data-id', '1');

    fireEvent.click(screen.getByTestId('to-item-2'));

    expect(screen.getByTestId('page')).toHaveAttribute('data-id', '2');
    expect(mounts.count).toBe(1);
  });

  describe('in Graph mode', () => {
    let navigateClassicSpy: ReturnType<typeof spyOnNavigateClassic>;

    beforeEach(() => {
      failing.graph = true;
      useUIStore.setState({ viewMode: 'graph' });
      navigateClassicSpy = spyOnNavigateClassic({ callThrough: true });
    });

    it('offers Go home and Back to Classic for an error in the slot, naming the graph, not a page', () => {
      renderSlot('/items/1');

      const fallback = screen.getByTestId('shell-slot-error');
      expect(fallback).toHaveTextContent('The graph could not be loaded.');
      expect(fallback).not.toHaveTextContent('errors.pageNotFound');
      expect(screen.getByTestId('shell-slot-go-home')).toBeInTheDocument();
      expect(
        screen.getByTestId('shell-slot-back-to-classic')
      ).toHaveTextContent('Back to Classic');
    });

    it('Go home leaves Graph mode for / through navigateClassic("/")', () => {
      renderSlot('/items/1');

      fireEvent.click(screen.getByTestId('shell-slot-go-home'));

      expect(navigateClassicSpy).toHaveBeenCalledTimes(1);
      expect(navigateClassicSpy).toHaveBeenCalledWith('/');
      expect(useUIStore.getState().viewMode).toBe('classic');
      expect(screen.getByTestId('page')).toHaveAttribute('data-id', 'home');
    });

    it('Back to Classic leaves Graph mode for the current route through navigateClassic()', () => {
      renderSlot('/items/1');

      fireEvent.click(screen.getByTestId('shell-slot-back-to-classic'));

      expect(navigateClassicSpy).toHaveBeenCalledTimes(1);
      expect(navigateClassicSpy).toHaveBeenCalledWith();
      expect(useUIStore.getState().viewMode).toBe('classic');
      expect(screen.getByTestId('page')).toHaveAttribute('data-id', '1');
      expect(screen.getByTestId('pathname')).toHaveAttribute(
        'data-pathname',
        '/items/1'
      );
    });

    it('clears the error on a view-mode change, with no navigation', () => {
      renderSlot('/items/1');
      expect(screen.getByTestId('shell-slot-error')).toBeInTheDocument();

      act(() => useUIStore.setState({ viewMode: 'classic' }));

      expect(screen.getByTestId('page')).toHaveAttribute('data-id', '1');
      expect(screen.queryByTestId('shell-slot-error')).not.toBeInTheDocument();
    });
  });
});
