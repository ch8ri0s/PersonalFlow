// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.5 — the LinkedIn column's small hooks: the 760px header rule
 * (`usePaneIconOnly`), the 1400px viewport flag (`useViewportCompact`) and
 * the inset arithmetic.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';

import {
  readIconOnlyThreshold,
  usePaneIconOnly,
} from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/usePaneIconOnly';
import { useViewportCompact } from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/useViewportCompact';
import { computeLinkedInColumnInset } from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/useLinkedInColumnInset';
import {
  computeStickyColumnHeight,
  useStickyColumnHeight,
} from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/useStickyColumnHeight';

class FakeResizeObserver {
  static last: FakeResizeObserver | null = null;
  constructor(readonly callback: () => void) {
    FakeResizeObserver.last = this;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

let paneWidth = 1000;

const originalRect = HTMLElement.prototype.getBoundingClientRect;
const originalResizeObserver = (globalThis as any).ResizeObserver;
const originalMatchMedia = globalThis.window.matchMedia;
const originalInnerWidth = Object.getOwnPropertyDescriptor(
  globalThis.window,
  'innerWidth'
);

afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = originalRect;
  (globalThis as any).ResizeObserver = originalResizeObserver;
  globalThis.window.matchMedia = originalMatchMedia;
  if (originalInnerWidth) {
    Object.defineProperty(globalThis.window, 'innerWidth', originalInnerWidth);
  }
});

beforeEach(() => {
  (globalThis as any).ResizeObserver = FakeResizeObserver;
  paneWidth = 1000;
  HTMLElement.prototype.getBoundingClientRect = function () {
    return { width: paneWidth, left: 0 } as DOMRect;
  };
});

const PaneProbe: React.FC = () => {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const iconOnly = usePaneIconOnly(node);
  return (
    <div ref={setNode} data-testid="pane" data-icon-only={String(iconOnly)} />
  );
};

describe('usePaneIconOnly', () => {
  it('is false at 760px and wider, true below, following the observer', () => {
    paneWidth = 760;
    render(<PaneProbe />);
    expect(screen.getByTestId('pane')).toHaveAttribute(
      'data-icon-only',
      'false'
    );

    paneWidth = 759;
    act(() => FakeResizeObserver.last!.callback());
    expect(screen.getByTestId('pane')).toHaveAttribute(
      'data-icon-only',
      'true'
    );

    paneWidth = 900;
    act(() => FakeResizeObserver.last!.callback());
    expect(screen.getByTestId('pane')).toHaveAttribute(
      'data-icon-only',
      'false'
    );
  });

  it('treats an unmeasured (0px) pane as wide', () => {
    paneWidth = 0;
    render(<PaneProbe />);
    expect(screen.getByTestId('pane')).toHaveAttribute(
      'data-icon-only',
      'false'
    );
  });

  it('reads the threshold token, falling back to 760', () => {
    const original = globalThis.getComputedStyle;
    const stub = (value: string) => {
      globalThis.getComputedStyle = (() => ({
        getPropertyValue: (name: string) =>
          name === '--shell-header-icon-only-threshold' ? value : '',
      })) as unknown as typeof getComputedStyle;
    };
    try {
      stub(' 800px');
      expect(readIconOnlyThreshold()).toBe(800);
      stub('');
      expect(readIconOnlyThreshold()).toBe(760);
    } finally {
      globalThis.getComputedStyle = original;
    }
  });
});

const CompactProbe: React.FC = () => (
  <div data-testid="compact" data-compact={String(useViewportCompact())} />
);

