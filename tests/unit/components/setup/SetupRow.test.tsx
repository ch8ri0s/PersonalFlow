/**
 * SetupRow (Story 90.7, UX-DR23): an ol, a 26px numbered mark,
 * aria-current="step" on the In progress row, a visible chip only for Needs
 * attention, an sr-only state prefix on every other row.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18n from 'i18next';
import {
  RowActionButton,
  SetupList,
  SetupRow,
  SetupTextLink,
  type SetupRowState,
} from '../../../../src/renderer/src/components/setup';
import fr from '../../../../src/renderer/src/i18n/locales/fr.json';

const ROWS: { id: string; state: SetupRowState; title: string }[] = [
  { id: 'install', state: 'done', title: 'Install Ollama' },
  { id: 'start', state: 'needsAttention', title: 'Start Ollama' },
  { id: 'model', state: 'inProgress', title: 'Get the model' },
  { id: 'check', state: 'waiting', title: 'Check the model' },
  { id: 'register', state: 'failed', title: 'Register the assistant' },
];

const PREFIX: Partial<Record<SetupRowState, string>> = {
  done: 'Done: ',
  inProgress: 'In progress: ',
  waiting: 'Waiting: ',
  failed: 'Failed: ',
};

function renderList() {
  return render(
    <>
      <h2 id="guide-title">Set up local AI</h2>
      <SetupList labelledBy="guide-title">
        {ROWS.map((row, index) => (
          <SetupRow
            key={row.id}
            id={row.id}
            state={row.state}
            stepNumber={index + 1}
            title={row.title}
            detail={`${row.title} detail`}
            chipLabel={
              row.state === 'needsAttention' ? 'Not running' : undefined
            }
          />
        ))}
      </SetupList>
    </>
  );
}

/** The title paragraph of a row (its text is the sr-only prefix + the title). */
const titleOf = (id: string): HTMLElement => {
  const title = rowOf(id).querySelector<HTMLElement>('p.text-setup-row-title');
  if (!title) throw new Error(`no title in ${id}`);
  return title;
};

const rowOf = (id: string): HTMLElement => {
  const row = document.getElementById(id);
  if (!row) throw new Error(`no row ${id}`);
  return row;
};

