// SPDX-License-Identifier: EUPL-1.2
/**
 * AiChatSidebar shell tests (Story 38.5 close-out).
 *
 * The heavy chat body (AIContextualChat) is mocked — these tests cover
 * the shell contract: landmark a11y, close behaviours (button +
 * Escape), width persistence, and focus management (input on open,
 * trigger on close).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, renderHook, screen, fireEvent } from '@testing-library/react';
import { AiChatSidebar } from '../../../../src/renderer/src/components/AiChatSidebar';
import { useGraphEscape } from '../../../../src/renderer/src/components/RelationshipGraph/useGraphEscape';

vi.mock(
  '../../../../src/renderer/src/components/AIAssistant/components/AIContextualChat',
  () => ({
    default: () => (
      <div data-testid="mock-contextual-chat">
        <input data-testid="mock-chat-input" />
      </div>
    ),
  })
);

const STORAGE_KEY = 'personalflow:aiChatSidebarWidth';

describe('AiChatSidebar', () => {
  beforeEach(() => {
    globalThis.localStorage?.removeItem(STORAGE_KEY);
  });

  it('renders a labelled aside landmark with the chat body', () => {
    render(<AiChatSidebar onClose={vi.fn()} />);
    const aside = screen.getByRole('complementary');
    expect(aside).toHaveAttribute('aria-label');
    expect(screen.getByTestId('mock-contextual-chat')).toBeInTheDocument();
  });

  it('calls onClose when the close button is clicked', () => {
    const onClose = vi.fn();
    render(<AiChatSidebar onClose={onClose} />);
    const closeButton = screen.getByRole('button', { name: /close|fermer/i });
    fireEvent.click(closeButton);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape when focus is inside the panel', () => {
    const onClose = vi.fn();
    render(<AiChatSidebar onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole('complementary'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not close on other keys', () => {
    const onClose = vi.fn();
    render(<AiChatSidebar onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole('complementary'), { key: 'Enter' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('restores a persisted width from localStorage', () => {
    globalThis.localStorage?.setItem(STORAGE_KEY, '512');
    render(<AiChatSidebar onClose={vi.fn()} />);
    const aside = screen.getByRole('complementary') as HTMLElement;
    expect(aside.style.width).toBe('512px');
  });

  it('falls back to the default width when the stored value is out of range', () => {
    globalThis.localStorage?.setItem(STORAGE_KEY, '9999');
    render(<AiChatSidebar onClose={vi.fn()} />);
    const aside = screen.getByRole('complementary') as HTMLElement;
    expect(aside.style.width).toBe('384px');
  });

  it('focuses the message input on open', () => {
    render(<AiChatSidebar onClose={vi.fn()} />);
    expect(screen.getByTestId('mock-chat-input')).toHaveFocus();
  });

  it('returns focus to the trigger element on unmount (AC #6)', () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    const triggerRef = { current: trigger };
    const { unmount } = render(
      <AiChatSidebar onClose={vi.fn()} triggerRef={triggerRef} />
    );
    unmount();
    expect(trigger).toHaveFocus();
    trigger.remove();
  });

  // Story 86.10: the graph's Escape is a `window` capture listener, so the
  // panel's `stopPropagation()` cannot shield the graph — the marker does.
  it('marks its aside as a shell panel', () => {
    render(<AiChatSidebar onClose={vi.fn()} />);
    expect(screen.getByRole('complementary')).toHaveAttribute(
      'data-shell-panel'
    );
  });

  it('Escape in the chat input closes the chat and leaves the graph alone', () => {
    const clears = {
      clearIsolation: vi.fn(() => true),
      clearFocus: vi.fn(() => true),
      closeNodeDetail: vi.fn(() => true),
    };
    renderHook(() => useGraphEscape(clears));
    const onClose = vi.fn();
    render(<AiChatSidebar onClose={onClose} />);
    const input = screen.getByTestId('mock-chat-input');
    expect(input).toHaveFocus();

    const notCancelled = fireEvent.keyDown(input, {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(clears.clearIsolation).not.toHaveBeenCalled();
    expect(clears.clearFocus).not.toHaveBeenCalled();
    expect(clears.closeNodeDetail).not.toHaveBeenCalled();
    expect(notCancelled).toBe(true);
  });
});
