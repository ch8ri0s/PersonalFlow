// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant picker (Story 92.4): entry order and statuses, the "needs"
 * line per platform, the "not tested" note visible only on the focused or
 * picked entry (always in `aria-describedby`), scrollIntoView on focus, and
 * the cannot-connect line outside the list. Copy comes from the shipped
 * locale file. jsdom proves structure only, not layout.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, within, fireEvent } from '@testing-library/react';
import { AssistantPicker } from '../../../../src/renderer/src/components/assistant/AssistantPicker';
import type { AssistantPickerRow } from '../../../../src/renderer/src/ipc/operations';
import en from '../../../../src/renderer/src/i18n/locales/en.json';

const copy = en.onboarding.assistant;

function row(
  hostId: AssistantPickerRow['host_id'],
  labelHostId: AssistantPickerRow['label_host_id'],
  overrides: Partial<AssistantPickerRow> = {}
): AssistantPickerRow {
  return {
    host_id: hostId,
    label_host_id: labelHostId,
    verification: 'verified',
    registration: 'self',
    entry_present: null,
    ...overrides,
  };
}

const darwinRows = [
  row('claude-desktop', 'claude-desktop'),
  row('codex-cli', 'chatgpt-desktop'),
];
const win32Rows = darwinRows.map((r) => ({
  ...r,
  verification: 'not-verified' as const,
}));

function renderPicker(
  props: Partial<React.ComponentProps<typeof AssistantPicker>> = {}
) {
  const onPick = vi.fn();
  const utils = render(
    <>
      <h2 id="guide-title">{copy.title}</h2>
      <AssistantPicker
        rows={darwinRows}
        grants={[]}
        platform="darwin"
        onPick={onPick}
        labelledBy="guide-title"
        {...props}
      />
    </>
  );
  return { ...utils, onPick };
}

const button = (name: string) => screen.getByRole('button', { name });
const note = (id: string) => document.getElementById(`assistant-${id}-note`);

describe('AssistantPicker', () => {
  beforeEach(() => {
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
  });

  it('macOS: Claude Desktop, ChatGPT desktop, then Other last, each with a status and a needs line', () => {
    renderPicker();
    const list = screen.getByRole('list', { name: copy.title });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);

    const names = items.map(
      (item) => within(item).getAllByRole('button')[0].textContent
    );
    expect(names[0]).toContain('Claude Desktop');
    expect(names[1]).toContain('ChatGPT');
    expect(names[2]).toContain(copy.other);

    expect(button('Claude Desktop')).toHaveAccessibleDescription(
      expect.stringContaining(copy.needs.claudeDesktop.mac)
    );
    expect(within(items[0]).getByText(copy.statuses.supported)).toBeTruthy();
    expect(
      within(items[1]).getByText(copy.needs.chatgptDesktop.mac)
    ).toBeTruthy();
    expect(copy.needs.chatgptDesktop.mac).toMatch(/Free plan/);
    expect(within(items[1]).getByText(copy.statuses.supported)).toBeTruthy();
    expect(within(items[2]).getByText(copy.needs.other)).toBeTruthy();
    expect(within(items[2]).getByText(copy.statuses.notVerified)).toBeTruthy();
    // Only Other is untested on macOS.
    expect(note('claude-desktop')).toBeNull();
    expect(note('other')).not.toBeNull();
  });

  it('Windows: both named Not verified, ChatGPT line states no plan', () => {
    renderPicker({ rows: win32Rows, platform: 'win32' });
    const items = screen.getAllByRole('listitem');
    expect(within(items[0]).getByText(copy.statuses.notVerified)).toBeTruthy();
    expect(within(items[1]).getByText(copy.statuses.notVerified)).toBeTruthy();
    expect(
      within(items[1]).getByText(copy.needs.chatgptDesktop.windows)
    ).toBeTruthy();
    expect(copy.needs.chatgptDesktop.windows).not.toMatch(/plan/i);
  });

  it('the "not tested" note is visible only on the focused entry and stays described elsewhere', () => {
    renderPicker({ rows: win32Rows, platform: 'win32' });
    const ids = ['claude-desktop', 'codex-cli', 'other'];
    for (const id of ids) {
      expect(note(id)).toHaveClass('sr-only');
      expect(note(id)).toHaveTextContent(copy.notTested);
    }

    const chatgpt = screen.getAllByRole('button')[1];
    act(() => chatgpt.focus());
    expect(note('codex-cli')).not.toHaveClass('sr-only');
    expect(note('claude-desktop')).toHaveClass('sr-only');
    expect(note('other')).toHaveClass('sr-only');

    // Every entry keeps its note in its description, visible or not.
    for (const [index, id] of ids.entries()) {
      const describedBy =
        screen.getAllByRole('button')[index].getAttribute('aria-describedby') ??
        '';
      expect(describedBy.split(' ')).toContain(`assistant-${id}-note`);
    }

    act(() => chatgpt.blur());
    expect(note('codex-cli')).toHaveClass('sr-only');
  });

  it('the focused entry scrolls into view with block "nearest"', () => {
    renderPicker();
    const other = screen.getAllByRole('button')[2];
    act(() => other.focus());
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
    expect(scroll.mock.contexts.at(-1)).toBe(other.closest('li'));
  });

  it('a pick passes the entry and its route, and keeps the note visible on the picked entry', () => {
    const { onPick } = renderPicker({ rows: win32Rows, platform: 'win32' });
    const claude = screen.getAllByRole('button')[0];
    fireEvent.click(claude);
    expect(onPick).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'claude-desktop', route: 'confirm' })
    );
    act(() => claude.blur());
    expect(note('claude-desktop')).not.toHaveClass('sr-only');

    fireEvent.click(screen.getAllByRole('button')[2]);
    expect(onPick).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'other', route: 'copyableSetup' })
    );
  });

  it('Connected: an enabled codex-cli grant, routed to result, with no note', () => {
    const { onPick } = renderPicker({
      rows: win32Rows,
      platform: 'win32',
      grants: [{ hostId: 'codex-cli', state: 'enabled' }],
    });
    const items = screen.getAllByRole('listitem');
    expect(within(items[1]).getByText(copy.statuses.connected)).toBeTruthy();
    expect(note('codex-cli')).toBeNull();
    fireEvent.click(screen.getAllByRole('button')[1]);
    expect(onPick).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'codex-cli', route: 'result' })
    );
  });

  it('Manual setup + untested: status Manual setup, detail adds the copy-in line, note kept', () => {
    renderPicker({
      rows: [
        row('codex-cli', 'chatgpt-desktop', {
          registration: 'manual',
          verification: 'not-verified',
        }),
      ],
    });
    const item = screen.getAllByRole('listitem')[0];
    expect(within(item).getByText(copy.statuses.manualSetup)).toBeTruthy();
    expect(
      within(item).getByText(
        `${copy.needs.chatgptDesktop.mac} ${copy.manualSetupDetail}`
      )
    ).toBeTruthy();
    expect(note('codex-cli')).toHaveTextContent(copy.notTested);
  });

  it('Linux ([] rows): only Other, then the cannot-connect line outside the list', () => {
    renderPicker({ rows: [], platform: 'linux' });
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText(copy.other)).toBeTruthy();

    const line = screen.getByText(copy.cannotConnect);
    expect(list.contains(line)).toBe(false);
    expect(
      list.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });
});