describe('SetupList / SetupRow', () => {
  it('is an ol labelled by the guide title, one li per row', () => {
    renderList();
    const list = screen.getByRole('list', { name: 'Set up local AI' });
    expect(list.tagName).toBe('OL');
    expect(within(list).getAllByRole('listitem')).toHaveLength(ROWS.length);
  });

  it('only the In progress row has aria-current="step"', () => {
    renderList();
    const current = screen
      .getAllByRole('listitem')
      .filter((li) => li.hasAttribute('aria-current'));
    expect(current).toEqual([rowOf('model')]);
    expect(rowOf('model')).toHaveAttribute('aria-current', 'step');
  });

  it('only Needs attention shows a visible chip, with the given label', () => {
    renderList();
    const chips = document.querySelectorAll(
      'li [data-state="needsAttention"].rounded-setup-full'
    );
    expect(chips).toHaveLength(1);
    expect(rowOf('start')).toContainElement(chips[0] as HTMLElement);
    expect(chips[0]).toHaveTextContent('Not running');
    expect(within(rowOf('start')).queryByText(/: $/)).toBeNull();
  });

  it.each(ROWS.filter((r) => r.state !== 'needsAttention'))(
    '$state row starts its title with the sr-only prefix',
    ({ id, state, title }) => {
      renderList();
      const titleEl = titleOf(id);
      const prefix = titleEl.firstElementChild;
      expect(prefix).toHaveClass('sr-only');
      expect(prefix?.textContent).toBe(PREFIX[state]);
      expect(titleEl.textContent).toBe(`${PREFIX[state]}${title}`);
      expect(
        rowOf(id).querySelector('.rounded-setup-full.min-h-\\[24px\\]')
      ).toBeNull();
    }
  );

  it('each row has a 26px aria-hidden mark; In progress and Waiting show their number', () => {
    renderList();
    for (const row of ROWS) {
      const mark = rowOf(row.id).querySelector('[data-slot="status-mark"]');
      expect(mark).toHaveAttribute('aria-hidden', 'true');
      expect(mark).toHaveClass('size-[26px]');
    }
    expect(
      rowOf('model').querySelector('[data-slot="status-mark"]')
    ).toHaveTextContent('3');
    expect(
      rowOf('check').querySelector('[data-slot="status-mark"]')
    ).toHaveTextContent('4');
  });

  it('the Waiting title is muted at weight 500; others use the row title role', () => {
    renderList();
    expect(titleOf('check')).toHaveClass(
      'text-setup-row-title',
      'font-medium',
      'text-setup-nav-fg-muted'
    );
    expect(titleOf('install')).toHaveClass(
      'text-setup-row-title',
      'text-setup-nav-fg'
    );
    expect(
      within(rowOf('install')).getByText('Install Ollama detail')
    ).toHaveClass('text-setup-row-detail', 'text-setup-nav-fg-muted');
  });

  it('builds the French prefix with a non-breaking space before the colon', async () => {
    i18n.addResourceBundle(
      'fr',
      'translation',
      { onboarding: { status: fr.onboarding.status } },
      true,
      true
    );
    await i18n.changeLanguage('fr');
    try {
      render(
        <SetupList>
          <SetupRow
            id="install"
            state="done"
            stepNumber={1}
            title="Installer Ollama"
          />
        </SetupList>
      );
      const title = screen.getByText('Installer Ollama', { exact: false });
      expect(title.firstElementChild?.textContent).toBe('Terminé\u00a0: ');
    } finally {
      await i18n.changeLanguage('en');
    }
  });

  it('renders an action under the detail; RowActionButton is a 32px outline button', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <SetupList>
        <SetupRow
          id="register"
          state="failed"
          stepNumber={1}
          title="Could not connect"
          action={
            <RowActionButton onClick={onRetry}>Try again</RowActionButton>
          }
        />
      </SetupList>
    );
    const button = screen.getByRole('button', { name: 'Try again' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass(
      'min-h-[32px]',
      'rounded-setup-md',
      'focus-visible:outline-2',
      'border'
    );
    expect(button).not.toHaveClass(
      'h-9',
      'rounded-md',
      'focus-visible:ring-[3px]'
    );
    await user.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('SetupTextLink has a 24px hit height, an aria-hidden icon and fires onClick', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const { rerender } = render(
      <SetupTextLink onClick={onOpen} icon={<svg data-testid="open-icon" />}>
        Open the skill
      </SetupTextLink>
    );
    const button = screen.getByRole('button', { name: 'Open the skill' });
    expect(button).toHaveClass(
      'min-h-setup-link-min-height',
      'underline',
      'text-setup-row-detail'
    );
    expect(screen.getByTestId('open-icon').parentElement).toHaveAttribute(
      'aria-hidden',
      'true'
    );
    await user.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);

    rerender(
      <SetupTextLink onClick={onOpen} href="https://ollama.com">
        ollama.com
      </SetupTextLink>
    );
    const link = screen.getByRole('link', { name: 'ollama.com' });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(onOpen).toHaveBeenCalledTimes(2);
    const auxClick = new MouseEvent('auxclick', {
      bubbles: true,
      cancelable: true,
      button: 1,
    });
    link.dispatchEvent(auxClick);
    expect(auxClick.defaultPrevented).toBe(true);
    // Middle-click neither navigates nor opens the target
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('titleRef makes the title focusable by script with the setup focus ring', () => {
    const ref = React.createRef<HTMLParagraphElement>();
    render(
      <SetupList>
        <SetupRow
          id="start"
          state="needsAttention"
          stepNumber={2}
          title="Start Ollama"
          titleRef={ref}
        />
      </SetupList>
    );
    expect(ref.current).toHaveAttribute('tabindex', '-1');
    expect(ref.current).toHaveClass('focus-visible:outline-setup-focus-ring');
    ref.current?.focus();
    expect(ref.current).toHaveFocus();
  });
});
