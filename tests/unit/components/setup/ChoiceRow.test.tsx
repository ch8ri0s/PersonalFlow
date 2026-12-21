/**
 * ChoiceRow (Story 90.7, UX-DR20/UX-DR21): ul/li, name = title, description =
 * detail + status + note, aria-disabled (never disabled) on In progress and
 * Unavailable, aria-busy and a progress element while in progress, the action
 * as the next tab stop.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ChoiceList,
  ChoiceRow,
  type ChoiceRowProps,
  type ChoiceRowState,
} from '../../../../src/renderer/src/components/setup';

const STATES: ChoiceRowState[] = [
  'idle',
  'inProgress',
  'done',
  'failed',
  'unavailable',
  'notConnectedYet',
  'needsYourApproval',
];

const STATUS_WORDS: Partial<Record<ChoiceRowState, string>> = {
  inProgress: '212 of 512 contacts',
  done: '512 contacts added',
  failed: 'Access was refused',
  unavailable: 'Needs macOS 14',
  notConnectedYet: 'Not connected yet',
  needsYourApproval: 'Needs your approval',
};

function renderRow(overrides: Partial<ChoiceRowProps> = {}) {
  const onActivate = vi.fn();
  const props: ChoiceRowProps = {
    id: 'apple',
    title: 'Sync Apple Contacts',
    detail: 'Bring in the contacts on this Mac',
    icon: <svg data-testid="tile-icon" />,
    state: 'idle',
    onActivate,
    ...overrides,
  };
  const words = STATUS_WORDS[props.state];
  if (words && !overrides.status) props.status = { words };
  const view = render(
    <>
      <h1 id="step-title">Bring in contacts</h1>
      <ChoiceList labelledBy="step-title">
        <ChoiceRow {...props} />
      </ChoiceList>
    </>
  );
  return { ...view, onActivate };
}

const primary = (): HTMLElement =>
  screen.getByRole('button', { name: 'Sync Apple Contacts' });

describe('ChoiceList', () => {
  it('is a ul labelled by the step title with li rows', () => {
    renderRow();
    const list = screen.getByRole('list', { name: 'Bring in contacts' });
    expect(list.tagName).toBe('UL');
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('ChoiceRow', () => {
  it.each(STATES)(
    '%s: the primary button is named by the title only',
    (state) => {
      renderRow({ state });
      expect(primary()).toHaveAccessibleName('Sync Apple Contacts');
    }
  );

  it.each(STATES)('%s: chevron only when the row can be activated', (state) => {
    renderRow({ state });
    const chevron = screen
      .getByRole('listitem')
      .querySelector('svg.lucide-chevron-right');
    if (state === 'inProgress' || state === 'unavailable') {
      expect(chevron).toBeNull();
    } else {
      expect(chevron).not.toBeNull();
      expect(chevron).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it.each(['inProgress', 'unavailable'] as const)(
    '%s: aria-disabled, not disabled, focusable and ignores clicks',
    async (state) => {
      const user = userEvent.setup();
      const { onActivate } = renderRow({ state });
      const button = primary();
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).not.toHaveAttribute('disabled');
      await user.tab();
      expect(button).toHaveFocus();
      await user.click(button);
      await user.keyboard('{Enter}');
      expect(onActivate).not.toHaveBeenCalled();
    }
  );

  it.each([
    'idle',
    'done',
    'failed',
    'notConnectedYet',
    'needsYourApproval',
  ] as const)(
    '%s: activating the primary control calls onActivate',
    async (state) => {
      const user = userEvent.setup();
      const { onActivate } = renderRow({ state });
      expect(primary()).not.toHaveAttribute('aria-disabled');
      await user.click(primary());
      expect(onActivate).toHaveBeenCalledTimes(1);
    }
  );

  it('idle: described by the detail alone, no status slot', () => {
    renderRow();
    expect(primary()).toHaveAccessibleDescription(
      'Bring in the contacts on this Mac'
    );
    expect(primary()).toHaveAttribute('aria-describedby', 'apple-detail');
    expect(document.getElementById('apple-status')).toBeNull();
  });

  it('the button holds only the title, so its visible text is its whole name (WCAG 2.5.3, Story 93.10)', async () => {
    const user = userEvent.setup();
    const { onActivate } = renderRow();
    expect(primary()).toHaveTextContent(/^Sync Apple Contacts$/);
    expect(primary()).toHaveAccessibleName('Sync Apple Contacts');
    const detail = document.getElementById('apple-detail');
    expect(primary()).not.toContainElement(detail);
    expect(primary()).toHaveAccessibleDescription(
      'Bring in the contacts on this Mac'
    );
    // The button stretches over the face: tile, detail and chevron are on it.
    const face = screen.getByTestId('apple-title-face');
    expect(face).toContainElement(primary());
    expect(face).toContainElement(detail);
    expect(face).toHaveClass('relative');
    expect(primary()).toHaveClass('after:absolute', 'after:inset-0');
    await user.click(primary());
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it.each(STATES.filter((s) => s !== 'idle'))(
    '%s: described by the detail and the status words',
    (state) => {
      renderRow({ state });
      expect(primary()).toHaveAccessibleDescription(
        `Bring in the contacts on this Mac ${STATUS_WORDS[state]}`
      );
    }
  );

  it('inProgress: aria-busy on the li and a progress element with a text value', () => {
    renderRow({
      state: 'inProgress',
      progress: { value: 212, max: 512, valueText: '212 of 512 contacts' },
    });
    expect(screen.getByRole('listitem')).toHaveAttribute('aria-busy', 'true');
    const bar = screen.getByRole('progressbar', {
      name: 'Sync Apple Contacts',
    });
    expect(bar.tagName).toBe('PROGRESS');
    expect(bar).toHaveAttribute('aria-valuetext', '212 of 512 contacts');
  });

  it('inProgress without progress: an indeterminate progress valued by the status words', () => {
    renderRow({ state: 'inProgress' });
    const bar = screen.getByRole('progressbar', {
      name: 'Sync Apple Contacts',
    });
    expect(bar.tagName).toBe('PROGRESS');
    expect(bar).not.toHaveAttribute('value');
    expect(bar).toHaveAttribute('aria-valuetext', '212 of 512 contacts');
  });

  it('a default or compact row without an icon insets its status line by 16px', () => {
    const { rerender } = renderRow({ state: 'done', icon: undefined });
    expect(document.getElementById('apple-status')).toHaveClass('pl-[16px]');
    rerender(
      <>
        <h1 id="step-title">Bring in contacts</h1>
        <ChoiceList labelledBy="step-title">
          <ChoiceRow
            id="apple"
            title="Sync Apple Contacts"
            detail="Bring in the contacts on this Mac"
            state="done"
            status={{ words: '512 contacts added' }}
            variant="compact"
            onActivate={vi.fn()}
          />
        </ChoiceList>
      </>
    );
    expect(document.getElementById('apple-status')).toHaveClass('pl-[16px]');
  });

  it('with an icon the status line aligns with the title past the tile', () => {
    renderRow({ state: 'done' });
    expect(document.getElementById('apple-status')).toHaveClass('pl-[72px]');
  });

  it('other states set no aria-busy and render no progress element', () => {
    renderRow({
      state: 'done',
      progress: { value: 1, max: 2, valueText: 'x' },
    });
    expect(screen.getByRole('listitem')).not.toHaveAttribute('aria-busy');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('the action follows the primary button in tab order and takes its accessible name', async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn();
    renderRow({
      state: 'needsYourApproval',
      action: {
        label: 'Approve',
        accessibleName: 'Approve Claude',
        onClick: onApprove,
      },
    });
    const approve = screen.getByRole('button', { name: 'Approve Claude' });
    expect(approve).toHaveTextContent('Approve');
    // DOM order: primary (on its face), status, action (EXPERIENCE › Choice row)
    const status = screen.getByTestId('apple-title-face').nextElementSibling;
    expect(status).toHaveTextContent('Needs your approval');
    expect(status?.nextElementSibling).toBe(approve);
    await user.tab();
    expect(primary()).toHaveFocus();
    await user.tab();
    expect(approve).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(approve).toHaveClass('min-h-[32px]', 'focus-visible:outline-2');
    expect(approve.className).not.toContain('ring-[3px]');
  });

  it('an action without accessibleName is named by its label', () => {
    renderRow({
      state: 'failed',
      action: { label: 'Try again', onClick: vi.fn() },
    });
    expect(
      screen.getByRole('button', { name: 'Try again' })
    ).toBeInTheDocument();
  });

  it('notePlacement="start": the note precedes the button and is in its description', () => {
    renderRow({
      note: 'Contacts stay on this computer unless an assistant reads them.',
      notePlacement: 'start',
    });
    const note = screen.getByText(/Contacts stay on this computer/);
    expect(
      note.compareDocumentPosition(primary()) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(primary()).toHaveAccessibleDescription(
      'Bring in the contacts on this Mac Contacts stay on this computer unless an assistant reads them.'
    );
  });

  it('the end note follows the button and joins the description; srOnly stays in it', () => {
    const { rerender } = renderRow({
      state: 'unavailable',
      note: 'Needs macOS 14 or later.',
    });
    const note = screen.getByText('Needs macOS 14 or later.');
    expect(
      primary().compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(primary()).toHaveAttribute(
      'aria-describedby',
      'apple-detail apple-status apple-note'
    );
    rerender(
      <>
        <h1 id="step-title">Bring in contacts</h1>
        <ChoiceList labelledBy="step-title">
          <ChoiceRow
            id="apple"
            title="Sync Apple Contacts"
            detail="Bring in the contacts on this Mac"
            state="idle"
            note="Not tested"
            noteVisibility="srOnly"
            onActivate={vi.fn()}
          />
        </ChoiceList>
      </>
    );
    expect(
      screen.getByRole('list', { name: 'Bring in contacts' })
    ).toBeInTheDocument();
    expect(screen.getByText('Not tested')).toHaveClass('sr-only');
    expect(primary()).toHaveAccessibleDescription(
      'Bring in the contacts on this Mac Not tested'
    );
  });

  it('a status mark override replaces the default mark', () => {
    renderRow({
      state: 'failed',
      status: {
        mark: 'needsAttention',
        words: 'Open System Settings to allow access',
      },
    });
    const status = document.getElementById('apple-status');
    expect(
      status?.querySelector('[data-state="needsAttention"]')
    ).not.toBeNull();
  });

  it('decorative parts are aria-hidden and the type roles are applied', () => {
    renderRow({ state: 'done' });
    const tile = screen.getByTestId('tile-icon').parentElement;
    expect(tile).toHaveAttribute('aria-hidden', 'true');
    expect(tile).toHaveClass('size-[44px]');
    expect(screen.getByText('Sync Apple Contacts')).toHaveClass(
      'text-setup-row-title',
      'text-setup-nav-fg'
    );
    expect(screen.getByText('Bring in the contacts on this Mac')).toHaveClass(
      'text-setup-row-detail',
      'text-setup-nav-fg-muted'
    );
    expect(screen.getByText('512 contacts added')).toHaveClass(
      'text-setup-status-label'
    );
    expect(primary()).toHaveClass(
      'focus-visible:after:outline-setup-focus-ring'
    );
    expect(screen.getByTestId('apple-title-face')).toHaveClass('min-h-[72px]');
  });

  it('unavailable: muted 500 title, dashed border, no shadow', () => {
    renderRow({ state: 'unavailable' });
    expect(screen.getByText('Sync Apple Contacts')).toHaveClass(
      'font-medium',
      'text-setup-nav-fg-muted'
    );
    const li = screen.getByRole('listitem');
    expect(li).toHaveClass('border-dashed');
    expect(li).not.toHaveClass('shadow-setup-row');
  });

  it('compact has a 36px tile and no shadow; picker has no tile and a 56px minimum', () => {
    const { rerender } = renderRow({ variant: 'compact' });
    expect(screen.getByTestId('tile-icon').parentElement).toHaveClass(
      'size-[36px]'
    );
    expect(screen.getByRole('listitem')).not.toHaveClass('shadow-setup-row');
    rerender(
      <ChoiceList labelledBy="step-title">
        <ChoiceRow
          id="claude"
          title="Claude"
          detail="Needs the desktop app"
          icon={<svg data-testid="tile-icon" />}
          state="idle"
          variant="picker"
          onActivate={vi.fn()}
        />
      </ChoiceList>
    );
    expect(screen.queryByTestId('tile-icon')).toBeNull();
    expect(screen.getByTestId('claude-title-face')).toHaveClass('min-h-[56px]');
  });
});
