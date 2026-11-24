// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * RouteErrorBoundary inside the shell (Story 86.3): the fallback fills the
 * slot (`h-full`) — or the window with `fill="screen"` on shell-less routes —
 * Go home goes to `/` in Classic mode through `navigateClassic('/')` and the
 * router `AppRoutes` registers — never `window.location.href`, and never onto
 * the graph under a stored Graph mode (Story 86.7) — and the error clears on
 * every navigation (a new
 * `location.key`, including a same-path or search-only one) — the same
 * boundary instance serves every sibling route, so without that an error
 * outlived the navigation away from the page that threw.
 *
 * DW-234: the fallback copy is translated, the raw error text and component
 * stack show in development only, and the error is logged through the
 * safe-context helper.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, Link, useParams } from 'react-router-dom';
import '@testing-library/jest-dom';

import { RouteErrorBoundary } from '../../../../src/renderer/src/components/ErrorBoundary';
import { useClassicRouterRegistration } from '../../../../src/renderer/src/layout/useClassicRouterRegistration';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import { logger } from '../../../../src/renderer/src/utils/logger';
import {
  resetShellState,
  spyOnNavigateClassic,
} from '../../renderer/components/helpers/shellStore';

/** AppRoutes' router registration, which `navigateClassic` navigates through. */
const RouterRegistration: React.FC = () => {
  useClassicRouterRegistration();
  return null;
};

const failing = { ids: new Set<string>() };

/** Throws while its `:id` is in `failing.ids`. */
const ItemPage: React.FC = () => {
  const { id = 'none' } = useParams();
  if (failing.ids.has(id)) throw new Error(`item ${id} exploded`);
  return <div data-testid="item-page" data-id={id} />;
};

