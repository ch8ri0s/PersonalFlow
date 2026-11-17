// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1 — the "Keep private from AI assistants" header control, the
 * list lock, and their wiring into both detail headers and both lists.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  renderHook,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from 'i18next';
import enLocale from '../../../../src/renderer/src/i18n/locales/en.json';
import frLocale from '../../../../src/renderer/src/i18n/locales/fr.json';

const mockHook = vi.hoisted(() => ({
  state: {
    sensitive: false as boolean | null,
    isLoading: false,
    isSaving: false,
    error: null as string | null,
    setSensitive: vi.fn(),
  },
}));
const mockToast = vi.hoisted(() => ({ error: vi.fn() }));

vi.mock(
  '../../../../src/renderer/src/hooks/domain/useEntitySensitivity',
  () => ({
    useEntitySensitivity: () => mockHook.state,
  })
);
vi.mock('../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToast,
}));

import { EntitySensitivityControl } from '../../../../src/renderer/src/components/privacy/EntitySensitivityControl';
import { SensitiveLockIndicator } from '../../../../src/renderer/src/components/privacy/SensitiveLockIndicator';
import { buildSensitivityAction } from '../../../../src/renderer/src/components/privacy/buildSensitivityAction';
import { buildContactDetailHeaderActions } from '../../../../src/renderer/src/components/ContactDetail/contactDetailHeaderActions';
import { buildCompanyDetailHeaderActions } from '../../../../src/renderer/src/components/CompanyDetail/companyDetailHeaderActions';
import { NameCell } from '../../../../src/renderer/src/components/CompaniesTable/cells/NameCell';
import { useContactTableColumns } from '../../../../src/renderer/src/components/ContactTable/useContactTableColumns';
import { useCompaniesTableColumns } from '../../../../src/renderer/src/components/CompaniesTable/useCompaniesTableColumns';

const t = (key: string) => key;
const en = enLocale.aiPrivacy;

describe('EntitySensitivityControl', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHook.state.sensitive = false;
    mockHook.state.isLoading = false;
    mockHook.state.error = null;
    mockHook.state.setSensitive.mockResolvedValue(true);
  });

  it('renders an unknown state, not "visible", when the first load fails', () => {
    mockHook.state.sensitive = null;
    mockHook.state.error = 'boom';
    render(<EntitySensitivityControl entityId="c1" entityKind="contact" />);
    const trigger = screen.getByTestId('entity-sensitivity-trigger');
    expect(trigger).toHaveAttribute('aria-label', en.loadError);
    expect(trigger).toHaveAttribute('data-state', 'unknown');

    fireEvent.click(trigger);
    expect(screen.getByRole('switch')).toBeDisabled();
    expect(screen.getByText(en.loadError)).toBeInTheDocument();
    expect(screen.queryByText(en.stateOff)).toBeNull();
  });

  it('names the popover group and the switch by the visible label only', () => {
    render(<EntitySensitivityControl entityId="c1" entityKind="contact" />);
    fireEvent.click(screen.getByTestId('entity-sensitivity-trigger'));
    const toggle = screen.getByRole('switch', { name: en.toggleLabel });
    expect(toggle).not.toHaveAttribute('aria-label');
    expect(screen.getByRole('group', { name: en.toggleLabel })).toBeTruthy();
  });

  it('shows the current state in the trigger aria-label', () => {
    const { rerender } = render(
      <EntitySensitivityControl entityId="c1" entityKind="contact" />
    );
    const trigger = screen.getByTestId('entity-sensitivity-trigger');
    expect(trigger).toHaveAttribute('aria-label', en.triggerLabelOff);
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    mockHook.state.sensitive = true;
    rerender(<EntitySensitivityControl entityId="c1" entityKind="contact" />);
    expect(trigger).toHaveAttribute('aria-label', en.triggerLabelOn);
    expect(trigger).toHaveAttribute('data-state', 'on');
  });

  it('opens a popover with the labelled switch and the explanation', () => {
    render(<EntitySensitivityControl entityId="c1" entityKind="contact" />);
    fireEvent.click(screen.getByTestId('entity-sensitivity-trigger'));

    const toggle = screen.getByRole('switch', { name: en.toggleLabel });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    const explanation = screen.getByText(en.explanation);
    expect(toggle.getAttribute('aria-describedby')).toBe(explanation.id);
    expect(screen.getByText(en.stateOff)).toBeInTheDocument();
  });

  it('saves the new value when the switch is toggled', async () => {
    render(<EntitySensitivityControl entityId="c1" entityKind="company" />);
    fireEvent.click(screen.getByTestId('entity-sensitivity-trigger'));
    fireEvent.click(screen.getByRole('switch'));

    await waitFor(() =>
      expect(mockHook.state.setSensitive).toHaveBeenCalledWith(true)
    );
    expect(mockToast.error).not.toHaveBeenCalled();
  });

  it('turning privacy off saves at once and toasts on failure', async () => {
    mockHook.state.sensitive = true;
    mockHook.state.setSensitive.mockResolvedValue(false);
    render(<EntitySensitivityControl entityId="c1" entityKind="contact" />);
    fireEvent.click(screen.getByTestId('entity-sensitivity-trigger'));
    fireEvent.click(screen.getByRole('switch'));

    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith(en.saveError)
    );
    expect(mockHook.state.setSensitive).toHaveBeenCalledWith(false);
  });

  it('disables the switch while loading', () => {
    mockHook.state.isLoading = true;
    mockHook.state.sensitive = null;
    render(<EntitySensitivityControl entityId="c1" entityKind="contact" />);
    fireEvent.click(screen.getByTestId('entity-sensitivity-trigger'));
    expect(screen.getByRole('switch')).toBeDisabled();
    expect(screen.getByText(en.loading)).toBeInTheDocument();
  });
});

