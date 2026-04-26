// SPDX-License-Identifier: EUPL-1.2
/**
 * useAiChatShortcut hook tests
 *
 * Story 38.5 AC #4: ⌘⇧A (Mac) / Ctrl+Shift+A (Win/Linux) toggles the
 * AI chat panel. The toggle calls uiStore.toggleAiAssistant.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAiChatShortcut } from '../../../../src/renderer/src/hooks/ui/useAiChatShortcut';

const toggleMock = vi.fn();

vi.mock('../../../../src/renderer/src/stores/uiStore', () => ({
  useUIStore: (selector: (s: unknown) => unknown) =>
    selector({ toggleAiAssistant: toggleMock }),
}));

// Hoisted to outer scope so it isn't redeclared on each describe
// invocation (Sonar: "Move function 'fireKey' to the outer scope").
function fireKey(
  key: string,
  options: { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean } = {}
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    metaKey: options.metaKey ?? false,
    ctrlKey: options.ctrlKey ?? false,
    shiftKey: options.shiftKey ?? false,
    bubbles: true,
    cancelable: true,
  });
  globalThis.dispatchEvent(event);
  return event;
}

describe('useAiChatShortcut', () => {
  beforeEach(() => {
    toggleMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('toggles on ⌘⇧A (Mac)', () => {
    renderHook(() => useAiChatShortcut());
    fireKey('a', { metaKey: true, shiftKey: true });
    expect(toggleMock).toHaveBeenCalledTimes(1);
  });

  it('toggles on Ctrl+Shift+A (Win/Linux)', () => {
    renderHook(() => useAiChatShortcut());
    fireKey('A', { ctrlKey: true, shiftKey: true });
    expect(toggleMock).toHaveBeenCalledTimes(1);
  });

  it('does not toggle without the shift modifier', () => {
    renderHook(() => useAiChatShortcut());
    fireKey('a', { metaKey: true });
    expect(toggleMock).not.toHaveBeenCalled();
  });

  it('does not toggle without a chord modifier', () => {
    renderHook(() => useAiChatShortcut());
    fireKey('a', { shiftKey: true });
    expect(toggleMock).not.toHaveBeenCalled();
  });

  it('does not toggle on other keys', () => {
    renderHook(() => useAiChatShortcut());
    fireKey('k', { metaKey: true, shiftKey: true });
    expect(toggleMock).not.toHaveBeenCalled();
  });

  it('calls preventDefault when the shortcut fires', () => {
    renderHook(() => useAiChatShortcut());
    const event = fireKey('a', { metaKey: true, shiftKey: true });
    expect(event.defaultPrevented).toBe(true);
  });

  it('removes the listener on unmount', () => {
    const { unmount } = renderHook(() => useAiChatShortcut());
    unmount();
    fireKey('a', { metaKey: true, shiftKey: true });
    expect(toggleMock).not.toHaveBeenCalled();
  });
});
