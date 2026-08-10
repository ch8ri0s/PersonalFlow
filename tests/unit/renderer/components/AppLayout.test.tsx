// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * AppLayout — global (topbar / command-palette) contact-create callback.
 *
 * Regression pin for the double-submit bug (deferred-work 2026-08-09,
 * E-double-create): FormVariant's useFormSubmitHandler ALREADY creates the
 * contact before ContactModal invokes onSubmit — AppLayout's
 * handleContactCreated used to issue a SECOND create through the legacy
 * dataService path with the raw form shape. The callback must be a pure
 * post-create notification: close the modal, never mutate.
 *
 * Heavy children are stubbed; the real zustand uiStore drives the modal
 * open/close state so the close path is exercised end-to-end.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom';

// ── Spies (hoisted so vi.mock factories can reference them) ────────────────
const { querySpy } = vi.hoisted(() => ({ querySpy: vi.fn() }));

// ── UnifiedDataService: any create mutation from AppLayout lands here ──────
vi.mock('../../../../src/renderer/src/services/UnifiedDataService', () => ({
  dataService: { query: querySpy },
  default: { query: querySpy },
}));

// ── Hooks used by AppLayout ────────────────────────────────────────────────
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({ tAccessibility: (key: string) => key }),
}));
vi.mock('../../../../src/renderer/src/hooks/app/useTheme', () => ({
  useTheme: () => ({ themeMode: 'light', setThemeMode: vi.fn() }),
}));
vi.mock('../../../../src/renderer/src/hooks/app/useSidebar', () => ({
  useSidebar: () => ({
    sidebarCollapsed: false,
    sidebarDensity: 'comfortable',
    toggleSidebar: vi.fn(),
  }),
}));
vi.mock('../../../../src/renderer/src/hooks/ui/useCommandPalette', () => ({
  useCommandPalette: () => ({ isOpen: false, setOpen: vi.fn() }),
}));
vi.mock('../../../../src/renderer/src/hooks/ui/useAiChatShortcut', () => ({
  useAiChatShortcut: vi.fn(),
}));

// ── Heavy child components (stubs) ─────────────────────────────────────────
vi.mock('../../../../src/renderer/src/components/sidebar', () => ({
  default: () => <div data-testid="mock-sidebar" />,
}));
vi.mock('../../../../src/renderer/src/components/TopBar', () => ({
  TopBar: () => <div data-testid="mock-topbar" />,
}));
vi.mock('../../../../src/renderer/src/components/AiChatSidebar', () => ({
  AiChatSidebar: () => <div data-testid="mock-ai-chat" />,
}));
vi.mock('../../../../src/renderer/src/components/Drawer', () => ({
  ContextualDrawer: () => <div data-testid="mock-drawer" />,
}));
vi.mock('../../../../src/renderer/src/components/CommandPalette', () => ({
  CommandPalette: () => <div data-testid="mock-command-palette" />,
}));
vi.mock('../../../../src/renderer/src/components/FeedbackWidget', () => ({
  default: () => <div data-testid="mock-feedback-widget" />,
}));
vi.mock('../../../../src/renderer/src/components/CompanyModal', () => ({
  CompanyModal: () => <div data-testid="mock-company-modal" />,
}));
vi.mock('../../../../src/renderer/src/components/UpdateNotification', () => {
  const UpdateNotification = () => (
    <div data-testid="mock-update-notification" />
  );
  return { UpdateNotification, default: UpdateNotification };
});

// ContactModal stub: when open, exposes a button that simulates the
// post-create callback exactly as the real modal fires it after
// FormVariant's workflow create succeeded (legacy 1-arg payload shape).
vi.mock('../../../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: ({
    open,
    onSubmit,
  }: {
    open: boolean;
    onSubmit: (data: unknown) => void | Promise<void>;
  }) =>
    open ? (
      <button
        data-testid="mock-contact-modal-submit"
        onClick={() =>
          onSubmit({
            streamlinedData: {
              first_name: 'Key',
              last_name: 'Only',
              emails: [{ address: '', type: 'work', is_primary: false }],
              phones: [],
            },
            workflowOptions: { backgroundMode: false },
          })
        }
      >
        submit
      </button>
    ) : null,
}));

import { AppLayout } from '../../../../src/renderer/src/layout/AppLayout';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';

const renderLayout = () =>
  render(
    <MemoryRouter initialEntries={['/contacts']}>
      <AppLayout>
        <div data-testid="page-content" />
      </AppLayout>
    </MemoryRouter>
  );

describe('AppLayout — global contact-create callback', () => {
  beforeEach(() => {
    querySpy.mockReset();
    useUIStore.setState({ showGlobalAddModal: true });
  });

  it('does NOT issue a create mutation from the callback — FormVariant owns creation', async () => {
    renderLayout();

    // The lazy-loaded global ContactModal resolves and renders (open=true).
    const submit = await screen.findByTestId('mock-contact-modal-submit');
    fireEvent.click(submit);

    // Post-create notification must close the modal…
    await waitFor(() => {
      expect(useUIStore.getState().showGlobalAddModal).toBe(false);
    });
    // …and must NEVER re-create through the legacy dataService path
    // (the old code called dataService.query({ operation: 'create', … })
    // here, double-submitting every topbar create).
    expect(querySpy).not.toHaveBeenCalled();
  });

  it('unmount-closes the modal stub once the store flag flips', async () => {
    renderLayout();

    const submit = await screen.findByTestId('mock-contact-modal-submit');
    fireEvent.click(submit);

    await waitFor(() => {
      expect(
        screen.queryByTestId('mock-contact-modal-submit')
      ).not.toBeInTheDocument();
    });
  });
});