const renderRoutes = (
  initialPath: string,
  props: { onNavigateHome?: () => void; fill?: 'slot' | 'screen' } = {}
) =>
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <RouterRegistration />
      <Routes>
        <Route
          path="/"
          element={
            <RouteErrorBoundary routeName="Home" {...props}>
              <ItemPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/items/:id"
          element={
            <RouteErrorBoundary routeName="Item" {...props}>
              <ItemPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/other"
          element={
            <RouteErrorBoundary routeName="Other" {...props}>
              <div data-testid="other-page" />
            </RouteErrorBoundary>
          }
        />
      </Routes>
      {/* Outside the routes, like the shell's rail */}
      <Link to="/other" data-testid="to-other">
        other
      </Link>
      <Link to="/items/ok" data-testid="to-ok-item">
        ok item
      </Link>
      <Link to="/items/bad" data-testid="to-bad-item">
        bad item
      </Link>
      <Link to="/items/bad?tab=history" data-testid="to-bad-item-search">
        bad item, history tab
      </Link>
    </MemoryRouter>
  );

describe('RouteErrorBoundary', () => {
  beforeEach(() => {
    failing.ids = new Set();
    resetShellState();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('renders a slot-filling, translated fallback', () => {
    failing.ids.add('bad');
    renderRoutes('/items/bad');

    const fallback = screen.getByTestId('route-error-fallback');
    expect(fallback).toHaveClass('h-full');
    expect(fallback.className).not.toMatch(/min-h-\[calc\(100vh/);
    expect(
      screen.getByRole('heading', { name: 'Page Error' })
    ).toBeInTheDocument();
    // Announced to screen readers.
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This page could not be loaded'
    );
    expect(fallback).toHaveTextContent('This page could not be loaded');
    expect(
      screen.getByRole('button', { name: 'Try Again' })
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go Home' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Reload App' })
    ).toBeInTheDocument();
    // The English route name stays out of the copy.
    expect(fallback).not.toHaveTextContent('Item');
  });

  it('shows no raw error text or component stack outside development (DW-234)', () => {
    failing.ids.add('bad');
    renderRoutes('/items/bad');

    const fallback = screen.getByTestId('route-error-fallback');
    expect(fallback).not.toHaveTextContent('item bad exploded');
    expect(screen.queryByTestId('route-error-details')).not.toBeInTheDocument();
    expect(screen.queryByTestId('route-error-stack')).not.toBeInTheDocument();
  });

  it('adds the error details and the component stack in development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    try {
      failing.ids.add('bad');
      renderRoutes('/items/bad');

      expect(screen.getByTestId('route-error-details')).toHaveTextContent(
        'Full Error Details (Development Only)'
      );
      expect(screen.getByTestId('route-error-details')).toHaveTextContent(
        'item bad exploded'
      );
      expect(screen.getByTestId('route-error-stack')).toHaveTextContent(
        'Component Stack (Development Only)'
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('logs the error through the safe context, with the route name in the log only', () => {
    failing.ids.add('bad');
    vi.mocked(logger.error).mockClear();
    renderRoutes('/items/bad');

    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'Route error in Item',
      expect.objectContaining({
        errorType: 'Error',
        hash: expect.any(String),
        routeName: 'Item',
      })
    );
    const [, context] = vi.mocked(logger.error).mock.calls[0];
    expect(context).not.toHaveProperty('error');
    expect(context).not.toHaveProperty('componentStack');
  });

  it('fills the window with fill="screen", for shell-less routes', () => {
    failing.ids.add('bad');
    renderRoutes('/items/bad', { fill: 'screen' });

    const fallback = screen.getByTestId('route-error-fallback');
    expect(fallback).toHaveClass('min-h-[calc(100vh-4rem)]');
    expect(fallback).not.toHaveClass('h-full');
  });

  it('Go home navigates through the router to /, not window.location.href', () => {
    failing.ids.add('bad');
    const hrefBefore = window.location.href;
    renderRoutes('/items/bad');

    fireEvent.click(screen.getByRole('button', { name: /go home/i }));

    expect(screen.getByTestId('item-page')).toHaveAttribute('data-id', 'none');
    expect(window.location.href).toBe(hrefBefore);
  });

  it('Go home under a stored Graph mode lands on / in Classic, through navigateClassic("/")', () => {
    useUIStore.setState({ viewMode: 'graph' });
    const navigateClassic = spyOnNavigateClassic({ callThrough: true });
    failing.ids.add('bad');
    renderRoutes('/items/bad', { fill: 'screen' });

    fireEvent.click(screen.getByRole('button', { name: /go home/i }));

    expect(navigateClassic).toHaveBeenCalledTimes(1);
    expect(navigateClassic).toHaveBeenCalledWith('/');
    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(screen.getByTestId('item-page')).toHaveAttribute('data-id', 'none');
  });

  it('Go home on / clears the error, though the pathname does not change', () => {
    failing.ids.add('none');
    renderRoutes('/');
    expect(screen.getByTestId('route-error-fallback')).toBeInTheDocument();

    failing.ids.delete('none');
    fireEvent.click(screen.getByRole('button', { name: /go home/i }));

    expect(screen.getByTestId('item-page')).toHaveAttribute('data-id', 'none');
  });

  it('calls onNavigateHome instead of the router when given', () => {
    failing.ids.add('bad');
    const onNavigateHome = vi.fn();
    renderRoutes('/items/bad', { onNavigateHome });

    fireEvent.click(screen.getByRole('button', { name: /go home/i }));

    expect(onNavigateHome).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('route-error-fallback')).toBeInTheDocument();
  });

  it('clears the error when the user navigates to another route', () => {
    failing.ids.add('bad');
    renderRoutes('/items/bad');
    expect(screen.getByTestId('route-error-fallback')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('to-other'));

    expect(screen.getByTestId('other-page')).toBeInTheDocument();
    expect(
      screen.queryByTestId('route-error-fallback')
    ).not.toBeInTheDocument();
  });

  it('clears the error on a param change within the same route', () => {
    failing.ids.add('bad');
    renderRoutes('/items/bad');
    expect(screen.getByTestId('route-error-fallback')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('to-ok-item'));

    expect(screen.getByTestId('item-page')).toHaveAttribute('data-id', 'ok');
  });

  it('clears the error on a same-path navigation (re-clicking the current page)', () => {
    failing.ids.add('bad');
    renderRoutes('/items/bad');
    expect(screen.getByTestId('route-error-fallback')).toBeInTheDocument();

    failing.ids.delete('bad');
    fireEvent.click(screen.getByTestId('to-bad-item'));

    expect(screen.getByTestId('item-page')).toHaveAttribute('data-id', 'bad');
  });

  it('clears the error on a search-only navigation', () => {
    failing.ids.add('bad');
    renderRoutes('/items/bad');

    failing.ids.delete('bad');
    fireEvent.click(screen.getByTestId('to-bad-item-search'));

    expect(screen.getByTestId('item-page')).toHaveAttribute('data-id', 'bad');
  });

  it('keeps, and logs once, an error thrown by the page the user navigated to', () => {
    failing.ids.add('bad');
    renderRoutes('/other');
    vi.mocked(logger.error).mockClear();

    fireEvent.click(screen.getByTestId('to-bad-item'));

    // The navigation reset runs before the new page renders, so the new
    // page's error is kept, not cleared by a second render.
    expect(screen.getByTestId('route-error-fallback')).toBeInTheDocument();
    expect(vi.mocked(logger.error)).toHaveBeenCalledTimes(1);
  });

  it('Try Again re-renders the page', () => {
    failing.ids.add('bad');
    renderRoutes('/items/bad');

    failing.ids.delete('bad');
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));

    expect(screen.getByTestId('item-page')).toHaveAttribute('data-id', 'bad');
  });
});