describe('SensitiveLockIndicator', () => {
  it('has a text alternative and a decorative icon', () => {
    render(<SensitiveLockIndicator />);
    const lock = screen.getByTestId('sensitive-lock-indicator');
    expect(lock).toHaveAttribute('title', en.lockLabel);
    expect(screen.getByText(en.lockLabel)).toHaveClass('sr-only');
    expect(lock.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('header actions', () => {
  it('buildSensitivityAction renders the control through `render`', () => {
    const action = buildSensitivityAction(t, 'co1', 'company');
    expect(action['data-testid']).toBe('company-sensitivity-action');
    expect(action.ariaLabel).toBe('aiPrivacy.toggleLabel');
    expect(action.onClick()).toBeUndefined();
    render(
      <>{action.render?.(action, { iconOnly: false, withTooltip: (x) => x })}</>
    );
    expect(
      screen.getByTestId('company-sensitivity-trigger')
    ).toBeInTheDocument();
  });

  it('the contact header includes the sensitivity action', () => {
    const actions = buildContactDetailHeaderActions({
      t,
      contactId: 'c1',
      contact: null,
      isAddTagDialogOpen: false,
      setIsAddTagDialogOpen: vi.fn(),
      onAddNote: vi.fn(),
      onAddTag: vi.fn(),
      onTagsUpdated: vi.fn(),
      onRequestDelete: vi.fn(),
      onEdit: vi.fn(),
    });
    expect(actions.map((a) => a['data-testid'])).toContain(
      'contact-sensitivity-action'
    );
  });

  it('the company header includes the sensitivity action first', () => {
    const actions = buildCompanyDetailHeaderActions({
      t,
      company: { id: 'co1', name: 'Acme', tags: [] } as never,
      setCompany: vi.fn(),
      isAddTagDialogOpen: false,
      setIsAddTagDialogOpen: vi.fn(),
      onAddNote: vi.fn(),
      onEdit: vi.fn(),
      onRequestDelete: vi.fn(),
      onAddTag: vi.fn(),
    });
    expect(actions.map((a) => a['data-testid'])).toEqual([
      'company-sensitivity-action',
      'company-add-note-button',
      'company-add-tag-button',
      'company-delete-button',
      'company-edit-button',
    ]);
  });
});

describe('list locks', () => {
  it('the company NameCell shows the lock only when sensitive', () => {
    const company = { id: 'co1', name: 'Acme' } as never;
    const { rerender } = render(
      <NameCell company={company} onNavigate={vi.fn()} />
    );
    expect(screen.queryByTestId('sensitive-lock-indicator')).toBeNull();
    rerender(<NameCell company={company} onNavigate={vi.fn()} sensitive />);
    expect(screen.getByTestId('sensitive-lock-indicator')).toBeInTheDocument();
    expect(screen.getByText('Acme')).toBeInTheDocument();
  });

  it('the companies name column passes the sensitive flag', () => {
    const { result } = renderHook(() =>
      useCompaniesTableColumns({
        selectedIds: [],
        onToggleSelection: vi.fn(),
        onNavigate: vi.fn(),
        onViewContacts: vi.fn(),
        tCompanies: t,
        tContacts: t,
        sensitiveIds: new Set(['co1']),
      })
    );
    const nameColumn = result.current.find((c) => c.id === 'name') as any;
    render(
      <>{nameColumn.cell({ row: { original: { id: 'co1', name: 'Acme' } } })}</>
    );
    expect(screen.getByTestId('sensitive-lock-indicator')).toBeInTheDocument();
  });

  it('the contacts name column shows the lock for sensitive contacts', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <MemoryRouter>{children}</MemoryRouter>
    );
    const { result } = renderHook(
      () =>
        useContactTableColumns({
          navigate: vi.fn(),
          deleteContact: vi.fn(),
          trackContactView: vi.fn(),
          trackContactAction: vi.fn(),
          sensitiveIds: new Set(['c1']),
        }),
      { wrapper }
    );
    const nameColumn = result.current.find((c: any) => c.id === 'name') as any;
    const row = (id: string) => ({
      original: { id, firstName: 'Ada', lastName: 'Lovelace' },
      toggleSelected: vi.fn(),
    });
    const { unmount } = render(
      <MemoryRouter>{nameColumn.cell({ row: row('c1') })}</MemoryRouter>
    );
    expect(screen.getByTestId('sensitive-lock-indicator')).toBeInTheDocument();
    unmount();
    render(<MemoryRouter>{nameColumn.cell({ row: row('c2') })}</MemoryRouter>);
    expect(screen.queryByTestId('sensitive-lock-indicator')).toBeNull();
  });
});

describe('aiPrivacy i18n', () => {
  it('has the same keys in en and fr, all non-empty', () => {
    expect(Object.keys(frLocale.aiPrivacy).sort()).toEqual(
      Object.keys(enLocale.aiPrivacy).sort()
    );
    for (const value of Object.values(frLocale.aiPrivacy)) {
      expect(value.length).toBeGreaterThan(0);
    }
    expect(i18n.t('aiPrivacy.toggleLabel')).toBe(en.toggleLabel);
  });
});
