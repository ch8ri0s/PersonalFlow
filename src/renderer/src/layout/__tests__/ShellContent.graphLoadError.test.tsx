// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.7 — the canvas chunk fails to load in Graph mode.
 *
 * `ShellContent`'s Graph slot shows Graph mode's load error inside
 * `<main id="shell-main">` — not the slot's generic error, and never in
 * place of the chrome around it — and Back to Classic leaves Graph mode for
 * the route the URL holds, through `navigateClassic()` and the router
 * `AppRoutes` registers.
 *
 * The canvas module is mocked to fail, so its import rejects the way a
 * missing chunk does. The real uiStore runs.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

vi.mock('../../graph-mode/GraphModeCanvas', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

import { ShellContent } from '../ShellContent';
import { useClassicRouterRegistration } from '../useClassicRouterRegistration';
import { useUIStore } from '../../stores/uiStore';
import { initialGraphMode } from '../../stores/ui/graphSlice';
import { resetShellState } from '../../../../../tests/unit/renderer/components/helpers/shellStore';

const ContactsPage: React.FC = () => {
  const { pathname } = useLocation();
  return <div data-testid="contacts-page" data-pathname={pathname} />;
};

/** The content slot as the shell lays it out, with AppRoutes' registration. */
const Shell: React.FC = () => {
  useClassicRouterRegistration();
  return (
    <Routes>
      <Route
        element={
          <>
            <button type="button" data-testid="chrome">
              chrome
            </button>
            <ShellContent />
          </>
        }
      >
        <Route path="/contacts" element={<ContactsPage />} />
      </Route>
    </Routes>
  );
};

describe('ShellContent — the graph fails to load (Story 86.7)', () => {
  beforeEach(() => {
    resetShellState({
      viewMode: 'graph',
      graphMode: { ...initialGraphMode, searchOverlayOpen: true },
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('shows the graph load error in the Graph slot, and Back to Classic returns to the route', async () => {
    render(
      <MemoryRouter initialEntries={['/contacts']}>
        <Shell />
      </MemoryRouter>
    );

    const panel = await screen.findByTestId('graph-load-error');
    const main = screen.getByRole('main');
    expect(main.querySelector('[data-slot-mode="graph"]')).toContainElement(
      panel
    );
    expect(panel).toHaveTextContent('The graph could not be loaded.');
    expect(screen.queryByTestId('shell-slot-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('chrome')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('graph-back-to-classic'));

    expect(await screen.findByTestId('contacts-page')).toHaveAttribute(
      'data-pathname',
      '/contacts'
    );
    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(useUIStore.getState().graphMode.searchOverlayOpen).toBe(false);
    expect(screen.getByRole('main')).toBe(main);
  });
});
