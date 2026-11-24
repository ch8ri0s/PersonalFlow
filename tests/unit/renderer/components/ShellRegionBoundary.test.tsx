// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * DW-233 — `ShellRegionBoundary`, the boundary around one shell region.
 *
 * - The fallback is translated, with Retry; `fallback="none"` renders nothing.
 * - Retry remounts the region, so a region that creates its `lazy()` per
 *   mount (a generic pattern; `ShellOverlays` keeps module-level lazies)
 *   tries a failed import again.
 * - The top-bar fallback keeps the bar's height and macOS drag region.
 * - A pathname change clears the error and starts the attempt count over.
 * - The caught error is logged through the safe-context helper.
 */
import React, { Suspense, lazy, useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Link, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

import { ShellRegionBoundary } from '../../../../src/renderer/src/layout/ShellRegionBoundary';
import { logger } from '../../../../src/renderer/src/utils/logger';

const failure = { render: false };

const Region: React.FC = () => {
  // Reads the location, so a navigation renders it again.
  useLocation();
  if (failure.render) throw new Error('region exploded');
  return <div data-testid="region-content" />;
};

const renderBoundary = (
  children: React.ReactNode,
  props: { fallback?: 'message' | 'none' } = {}
) =>
  render(
    <MemoryRouter initialEntries={['/a']}>
      <ShellRegionBoundary region="side-panels" {...props}>
        {children}
      </ShellRegionBoundary>
      <Link to="/b" data-testid="to-b">
        b
      </Link>
      <Link to="/c" data-testid="to-c">
        c
      </Link>
    </MemoryRouter>
  );

describe('ShellRegionBoundary', () => {
  beforeEach(() => {
    failure.render = false;
    vi.mocked(logger.error).mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('renders its children while they work', () => {
    renderBoundary(<Region />);
    expect(screen.getByTestId('region-content')).toBeInTheDocument();
  });

  it('shows the translated fallback with Retry, and logs through the safe context', () => {
    failure.render = true;
    renderBoundary(<Region />);

    const fallback = screen.getByRole('alert');
    expect(fallback).toHaveTextContent(
      'This part of the window failed to load.'
    );
    expect(
      screen.getByRole('button', { name: 'Try Again' })
    ).toBeInTheDocument();
    expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
      'Shell side-panels error',
      expect.objectContaining({ errorType: 'Error', hash: expect.any(String) })
    );
    const [, context] = vi.mocked(logger.error).mock.calls[0];
    // The safe context, never the raw error object or its stack.
    expect(context).not.toHaveProperty('stack');
    expect(context).not.toHaveProperty('error');
  });

  it('renders nothing after an error with fallback="none"', () => {
    failure.render = true;
    const { container } = renderBoundary(<Region />, { fallback: 'none' });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(container.querySelector('[data-testid^="shell-region"]')).toBeNull();
  });

  it('Retry remounts the region once the cause is gone', () => {
    failure.render = true;
    renderBoundary(<Region />);

    failure.render = false;
    fireEvent.click(screen.getByTestId('shell-region-retry-side-panels'));

    expect(screen.getByTestId('region-content')).toBeInTheDocument();
  });

  it('Retry tries a failed lazy import again when the region creates its lazy() per mount', async () => {
    const loader = vi
      .fn<() => Promise<{ default: React.FC }>>()
      .mockRejectedValueOnce(new Error('chunk failed'))
      .mockResolvedValue({
        default: () => <div data-testid="lazy-content" />,
      });
    const LazyRegion: React.FC = () => {
      const [Loaded] = useState(() => lazy(loader));
      return (
        <Suspense fallback={null}>
          <Loaded />
        </Suspense>
      );
    };
    renderBoundary(<LazyRegion />);

    fireEvent.click(
      await screen.findByTestId('shell-region-retry-side-panels')
    );

    expect(await screen.findByTestId('lazy-content')).toBeInTheDocument();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('clears the error on a pathname change, and a later error still offers Retry', () => {
    failure.render = true;
    renderBoundary(<Region />);
    fireEvent.click(screen.getByTestId('shell-region-retry-side-panels'));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    failure.render = false;
    fireEvent.click(screen.getByTestId('to-b'));
    expect(screen.getByTestId('region-content')).toBeInTheDocument();

    // A later error on the new page: Retry still recovers the region.
    failure.render = true;
    fireEvent.click(screen.getByTestId('to-c'));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    failure.render = false;
    fireEvent.click(screen.getByTestId('shell-region-retry-side-panels'));
    expect(screen.getByTestId('region-content')).toBeInTheDocument();
  });

  it('gives the top-bar fallback the bar height, the traffic-light clearance and the macOS drag region', () => {
    const previous = window.electron;
    window.electron = { platform: 'darwin' } as typeof window.electron;
    try {
      failure.render = true;
      render(
        <MemoryRouter>
          <ShellRegionBoundary region="top-bar">
            <Region />
          </ShellRegionBoundary>
        </MemoryRouter>
      );

      const fallback = screen.getByTestId('shell-region-error-top-bar');
      expect(fallback).toHaveClass(
        'h-shell-topbar-height',
        'pl-shell-traffic-light-clearance'
      );
      // The drag style itself (`-webkit-app-region`) is not kept by
      // happy-dom; the marker the bar sets alongside it is.
      expect(fallback).toHaveAttribute('data-drag-region', '');
    } finally {
      window.electron = previous;
    }
  });
});
