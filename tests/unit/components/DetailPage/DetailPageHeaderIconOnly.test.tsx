// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.5 — the contact header's actions: "Enrich" (a disclosure button
 * for the LinkedIn column) and the icon-only mode used while the details
 * pane is narrower than 760px.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { DetailPageHeader } from '../../../../src/renderer/src/components/DetailPage/DetailPageHeader';
import { buildContactDetailHeaderActions } from '../../../../src/renderer/src/components/ContactDetail/contactDetailHeaderActions';
import { TooltipProvider } from '../../../../src/renderer/src/ui/Tooltip';

const LABELS: Record<string, string> = {
  'linkedinTab.column.open': 'Enrich',
  'linkedinTab.column.openLabel': 'Enrich from LinkedIn',
  'contacts.addNote': 'Add Note',
  'contacts.addTag': 'Add Tag',
  'common.delete': 'Delete',
  'contacts.editContact': 'Edit Contact',
};
const t = (key: string) => LABELS[key] ?? key;

function renderHeader(options: {
  iconOnly?: boolean;
  isOpen?: boolean;
  onToggle?: () => void;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
}) {
  const onToggle = options.onToggle ?? vi.fn();
  render(
    <TooltipProvider delayDuration={0}>
      <DetailPageHeader
        backLabel="Back"
        onBack={vi.fn()}
        iconOnly={options.iconOnly}
        actions={buildContactDetailHeaderActions({
          t,
          contactId: 'c-1',
          contact: null,
          isAddTagDialogOpen: false,
          setIsAddTagDialogOpen: vi.fn(),
          onAddNote: vi.fn(),
          onAddTag: vi.fn(),
          onTagsUpdated: vi.fn(),
          onRequestDelete: vi.fn(),
          onEdit: vi.fn(),
          enrich: {
            isOpen: options.isOpen ?? false,
            isMounted: options.isOpen ?? false,
            onToggle,
            buttonRef: options.buttonRef ?? React.createRef(),
          },
        })}
      >
        <div>Entity</div>
      </DetailPageHeader>
    </TooltipProvider>
  );
  return { onToggle };
}

describe('Contact header — Enrich', () => {
  it('is the first action: "Enrich" label, "Enrich from LinkedIn" name, collapsed', () => {
    const { onToggle } = renderHeader({});
    const enrich = screen.getByTestId('contact-enrich-btn');
    expect(enrich).toHaveTextContent('Enrich');
    expect(enrich).toHaveAccessibleName('Enrich from LinkedIn');
    expect(enrich).toHaveAttribute('aria-expanded', 'false');
    expect(enrich).not.toHaveAttribute('aria-controls');
    expect(enrich.className.split(/\s+/)).not.toContain('bg-accent');
    expect(enrich.querySelector('svg')).not.toBeNull();
    fireEvent.click(enrich);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('while the column is open: expanded, controls the column, pressed bg-accent', () => {
    const buttonRef = React.createRef<HTMLButtonElement>();
    renderHeader({ isOpen: true, buttonRef });
    const enrich = screen.getByTestId('contact-enrich-btn');
    expect(enrich).toHaveAttribute('aria-expanded', 'true');
    expect(enrich).toHaveAttribute('aria-controls', 'linkedin-column');
    expect(enrich.className.split(/\s+/)).toContain('bg-accent');
    expect(buttonRef.current).toBe(enrich);
  });

  it('always has the "Enrich from LinkedIn" tooltip', async () => {
    renderHeader({});
    await act(async () => {
      screen.getByTestId('contact-enrich-btn').focus();
    });
    expect(
      (await screen.findAllByText('Enrich from LinkedIn')).length
    ).toBeGreaterThan(0);
  });
});

describe('DetailPageHeader — icon-only mode', () => {
  it('shows labels by default', () => {
    renderHeader({});
    expect(screen.getByTestId('contact-add-note-button')).toHaveTextContent(
      'Add Note'
    );
    expect(screen.getByTestId('contact-edit-button')).not.toHaveAttribute(
      'aria-label'
    );
  });

  it('renders every action icon-only, keeping its accessible name', () => {
    renderHeader({ iconOnly: true });
    const expected: Array<[string, string]> = [
      ['contact-enrich-btn', 'Enrich from LinkedIn'],
      ['contact-add-note-button', 'Add Note'],
      ['contact-add-tag-button', 'Add Tag'],
      ['contact-delete-button', 'Delete'],
      ['contact-edit-button', 'Edit Contact'],
    ];
    for (const [testId, name] of expected) {
      const button = screen.getByTestId(testId);
      expect(button).toHaveTextContent('');
      expect(button).toHaveAccessibleName(name);
      expect(button).toHaveAttribute('data-icon-only');
      // Same height as the labelled button (size="sm").
      expect(button.className).toContain('h-8');
    }
  });

  it('shows the shell tooltip for an icon-only action', async () => {
    renderHeader({ iconOnly: true });
    await act(async () => {
      screen.getByTestId('contact-edit-button').focus();
    });
    expect((await screen.findAllByText('Edit Contact')).length).toBeGreaterThan(
      0
    );
  });

  it('keeps the actions row on one line', () => {
    renderHeader({ iconOnly: true });
    const row = screen.getByTestId('contact-edit-button').parentElement!;
    expect(row.className).toContain('flex-nowrap');
  });
});

describe('DetailPageHeader — stable tree across the threshold', () => {
  const Header: React.FC<{ iconOnly: boolean }> = ({ iconOnly }) => (
    <DetailPageHeader
      backLabel="Back"
      onBack={vi.fn()}
      iconOnly={iconOnly}
      actions={buildContactDetailHeaderActions({
        t,
        contactId: 'c-1',
        contact: null,
        isAddTagDialogOpen: false,
        setIsAddTagDialogOpen: vi.fn(),
        onAddNote: vi.fn(),
        onAddTag: vi.fn(),
        onTagsUpdated: vi.fn(),
        onRequestDelete: vi.fn(),
        onEdit: vi.fn(),
        enrich: {
          isOpen: false,
          isMounted: false,
          onToggle: vi.fn(),
          buttonRef: React.createRef(),
        },
      })}
    >
      <div>Entity</div>
    </DetailPageHeader>
  );

  it.each([
    'contact-edit-button',
    'contact-add-tag-button',
    'contact-enrich-btn',
  ])(
    'keeps %s mounted and focused when switching icon-only on and off',
    (testId) => {
      const { rerender } = render(<Header iconOnly={false} />);
      const button = screen.getByTestId(testId);
      button.focus();
      expect(document.activeElement).toBe(button);

      rerender(<Header iconOnly={true} />);
      expect(screen.getByTestId(testId)).toBe(button);
      expect(document.activeElement).toBe(button);

      rerender(<Header iconOnly={false} />);
      expect(screen.getByTestId(testId)).toBe(button);
      expect(document.activeElement).toBe(button);
    }
  );

  it('does not show a tooltip for a labelled action without its own tooltip', async () => {
    render(<Header iconOnly={false} />);
    await act(async () => {
      screen.getByTestId('contact-edit-button').focus();
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
