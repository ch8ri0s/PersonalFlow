// SPDX-License-Identifier: EUPL-1.2
/**
 * useShellShortcuts — the shell's one keydown listener (Story 86.4, AD-107).
 *
 * ⌘K / Ctrl+K toggles the command palette, ⌘⇧A / Ctrl+Shift+A the AI chat
 * panel, from any target (text fields included), case-insensitively, with
 * `preventDefault()` when they act, and never for an event content already
 * handled. Carries the cases that lived in `useAiChatShortcut.test.ts` and in
 * `useCommandPalette.test.ts`'s keyboard and cleanup blocks.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  isPinShortcut,
  matchShellShortcut,
  useShellShortcuts,
} from '../../../../src/renderer/src/hooks/ui/useShellShortcuts';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';

const paletteOpen = () => useUIStore.getState().commandPaletteOpen;
const aiOpen = () => useUIStore.getState().aiAssistantOpen;

/** Dispatches a cancelable keydown on `target` (bubbling to `window`). */
function pressKey(
  init: KeyboardEventInit,
  target: EventTarget = window
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

describe('useShellShortcuts', () => {
  beforeEach(() => {
    useUIStore.setState({
      commandPaletteOpen: false,
      aiAssistantOpen: false,
      modalCount: 0,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  describe('⌘K / Ctrl+K — command palette', () => {
    it('toggles the palette on Cmd+K (metaKey) and prevents default', () => {
      renderHook(() => useShellShortcuts());

      const event = pressKey({ key: 'k', metaKey: true });

      expect(paletteOpen()).toBe(true);
      expect(event.defaultPrevented).toBe(true);
      expect(aiOpen()).toBe(false);
    });

    it('toggles the palette on Ctrl+K (ctrlKey)', () => {
      renderHook(() => useShellShortcuts());

      pressKey({ key: 'k', ctrlKey: true });

      expect(paletteOpen()).toBe(true);
    });

    it('matches the key case-insensitively (CapsLock)', () => {
      renderHook(() => useShellShortcuts());

      pressKey({ key: 'K', metaKey: true });

      expect(paletteOpen()).toBe(true);
    });

    it('closes the palette on a second press', () => {
      renderHook(() => useShellShortcuts());

      pressKey({ key: 'k', metaKey: true });
      expect(paletteOpen()).toBe(true);

      pressKey({ key: 'k', metaKey: true });
      expect(paletteOpen()).toBe(false);
    });

    it('closes a palette opened by the trigger', () => {
      renderHook(() => useShellShortcuts());
      act(() => {
        useUIStore.getState().setCommandPaletteOpen(true);
      });

      pressKey({ key: 'k', metaKey: true });

      expect(paletteOpen()).toBe(false);
    });

    it('fires from a focused text input — no text-entry guard', () => {
      renderHook(() => useShellShortcuts());
      const input = document.createElement('input');
      document.body.appendChild(input);
      input.focus();

      const event = pressKey({ key: 'k', metaKey: true }, input);

      expect(paletteOpen()).toBe(true);
      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('⌘⇧A / Ctrl+Shift+A — AI chat panel', () => {
    it('toggles the AI panel on ⌘⇧A (Mac) and prevents default', () => {
      renderHook(() => useShellShortcuts());

      const event = pressKey({ key: 'a', metaKey: true, shiftKey: true });

      expect(aiOpen()).toBe(true);
      expect(event.defaultPrevented).toBe(true);
      expect(paletteOpen()).toBe(false);
    });

    it('toggles the AI panel on Ctrl+Shift+A (Win/Linux, Shift gives "A")', () => {
      renderHook(() => useShellShortcuts());

      pressKey({ key: 'A', ctrlKey: true, shiftKey: true });

      expect(aiOpen()).toBe(true);
    });

    it('toggles back on a second press', () => {
      renderHook(() => useShellShortcuts());

      pressKey({ key: 'A', metaKey: true, shiftKey: true });
      pressKey({ key: 'A', metaKey: true, shiftKey: true });

      expect(aiOpen()).toBe(false);
    });

    it('fires from a focused textarea — no text-entry guard', () => {
      renderHook(() => useShellShortcuts());
      const textarea = document.createElement('textarea');
      document.body.appendChild(textarea);
      textarea.focus();

      const event = pressKey(
        { key: 'A', metaKey: true, shiftKey: true },
        textarea
      );

      expect(aiOpen()).toBe(true);
      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('events the shell leaves alone', () => {
    it('does nothing for a ⌘K content already handled (defaultPrevented)', () => {
      renderHook(() => useShellShortcuts());
      const consumer = document.createElement('div');
      document.body.appendChild(consumer);
      consumer.addEventListener('keydown', (event) => event.preventDefault());

      pressKey({ key: 'k', metaKey: true }, consumer);

      expect(paletteOpen()).toBe(false);
    });

    it('does nothing for a ⌘⇧A content already handled (defaultPrevented)', () => {
      renderHook(() => useShellShortcuts());
      const consumer = document.createElement('div');
      document.body.appendChild(consumer);
      consumer.addEventListener('keydown', (event) => event.preventDefault());

      pressKey({ key: 'a', metaKey: true, shiftKey: true }, consumer);

      expect(aiOpen()).toBe(false);
    });

    it.each([
      ['⌘J', { key: 'j', metaKey: true }],
      ['⌘⇧K', { key: 'K', metaKey: true, shiftKey: true }],
      ['⌘⌥K', { key: 'k', metaKey: true, altKey: true }],
      ['K without a modifier', { key: 'k' }],
      ['⌘A without Shift', { key: 'a', metaKey: true }],
      ['⇧A without ⌘/Ctrl', { key: 'A', shiftKey: true }],
      ['⌘⇧ another key', { key: 'B', metaKey: true, shiftKey: true }],
      ['a held ⌘K (auto-repeat)', { key: 'k', metaKey: true, repeat: true }],
      [
        'a held ⌘⇧A (auto-repeat)',
        { key: 'A', metaKey: true, shiftKey: true, repeat: true },
      ],
    ])('ignores %s and does not prevent default', (_label, init) => {
      renderHook(() => useShellShortcuts());

      const event = pressKey(init);

      expect(paletteOpen()).toBe(false);
      expect(aiOpen()).toBe(false);
      expect(event.defaultPrevented).toBe(false);
    });
  });

  it('toggles once for a held chord: the first press acts, the repeats do not', () => {
    renderHook(() => useShellShortcuts());

    pressKey({ key: 'k', metaKey: true });
    pressKey({ key: 'k', metaKey: true, repeat: true });
    pressKey({ key: 'k', metaKey: true, repeat: true });
    pressKey({ key: 'A', ctrlKey: true, shiftKey: true });
    pressKey({ key: 'A', ctrlKey: true, shiftKey: true, repeat: true });

    expect(paletteOpen()).toBe(true);
    expect(aiOpen()).toBe(true);
  });

  describe('one listener', () => {
    it('registers exactly one window keydown listener, in the bubble phase', () => {
      const addSpy = vi.spyOn(window, 'addEventListener');

      renderHook(() => useShellShortcuts());

      const keydownAdds = addSpy.mock.calls.filter(
        ([type]) => type === 'keydown'
      );
      expect(keydownAdds).toHaveLength(1);
      // No options / no `capture: true` — bubble phase.
      expect(keydownAdds[0]![2]).toBeUndefined();
    });

    it('keeps the same listener across re-renders', () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      const { rerender } = renderHook(() => useShellShortcuts());

      rerender();
      rerender();

      expect(
        addSpy.mock.calls.filter(([type]) => type === 'keydown')
      ).toHaveLength(1);
    });
  });

  describe('cleanup', () => {
    it('stops listening after unmount', () => {
      const { unmount } = renderHook(() => useShellShortcuts());
      unmount();

      pressKey({ key: 'k', metaKey: true });
      pressKey({ key: 'a', metaKey: true, shiftKey: true });

      expect(paletteOpen()).toBe(false);
      expect(aiOpen()).toBe(false);
    });

    it('removes the keydown listener it added', () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');

      const { unmount } = renderHook(() => useShellShortcuts());
      unmount();

      const added = addSpy.mock.calls.find(([type]) => type === 'keydown');
      expect(removeSpy).toHaveBeenCalledWith('keydown', added![1]);
    });
  });
});

describe('matchShellShortcut', () => {
  const keydown = (init: KeyboardEventInit) =>
    new KeyboardEvent('keydown', { cancelable: true, ...init });

  it.each([
    [{ key: 'k', metaKey: true }, 'commandPalette'],
    [{ key: 'K', ctrlKey: true }, 'commandPalette'],
    [{ key: 'a', metaKey: true, shiftKey: true }, 'aiAssistant'],
    [{ key: 'A', ctrlKey: true, shiftKey: true }, 'aiAssistant'],
    [{ key: 'k', metaKey: true, shiftKey: true }, null],
    [{ key: 'k', ctrlKey: true, altKey: true }, null],
    [{ key: 'j', metaKey: true }, null],
    [{ key: 'k' }, null],
    [{ key: 'a', shiftKey: true }, null],
  ] as const)('%o → %s', (init, expected) => {
    expect(matchShellShortcut(keydown(init))).toBe(expected);
  });

  it('returns null for an auto-repeat', () => {
    expect(
      matchShellShortcut(keydown({ key: 'k', ctrlKey: true, repeat: true }))
    ).toBeNull();
  });

  it('returns null for an event already defaultPrevented', () => {
    const event = keydown({ key: 'k', metaKey: true });
    event.preventDefault();

    expect(matchShellShortcut(event)).toBeNull();
  });

  it('returns null for a keydown without a string key', () => {
    const event = { metaKey: true, key: undefined } as unknown as KeyboardEvent;

    expect(matchShellShortcut(event)).toBeNull();
  });

  describe('t — new task (M9)', () => {
    const composerOpen = () => useUIStore.getState().taskComposer.open;

    beforeEach(() => {
      useUIStore.setState({
        taskComposer: { open: false, recordIds: [] },
      });
    });

    it('opens the task composer on a plain t and prevents default', () => {
      renderHook(() => useShellShortcuts());
      const event = pressKey({ key: 't' });
      expect(composerOpen()).toBe(true);
      expect(event.defaultPrevented).toBe(true);
    });

    it('matches case-insensitively (CapsLock)', () => {
      renderHook(() => useShellShortcuts());
      pressKey({ key: 'T' });
      expect(composerOpen()).toBe(true);
    });

    it.each([
      ['Cmd+T', { key: 't', metaKey: true }],
      ['Ctrl+T', { key: 't', ctrlKey: true }],
      ['Alt+T', { key: 't', altKey: true }],
      ['Shift+T', { key: 'T', shiftKey: true }],
      ['a held key', { key: 't', repeat: true }],
      ['another key', { key: 'x' }],
    ])('ignores %s', (_label, init) => {
      renderHook(() => useShellShortcuts());
      pressKey(init);
      expect(composerOpen()).toBe(false);
    });

    it.each([
      ['input', () => document.createElement('input')],
      ['textarea', () => document.createElement('textarea')],
      ['select', () => document.createElement('select')],
      [
        'contenteditable',
        () => {
          const el = document.createElement('div');
          el.setAttribute('contenteditable', 'true');
          return el;
        },
      ],
      [
        'textbox role',
        () => {
          const el = document.createElement('div');
          el.setAttribute('role', 'textbox');
          return el;
        },
      ],
    ])('does not fire while typing in a %s', (_label, make) => {
      renderHook(() => useShellShortcuts());
      const field = make();
      document.body.appendChild(field);
      pressKey({ key: 't' }, field);
      expect(composerOpen()).toBe(false);
    });

    it('does not fire while a modal or the command palette is open', () => {
      renderHook(() => useShellShortcuts());
      useUIStore.setState({ modalCount: 1 });
      pressKey({ key: 't' });
      expect(composerOpen()).toBe(false);

      useUIStore.setState({ modalCount: 0, commandPaletteOpen: true });
      pressKey({ key: 't' });
      expect(composerOpen()).toBe(false);
    });

    it('leaves an event content already handled alone', () => {
      renderHook(() => useShellShortcuts());
      const handler = (e: Event) => e.preventDefault();
      document.addEventListener('keydown', handler);
      pressKey({ key: 't' });
      document.removeEventListener('keydown', handler);
      expect(composerOpen()).toBe(false);
    });

    it('opens with no preselected record', () => {
      renderHook(() => useShellShortcuts());
      pressKey({ key: 't' });
      expect(useUIStore.getState().taskComposer.recordIds).toEqual([]);
    });
  });
});

describe('⌘B / Ctrl+B — the sidebar pin (Story 87.8)', () => {
  const sidebarMode = () => useUIStore.getState().sidebarMode;

  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({
      sidebarMode: 'rail',
      announcement: null,
      enhancementSidebarOpen: false,
      modalCount: 0,
      commandPaletteOpen: false,
    });
    useUIStore.getState().viewportResized(1200);
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it.each([
    ['Ctrl+B', { key: 'b', ctrlKey: true }],
    ['⌘B', { key: 'b', metaKey: true }],
    ['CapsLock', { key: 'B', ctrlKey: true }],
  ] as const)(
    '%s pins, prevents default and pressing again unpins',
    (_l, init) => {
      renderHook(() => useShellShortcuts());

      const event = pressKey(init);
      expect(event.defaultPrevented).toBe(true);
      expect(sidebarMode()).toBe('pinned');
      expect(useUIStore.getState().announcement?.key).toBe('sidebar.pinned');

      pressKey(init);
      expect(sidebarMode()).toBe('rail');
      expect(useUIStore.getState().announcement?.key).toBe('sidebar.unpinned');
    }
  );

  it('below 1024px it leaves the mode, announces too-narrow and still prevents default', () => {
    useUIStore.getState().viewportResized(1023);
    renderHook(() => useShellShortcuts());

    const event = pressKey({ key: 'b', ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(sidebarMode()).toBe('rail');
    expect(useUIStore.getState().announcement?.key).toBe(
      'sidebar.pinTooNarrow'
    );
  });

  it('while the LinkedIn column holds the rail it announces blocked-by-column', () => {
    useUIStore.setState({ enhancementSidebarOpen: true });
    renderHook(() => useShellShortcuts());

    pressKey({ key: 'b', metaKey: true });
    expect(sidebarMode()).toBe('rail');
    expect(useUIStore.getState().announcement?.key).toBe(
      'sidebar.pinBlockedByColumn'
    );
  });

  it.each([
    ['Alt held', { key: 'b', ctrlKey: true, altKey: true }],
    ['Shift held', { key: 'b', ctrlKey: true, shiftKey: true }],
    ['both Meta and Ctrl', { key: 'b', ctrlKey: true, metaKey: true }],
    ['no modifier', { key: 'b' }],
    ['an auto-repeat', { key: 'b', ctrlKey: true, repeat: true }],
    ['an IME composition', { key: 'b', ctrlKey: true, isComposing: true }],
    ['another key', { key: 'n', ctrlKey: true }],
  ] as const)('ignores %s', (_label, init) => {
    renderHook(() => useShellShortcuts());

    const event = pressKey(init);
    expect(event.defaultPrevented).toBe(false);
    expect(sidebarMode()).toBe('rail');
    expect(useUIStore.getState().announcement).toBeNull();
  });

  it.each([
    ['a text field', () => document.createElement('input')],
    [
      'a rich-text editor',
      () => {
        const editor = document.createElement('div');
        editor.className = 'ProseMirror';
        editor.setAttribute('contenteditable', 'true');
        const inner = document.createElement('p');
        editor.append(inner);
        document.body.append(editor);
        return inner;
      },
    ],
  ])('ignores Ctrl+B from %s, so the editor still bolds', (_label, make) => {
    const target = make();
    if (!target.isConnected) document.body.append(target);
    renderHook(() => useShellShortcuts());

    const event = pressKey({ key: 'b', ctrlKey: true }, target);
    expect(event.defaultPrevented).toBe(false);
    expect(sidebarMode()).toBe('rail');
  });

  it('ignores it while a modal or the palette is open', () => {
    renderHook(() => useShellShortcuts());

    useUIStore.setState({ modalCount: 1 });
    expect(pressKey({ key: 'b', ctrlKey: true }).defaultPrevented).toBe(false);
    useUIStore.setState({ modalCount: 0, commandPaletteOpen: true });
    expect(pressKey({ key: 'b', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(sidebarMode()).toBe('rail');
  });

  it('ignores an event already defaultPrevented', () => {
    renderHook(() => useShellShortcuts());
    const event = new KeyboardEvent('keydown', {
      key: 'b',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    event.preventDefault();
    act(() => {
      window.dispatchEvent(event);
    });
    expect(sidebarMode()).toBe('rail');
  });

  it('isPinShortcut rejects a keydown without a string key', () => {
    const event = { ctrlKey: true, key: undefined } as unknown as KeyboardEvent;
    expect(isPinShortcut(event)).toBe(false);
  });
});
