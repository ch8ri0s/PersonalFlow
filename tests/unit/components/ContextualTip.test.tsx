/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';

const { ContextualTip } =
  await import('../../../src/renderer/src/components/onboarding/ContextualTip');

describe('ContextualTip component', () => {
  let targetElement: HTMLDivElement;
  const mockOnDismiss = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    // Create a target element for the tip to anchor to
    targetElement = document.createElement('div');
    targetElement.setAttribute('data-tip-target', 'cmdK');
    targetElement.style.position = 'fixed';
    targetElement.style.top = '100px';
    targetElement.style.left = '200px';
    targetElement.style.width = '100px';
    targetElement.style.height = '40px';
    document.body.appendChild(targetElement);
  });

  afterEach(() => {
    if (targetElement && targetElement.parentNode) {
      document.body.removeChild(targetElement);
    }
  });

  it('renders tip message when target element exists', () => {
    render(
      <ContextualTip
        tipId="cmdK"
        message="Press Cmd+K to search"
        targetSelector='[data-tip-target="cmdK"]'
        position="bottom"
        onDismiss={mockOnDismiss}
      />
    );

    expect(screen.getByText('Press Cmd+K to search')).toBeInTheDocument();
  });

  it('renders with tooltip role', () => {
    render(
      <ContextualTip
        tipId="cmdK"
        message="Press Cmd+K to search"
        targetSelector='[data-tip-target="cmdK"]'
        position="bottom"
        onDismiss={mockOnDismiss}
      />
    );

    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  it('dismiss button calls onDismiss with tipId', () => {
    render(
      <ContextualTip
        tipId="cmdK"
        message="Press Cmd+K to search"
        targetSelector='[data-tip-target="cmdK"]'
        position="bottom"
        onDismiss={mockOnDismiss}
      />
    );

    const dismissButton = screen.getByTestId('dismiss-tip-cmdK');
    fireEvent.click(dismissButton);

    expect(mockOnDismiss).toHaveBeenCalledWith('cmdK');
  });

  it('"Got it" button calls onDismiss with tipId', () => {
    render(
      <ContextualTip
        tipId="cmdK"
        message="Press Cmd+K to search"
        targetSelector='[data-tip-target="cmdK"]'
        position="bottom"
        onDismiss={mockOnDismiss}
      />
    );

    const gotItButton = screen.getByTestId('got-it-cmdK');
    fireEvent.click(gotItButton);

    expect(mockOnDismiss).toHaveBeenCalledWith('cmdK');
  });

  it('keyboard Escape dismisses the tip', () => {
    render(
      <ContextualTip
        tipId="cmdK"
        message="Press Cmd+K to search"
        targetSelector='[data-tip-target="cmdK"]'
        position="bottom"
        onDismiss={mockOnDismiss}
      />
    );

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(mockOnDismiss).toHaveBeenCalledWith('cmdK');
  });

  it('renders nothing when target element does not exist', () => {
    render(
      <ContextualTip
        tipId="missing"
        message="This should not render"
        targetSelector='[data-tip-target="nonexistent"]'
        position="bottom"
        onDismiss={mockOnDismiss}
      />
    );

    expect(
      screen.queryByText('This should not render')
    ).not.toBeInTheDocument();
  });

  it('renders accessible dismiss button with aria-label', () => {
    render(
      <ContextualTip
        tipId="cmdK"
        message="Press Cmd+K to search"
        targetSelector='[data-tip-target="cmdK"]'
        position="bottom"
        onDismiss={mockOnDismiss}
      />
    );

    const dismissButton = screen.getByTestId('dismiss-tip-cmdK');
    expect(dismissButton).toHaveAttribute('aria-label', 'Got it');
  });

  it('has data-testid matching tipId', () => {
    render(
      <ContextualTip
        tipId="sidebar"
        message="Use the sidebar"
        targetSelector='[data-tip-target="cmdK"]'
        position="right"
        onDismiss={mockOnDismiss}
      />
    );

    expect(screen.getByTestId('contextual-tip-sidebar')).toBeInTheDocument();
  });
});
