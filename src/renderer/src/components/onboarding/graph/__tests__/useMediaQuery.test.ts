// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 93.2 — `useMediaQuery` follows its query's `change` events both ways.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMediaQuery } from '../useMediaQuery';

const originalMatchMedia = window.matchMedia;

describe('useMediaQuery', () => {
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it('updates when the query starts and stops matching', () => {
    let matches = false;
    let listener: (() => void) | null = null;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      get matches() {
        return matches;
      },
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_type: string, onChange: () => void) => {
        listener = onChange;
      },
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const { result } = renderHook(() => useMediaQuery('(min-width: 800px)'));
    expect(result.current).toBe(false);
    expect(listener).not.toBeNull();

    act(() => {
      matches = true;
      listener?.();
    });
    expect(result.current).toBe(true);

    act(() => {
      matches = false;
      listener?.();
    });
    expect(result.current).toBe(false);
  });
});
