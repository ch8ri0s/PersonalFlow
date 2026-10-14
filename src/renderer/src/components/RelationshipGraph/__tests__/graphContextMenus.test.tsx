// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * The graph's context menus (Story 86.10): `EntityContextMenu` and
 * `EdgeContextMenu` are `role="menu"`s with `menuitem` items that take focus
 * on open, and again when re-targeted while open. Focus leaving the menu
 * closes it, so an open menu always holds focus. Escape closes only the menu,
 * returns focus to the element focused before it opened, and keeps the graph
 * selection: with the graph's Escape handler mounted, none of its clears run.
 * An Escape a layer above the menu already consumed leaves the menu open.
 */

import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';

import { EntityContextMenu } from '../EntityContextMenu';
import { EdgeContextMenu } from '../EdgeContextMenu';
import { useGraphEscape } from '../useGraphEscape';

vi.mock('../../../hooks', () => ({
  useTranslation: () => ({ tGraphMode: (key: string) => key }),
}));

const ENTITY = {
  label: 'Nora Vale',
  entityType: 'Contact',
  entityId: 'contact-1',
};

interface MenuCase {
  name: string;
  /** `at` is the menu position — a new one re-targets the open menu. */
  renderMenu: (onClose: () => void, at?: number) => React.ReactElement;
}

const MENUS: MenuCase[] = [
  {
    name: 'EntityContextMenu',
    renderMenu: (onClose, at = 10) => (
      <EntityContextMenu
        x={at}
        y={at}
        entity={ENTITY}
        onClose={onClose}
        onViewDetails={vi.fn()}
        onNavigate={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />
    ),
  },
  {
    name: 'EdgeContextMenu',
    renderMenu: (onClose, at = 10) => (
      <EdgeContextMenu
        x={at}
        y={at}
        evidence="Met at Kickoff"
        onClose={onClose}
        onConfirm={vi.fn()}
        onDismiss={vi.fn()}
      />
    ),
  },
];

/** Graph clears that all report "there was something to clear". */
function mountGraphEscape() {
  const clears = {
    clearIsolation: vi.fn(() => true),
    clearFocus: vi.fn(() => true),
    closeNodeDetail: vi.fn(() => true),
  };
  renderHook(() => useGraphEscape(clears));
  return clears;
}

function expectGraphUntouched(clears: ReturnType<typeof mountGraphEscape>) {
  expect(clears.clearIsolation).not.toHaveBeenCalled();
  expect(clears.clearFocus).not.toHaveBeenCalled();
  expect(clears.closeNodeDetail).not.toHaveBeenCalled();
}

describe.each(MENUS)('$name', ({ renderMenu }) => {
  let before: HTMLButtonElement;

  beforeEach(() => {
    before = document.createElement('button');
    before.textContent = 'before';
    document.body.appendChild(before);
    before.focus();
  });

  afterEach(() => {
    before.remove();
  });

  it('is a menu of menuitems that takes focus on open', () => {
    render(renderMenu(vi.fn()));

    const menu = screen.getByRole('menu');
    expect(document.activeElement).toBe(menu);
    expect(menu.getAttribute('aria-label')).toBeTruthy();
    expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(1);
  });

  it('Escape closes only the menu, restores focus and keeps the selection', () => {
    const clears = mountGraphEscape();
    const onClose = vi.fn();
    render(renderMenu(onClose));
    const menu = screen.getByRole('menu');

    const notCancelled = fireEvent.keyDown(menu, {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });

    // Once: the focus restore's focus-out does not close it a second time.
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(before);
    // The menu consumed the key.
    expect(notCancelled).toBe(false);
    expectGraphUntouched(clears);
  });

  it('an Escape a layer above already consumed leaves the menu open', () => {
    const onClose = vi.fn();
    render(renderMenu(onClose));
    const menu = screen.getByRole('menu');
    // A layer above the menu (the palette's Radix layer) consumes the press
    // before the menu's `document` listener sees it.
    const consume = (event: KeyboardEvent) => event.preventDefault();
    document.addEventListener('keydown', consume, { capture: true });

    fireEvent.keyDown(menu, { key: 'Escape', cancelable: true });
    document.removeEventListener('keydown', consume, { capture: true });

    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(menu);
  });

  it('focus leaving the menu (Tab out) closes it', () => {
    const onClose = vi.fn();
    render(renderMenu(onClose));

    act(() => {
      before.focus();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('focus moving to one of its items keeps it open', () => {
    const onClose = vi.fn();
    render(renderMenu(onClose));

    act(() => {
      screen.getAllByRole('menuitem')[0].focus();
    });

    expect(onClose).not.toHaveBeenCalled();
  });

  it('Tab out closes the menu, and the next Escape clears the graph normally', () => {
    const clears = mountGraphEscape();
    const Host = () => {
      const [open, setOpen] = useState(true);
      return open ? renderMenu(() => setOpen(false)) : null;
    };
    render(<Host />);
    expect(document.activeElement).toBe(screen.getByRole('menu'));

    act(() => {
      before.focus();
    });
    expect(screen.queryByRole('menu')).toBeNull();

    const notCancelled = fireEvent.keyDown(before, {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });

    expect(clears.clearFocus).toHaveBeenCalledTimes(1);
    expect(clears.clearIsolation).toHaveBeenCalledTimes(1);
    expect(notCancelled).toBe(false);
  });

  it('a re-targeted open menu takes focus again, and Escape still restores the original element', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(renderMenu(first));
    // Focus left the open menu (it closed; the host kept it mounted)…
    act(() => {
      document.body.focus();
      (document.activeElement as HTMLElement | null)?.blur();
    });
    expect(screen.getByRole('menu')).not.toBe(document.activeElement);

    // …then a second right-click re-targets the same instance.
    rerender(renderMenu(second, 40));

    const menu = screen.getByRole('menu');
    expect(document.activeElement).toBe(menu);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(second).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(before);
  });

  it('under StrictMode (the app root), Escape still restores the element focused before the open', () => {
    const onClose = vi.fn();
    render(<React.StrictMode>{renderMenu(onClose)}</React.StrictMode>);

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(before);
  });

  it('a re-render with a new onClose keeps the original focus to restore', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(renderMenu(first));
    rerender(renderMenu(second));

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(before);
  });

  it('other keys leave the menu open', () => {
    const onClose = vi.fn();
    render(renderMenu(onClose));

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Enter' });

    expect(onClose).not.toHaveBeenCalled();
  });

  it('a click outside closes it; a click inside does not', () => {
    const onClose = vi.fn();
    render(renderMenu(onClose));

    fireEvent.click(screen.getByRole('menu'));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(before);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not restore focus to an element that left the document', () => {
    const onClose = vi.fn();
    render(renderMenu(onClose));
    const menu = screen.getByRole('menu');
    before.remove();
    const focus = vi.spyOn(before, 'focus');

    fireEvent.keyDown(menu, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(focus).not.toHaveBeenCalled();
  });

  it('removes its listeners on unmount', () => {
    const onClose = vi.fn();
    const { unmount } = render(renderMenu(onClose));
    unmount();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.click(before);

    expect(onClose).not.toHaveBeenCalled();
  });
});