describe('useViewportCompact', () => {
  const original = globalThis.window.matchMedia;
  afterEach(() => {
    globalThis.window.matchMedia = original;
  });

  it('follows (min-width: 1400px) through matchMedia', () => {
    let wide = false;
    const listeners = new Set<() => void>();
    globalThis.window.matchMedia = vi.fn().mockImplementation((query) => {
      expect(query).toBe('(min-width: 1400px)');
      return {
        get matches() {
          return wide;
        },
        addEventListener: (_: string, cb: () => void) => listeners.add(cb),
        removeEventListener: (_: string, cb: () => void) =>
          listeners.delete(cb),
      };
    }) as unknown as typeof window.matchMedia;
    const { unmount } = render(<CompactProbe />);
    expect(screen.getByTestId('compact')).toHaveAttribute(
      'data-compact',
      'true'
    );
    wide = true;
    act(() => listeners.forEach((cb) => cb()));
    expect(screen.getByTestId('compact')).toHaveAttribute(
      'data-compact',
      'false'
    );
    unmount();
    expect(listeners.size).toBe(0);
  });

  it('falls back to innerWidth and resize without matchMedia', () => {
    (globalThis.window as any).matchMedia = undefined;
    Object.defineProperty(globalThis.window, 'innerWidth', {
      configurable: true,
      value: 1200,
    });
    render(<CompactProbe />);
    expect(screen.getByTestId('compact')).toHaveAttribute(
      'data-compact',
      'true'
    );
    Object.defineProperty(globalThis.window, 'innerWidth', {
      configurable: true,
      value: 1500,
    });
    act(() => {
      globalThis.window.dispatchEvent(new Event('resize'));
    });
    expect(screen.getByTestId('compact')).toHaveAttribute(
      'data-compact',
      'false'
    );
  });
});

describe('computeLinkedInColumnInset', () => {
  it('is the window right edge minus the column left edge, never negative', () => {
    expect(computeLinkedInColumnInset(1440, 1060)).toBe('380px');
    expect(computeLinkedInColumnInset(1024, 674)).toBe('350px');
    expect(computeLinkedInColumnInset(1024, 1030.4)).toBe('0px');
  });
});

describe('useStickyColumnHeight', () => {
  it('computes the visible height below the column top, minus the slot gap', () => {
    // Not yet stuck: the column starts 68px below <main>'s top.
    expect(
      computeStickyColumnHeight({
        mainTop: 52,
        mainBottom: 800,
        columnTop: 120,
        bottomGap: 16,
      })
    ).toBe(664);
    // Stuck at <main>'s top.
    expect(
      computeStickyColumnHeight({
        mainTop: 52,
        mainBottom: 800,
        columnTop: 52,
        bottomGap: 16,
      })
    ).toBe(732);
    expect(
      computeStickyColumnHeight({
        mainTop: 0,
        mainBottom: 10,
        columnTop: 40,
        bottomGap: 0,
      })
    ).toBe(0);
  });

  const Sticky: React.FC = () => {
    const [node, setNode] = useState<HTMLElement | null>(null);
    useStickyColumnHeight(node);
    return <aside ref={setNode} data-testid="sticky" />;
  };

  it('sets the column height from <main> and follows its scroll', () => {
    const main = document.createElement('main');
    main.id = 'shell-main';
    const slot = document.createElement('div');
    slot.setAttribute('data-slot-mode', 'classic');
    slot.style.paddingBottom = '16px';
    main.appendChild(slot);
    document.body.appendChild(main);
    let columnTop = 120;
    const originalStyle = globalThis.getComputedStyle;
    globalThis.getComputedStyle = ((el: Element) => ({
      paddingBottom: el === slot ? '16px' : '0px',
    })) as unknown as typeof getComputedStyle;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this === main) return { top: 52, bottom: 800 } as DOMRect;
      return { top: columnTop } as DOMRect;
    };
    try {
      render(<Sticky />, { container: slot });
      const sticky = screen.getByTestId('sticky');
      expect(sticky.style.height).toBe('664px');
      columnTop = 52;
      act(() => {
        main.dispatchEvent(new Event('scroll'));
      });
      expect(sticky.style.height).toBe('732px');
    } finally {
      globalThis.getComputedStyle = originalStyle;
      main.remove();
    }
  });

  it('leaves the height alone outside the shell', () => {
    render(<Sticky />);
    expect(screen.getByTestId('sticky').style.height).toBe('');
  });
});
