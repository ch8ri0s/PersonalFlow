// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * The graph's context menus (Story 86.10): `EntityContextMenu` and
 * `EdgeContextMenu` are `role="menu"`s holding only `menuitem`s and
 * separators; the header (and the edge menu's evidence) sit outside the menu,
 * in the same positioned wrapper. The first item takes focus on open, and
 * again when re-targeted while open. ArrowDown / ArrowUp wrap, Home / End go
 * to the ends (DW-246). Focus leaving the menu closes it, so an open menu
 * always holds focus. Escape or an item action closes only the menu and
 * returns focus to the element focused before it opened — or to the graph
 * container when that element is gone (DW-247) — and Escape keeps the graph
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
import userEvent from '@testing-library/user-event';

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
  renderMenu: (
    onClose: () => void,
    at?: number,
    extra?: MenuExtras
  ) => React.ReactElement;
}

/** An item action spy and the focus fallback, for the item-chosen tests. */
interface MenuExtras {
  onAction?: () => void;
  /** Routed to the last item (Delete / Dismiss). */
  onLastAction?: () => void;
  getFocusFallback?: () => HTMLElement | null;
}

const MENUS: MenuCase[] = [
  {
    name: 'EntityContextMenu',
    renderMenu: (onClose, at = 10, extra = {}) => (
      <EntityContextMenu
        x={at}
        y={at}
        entity={ENTITY}
        onClose={onClose}
        onViewDetails={extra.onAction ?? vi.fn()}
        onNavigate={vi.fn()}
        onEdit={vi.fn()}
        onDelete={extra.onLastAction ?? vi.fn()}
        getFocusFallback={extra.getFocusFallback}
      />
    ),
  },
  {
    name: 'EdgeContextMenu',
    renderMenu: (onClose, at = 10, extra = {}) => (
      <EdgeContextMenu
        x={at}
        y={at}
        evidence="Met at Kickoff"
        onClose={onClose}
        onConfirm={extra.onAction ?? vi.fn()}
        onDismiss={extra.onLastAction ?? vi.fn()}
        getFocusFallback={extra.getFocusFallback}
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

  it('is a labelled menu of menuitems whose first item takes focus on open', () => {
    render(renderMenu(vi.fn()));

    const menu = screen.getByRole('menu');
    const items = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);
    expect(menu.getAttribute('aria-label')).toBeTruthy();
    expect(items.length).toBeGreaterThan(1);
  });

  it('holds only items and separators: the header sits outside the menu', () => {
    render(renderMenu(vi.fn()));

    const menu = screen.getByRole('menu');
    for (const child of Array.from(menu.children)) {
      // `<hr>` carries the implicit `separator` role.
      const role =
        child.getAttribute('role') ??
        (child.tagName === 'HR' ? 'separator' : null);
      expect(['menuitem', 'separator']).toContain(role);
    }
    // The header is in the same positioned wrapper, outside the menu.
    const header = menu.parentElement?.firstElementChild;
    expect(header).not.toBeNull();
    expect(menu.contains(header as Node)).toBe(false);
  });

  it('ArrowDown on the last item wraps to the first; ArrowUp on the first wraps to the last', () => {
    render(renderMenu(vi.fn()));
    const items = screen.getAllByRole('menuitem');
    const last = items[items.length - 1];

    fireEvent.keyDown(items[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(last, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
  });

  it('Home and End go to the first and last item, and consume the key', () => {
    render(renderMenu(vi.fn()));
    const items = screen.getAllByRole('menuitem');

    const endNotCancelled = fireEvent.keyDown(items[0], {
      key: 'End',
      cancelable: true,
    });
    expect(document.activeElement).toBe(items[items.length - 1]);
    expect(endNotCancelled).toBe(false);

    fireEvent.keyDown(items[items.length - 1], { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
  });

  it('a click on the header does not close the menu, and focus stays on an item', () => {
    const onClose = vi.fn();
    render(renderMenu(onClose));
    const wrapper = screen.getByRole('menu').parentElement as HTMLElement;
    const header = wrapper.firstElementChild as HTMLElement;

    // A real click on non-focusable header text focuses the wrapper.
    act(() => {
      wrapper.focus();
    });
    fireEvent.click(header);

    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getAllByRole('menuitem')[0]);
  });

  it('choosing an item runs it, closes the menu once and returns focus to the element focused before', () => {
    const onClose = vi.fn();
    const onAction = vi.fn();
    render(renderMenu(onClose, 10, { onAction }));

    fireEvent.click(screen.getAllByRole('menuitem')[0]);

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(before);
  });

  it('choosing the last item (Delete / Dismiss) runs it, closes the menu once and returns focus', () => {
    const onClose = vi.fn();
    const onLastAction = vi.fn();
    render(renderMenu(onClose, 10, { onLastAction }));
    const items = screen.getAllByRole('menuitem');

    fireEvent.click(items[items.length - 1]);

    expect(onLastAction).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(before);
  });

  it('choosing an item when the element focused before now refuses focus (disabled) focuses the graph container', () => {
    const container = document.createElement('div');
    container.tabIndex = -1;
    document.body.appendChild(container);
    const onClose = vi.fn();
    render(
      renderMenu(onClose, 10, {
        onAction: () => {
          before.disabled = true;
        },
        getFocusFallback: () => container,
      })
    );

    fireEvent.click(screen.getAllByRole('menuitem')[0]);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(container);
    container.remove();
  });

  it('choosing an item when the element focused before is gone focuses the graph container', () => {
    const container = document.createElement('div');
    container.tabIndex = -1;
    document.body.appendChild(container);
    const onClose = vi.fn();
    render(
      renderMenu(onClose, 10, {
        onAction: () => before.remove(),
        getFocusFallback: () => container,
      })
    );

    fireEvent.click(screen.getAllByRole('menuitem')[0]);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(container);
    container.remove();
  });

  it('Escape when focus was on <body> before the open focuses the graph container', () => {
    const container = document.createElement('div');
    container.tabIndex = -1;
    document.body.appendChild(container);
    before.blur();
    expect(document.activeElement).toBe(document.body);
    render(renderMenu(vi.fn(), 10, { getFocusFallback: () => container }));

    fireEvent.keyDown(screen.getAllByRole('menuitem')[0], { key: 'Escape' });

    expect(document.activeElement).toBe(container);
    container.remove();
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
    expect(menu.contains(document.activeElement)).toBe(true);
  });

  it('focus leaving the menu (Tab out) closes it', () => {
    const onClose = vi.fn();
    render(renderMenu(onClose));

    act(() => {
      before.focus();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Tab from the first item leaves the menu and closes it (items are not tab stops)', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(renderMenu(onClose));
    const items = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);
    for (const item of items) expect(item.tabIndex).toBe(-1);

    await user.tab();

    expect(items).not.toContain(document.activeElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('arrow keys held with Ctrl, Meta or Alt, or already consumed, do not move focus', () => {
    render(renderMenu(vi.fn()));
    const items = screen.getAllByRole('menuitem');

    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
      const notCancelled = fireEvent.keyDown(items[0], {
        key: 'ArrowDown',
        [modifier]: true,
        cancelable: true,
      });
      expect(notCancelled).toBe(true);
      expect(document.activeElement).toBe(items[0]);
    }

    const consume = (event: KeyboardEvent) => event.preventDefault();
    items[0].addEventListener('keydown', consume);
    fireEvent.keyDown(items[0], { key: 'End', cancelable: true });
    items[0].removeEventListener('keydown', consume);
    expect(document.activeElement).toBe(items[0]);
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
    expect(document.activeElement).toBe(screen.getAllByRole('menuitem')[0]);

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
    expect(screen.getByRole('menu').contains(document.activeElement)).toBe(
      false
    );

    // …then a second right-click re-targets the same instance.
    rerender(renderMenu(second, 40));

    const menu = screen.getByRole('menu');
    expect(document.activeElement).toBe(screen.getAllByRole('menuitem')[0]);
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

describe('EdgeContextMenu structure', () => {
  it('keeps the evidence outside the menu (a click on it keeps the menu open), describes the menu by it, and marks the divider a separator', () => {
    const onClose = vi.fn();
    render(
      <EdgeContextMenu
        x={10}
        y={10}
        evidence="Met at Kickoff"
        onClose={onClose}
        onConfirm={vi.fn()}
        onDismiss={vi.fn()}
      />
    );

    const menu = screen.getByRole('menu');
    const evidence = screen.getByText('Met at Kickoff');
    expect(menu.contains(evidence)).toBe(false);
    // A click on the evidence does not close the menu.
    fireEvent.mouseDown(evidence);
    fireEvent.click(evidence);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBe(menu);
    const describedBy = menu.getAttribute('aria-describedby');
    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy as string)).toBe(evidence);
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });
});

describe('EntityContextMenu structure', () => {
  it('marks the divider before Delete a separator inside the menu', () => {
    render(
      <EntityContextMenu
        x={10}
        y={10}
        entity={ENTITY}
        onClose={vi.fn()}
        onViewDetails={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const separator = screen.getByRole('separator');
    expect(screen.getByRole('menu').contains(separator)).toBe(true);
  });
});
