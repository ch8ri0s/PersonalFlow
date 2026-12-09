// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.5 (UX-DR30/41): the connect dialog. Items in order with their
 * conditions; the description holds the lede and the list; initial focus on
 * Cancel; Cancel and `Esc` confirm nothing and report the close (so the
 * caller returns focus to the entry).
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AssistantConnectDialog } from '../../../../src/renderer/src/components/assistant/AssistantConnectDialog';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

const copy = en.onboarding.assistant.confirm;
const approveCopy = en.onboarding.assistant.approve;

function renderDialog(
  props: Partial<React.ComponentProps<typeof AssistantConnectDialog>> = {}
) {
  const handlers = {
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
    onCloseAutoFocus: vi.fn((event: Event) => event.preventDefault()),
  };
  render(
    <AssistantConnectDialog
      open
      name="Claude Desktop"
      switchOff={false}
      sharesWithCodex={false}
      untested={false}
      {...handlers}
      {...props}
    />
  );
  return handlers;
}

const itemIds = () =>
  Array.from(
    screen.getByTestId('assistant-connect-items').querySelectorAll('li')
  ).map((li) => li.getAttribute('data-item'));

describe('AssistantConnectDialog', () => {
  it('a supported assistant with access on: rights, configuration, skills', () => {
    renderDialog();
    expect(itemIds()).toEqual(['rights', 'configuration', 'skills']);
    expect(
      screen.getByRole('alertdialog', {
        name: copy.title.replace('{{name}}', 'Claude Desktop'),
      })
    ).toBeTruthy();
  });

  it('every condition on: switch, Codex, then not tested, in that order', () => {
    renderDialog({
      name: 'ChatGPT desktop app',
      switchOff: true,
      sharesWithCodex: true,
      untested: true,
    });
    expect(itemIds()).toEqual([
      'rights',
      'configuration',
      'skills',
      'globalSwitch',
      'codex',
      'notTested',
    ]);
    expect(
      screen.getByText(
        copy.globalSwitch.replace('{{name}}', 'ChatGPT desktop app')
      )
    ).toBeTruthy();
    expect(screen.getByText(copy.codex)).toBeTruthy();
  });

  it('the rights item uses the propose wording', () => {
    renderDialog();
    expect(
      screen.getByText(copy.rights.replaceAll('{{name}}', 'Claude Desktop'))
    ).toBeTruthy();
    expect(copy.rights).toMatch(/propose/);
  });

  it('the description (aria-describedby) holds the lede and the list', () => {
    renderDialog({ switchOff: true });
    const dialog = screen.getByRole('alertdialog');
    const describedBy = dialog.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const description = document.getElementById(describedBy as string);
    expect(description).not.toBeNull();
    expect(description).toHaveTextContent(
      copy.lede.replace('{{name}}', 'Claude Desktop')
    );
    expect(
      description?.querySelector('[data-testid="assistant-connect-items"]')
    ).not.toBeNull();
  });

  it('initial focus is on Cancel, which comes before Connect', async () => {
    renderDialog();
    const cancel = screen.getByRole('button', { name: copy.cancel });
    const connect = screen.getByRole('button', { name: copy.connect });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    expect(
      cancel.compareDocumentPosition(connect) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('Cancel confirms nothing and reports the cancel', () => {
    const handlers = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: copy.cancel }));
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
    expect(handlers.onConfirm).not.toHaveBeenCalled();
  });

  it('Esc confirms nothing and reports the cancel', () => {
    const handlers = renderDialog();
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(handlers.onCancel).toHaveBeenCalledTimes(1);
    expect(handlers.onConfirm).not.toHaveBeenCalled();
  });

  it('Connect confirms', () => {
    const handlers = renderDialog();
    fireEvent.click(screen.getByRole('button', { name: copy.connect }));
    expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
  });

  describe('approval mode (Story 92.7)', () => {
    it('"Approve {name}?", rights only: no configuration or skills items', () => {
      renderDialog({ mode: 'approve', name: 'Other assistant' });
      expect(itemIds()).toEqual(['rights']);
      expect(
        screen.getByRole('alertdialog', {
          name: approveCopy.title.replace('{{name}}', 'Other assistant'),
        })
      ).toBeTruthy();
      expect(
        screen.getByText(copy.rights.replaceAll('{{name}}', 'Other assistant'))
      ).toBeTruthy();
      expect(screen.getByTestId('assistant-connect-dialog')).toHaveAttribute(
        'data-mode',
        'approve'
      );
    });

    it('the conditional sentences keep their order: switch, Codex, not tested', () => {
      renderDialog({
        mode: 'approve',
        name: 'ChatGPT desktop app',
        switchOff: true,
        sharesWithCodex: true,
        untested: true,
      });
      expect(itemIds()).toEqual([
        'rights',
        'globalSwitch',
        'codex',
        'notTested',
      ]);
    });

    it('the lede and the primary button use the approve wording', async () => {
      const handlers = renderDialog({ mode: 'approve', name: 'Cursor' });
      const description = document.getElementById(
        screen
          .getByRole('alertdialog')
          .getAttribute('aria-describedby') as string
      );
      expect(description).toHaveTextContent(
        approveCopy.lede.replace('{{name}}', 'Cursor')
      );
      expect(screen.queryByRole('button', { name: copy.connect })).toBeNull();
      const cancel = screen.getByRole('button', { name: copy.cancel });
      await waitFor(() => expect(document.activeElement).toBe(cancel));
      fireEvent.click(
        screen.getByRole('button', { name: approveCopy.confirm })
      );
      expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
    });
  });
});
