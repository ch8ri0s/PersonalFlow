// SPDX-License-Identifier: EUPL-1.2
/**
 * useModalPresence / useLayerPresence — while `open` is true the matching
 * counter holds +1; it is released on close or unmount and never double-counts
 * across re-renders (Story 86.2).
 */
import { renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  selectLayerOpen,
  selectModalOpen,
  useUIStore,
} from '../../../stores/uiStore';
import { useLayerPresence } from '../useLayerPresence';
import { useModalPresence } from '../useModalPresence';

const counts = () => {
  const { modalCount, layerCount } = useUIStore.getState();
  return { modalCount, layerCount };
};

const cases = [
  {
    name: 'useModalPresence',
    usePresence: useModalPresence,
    counter: 'modalCount',
    other: 'layerCount',
  },
  {
    name: 'useLayerPresence',
    usePresence: useLayerPresence,
    counter: 'layerCount',
    other: 'modalCount',
  },
] as const;

describe.each(cases)('$name', ({ usePresence, counter, other }) => {
  beforeEach(() => {
    useUIStore.setState({
      commandPaletteOpen: false,
      modalCount: 0,
      layerCount: 0,
    });
  });

  it('counts nothing while closed', () => {
    renderHook(() => usePresence(false));

    expect(counts()).toEqual({ modalCount: 0, layerCount: 0 });
  });

  it('holds +1 while open and never double-counts on re-render', () => {
    const { rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: true },
    });
    expect(counts()[counter]).toBe(1);

    rerender({ open: true });
    rerender({ open: true });
    expect(counts()[counter]).toBe(1);
    expect(counts()[other]).toBe(0);
  });

  it('releases on close and re-acquires on reopen', () => {
    const { rerender } = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: false },
    });

    rerender({ open: true });
    expect(counts()[counter]).toBe(1);

    rerender({ open: false });
    expect(counts()[counter]).toBe(0);

    rerender({ open: true });
    expect(counts()[counter]).toBe(1);
  });

  it('releases when unmounted while open', () => {
    const { unmount } = renderHook(() => usePresence(true));
    expect(counts()[counter]).toBe(1);

    unmount();
    expect(counts()[counter]).toBe(0);
  });

  it('counts nested callers 1 → 2 → 0', () => {
    const outer = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: true },
    });
    const inner = renderHook(({ open }) => usePresence(open), {
      initialProps: { open: true },
    });
    expect(counts()[counter]).toBe(2);

    inner.rerender({ open: false });
    expect(counts()[counter]).toBe(1);

    outer.unmount();
    expect(counts()[counter]).toBe(0);
  });

  it('nets +1 under StrictMode effect double-invocation', () => {
    const { unmount } = renderHook(() => usePresence(true), {
      wrapper: StrictMode,
    });
    expect(counts()[counter]).toBe(1);

    unmount();
    expect(counts()[counter]).toBe(0);
  });
});

describe('modal vs layer signals', () => {
  beforeEach(() => {
    useUIStore.setState({
      commandPaletteOpen: false,
      modalCount: 0,
      layerCount: 0,
    });
  });

  it('a popover and a menu open together never make selectModalOpen true', () => {
    const popover = renderHook(() => useLayerPresence(true));
    const menu = renderHook(() => useLayerPresence(true));

    expect(useUIStore.getState().layerCount).toBe(2);
    expect(selectLayerOpen(useUIStore.getState())).toBe(true);
    expect(selectModalOpen(useUIStore.getState())).toBe(false);

    popover.unmount();
    menu.unmount();

    expect(useUIStore.getState().layerCount).toBe(0);
    expect(selectLayerOpen(useUIStore.getState())).toBe(false);
    expect(selectModalOpen(useUIStore.getState())).toBe(false);
  });

  it('nested modals keep selectModalOpen true until the last one closes', () => {
    const dialogA = renderHook(({ open }) => useModalPresence(open), {
      initialProps: { open: true },
    });
    const dialogB = renderHook(({ open }) => useModalPresence(open), {
      initialProps: { open: true },
    });
    expect(selectModalOpen(useUIStore.getState())).toBe(true);

    dialogB.rerender({ open: false });
    expect(selectModalOpen(useUIStore.getState())).toBe(true);

    dialogA.rerender({ open: false });
    expect(useUIStore.getState().modalCount).toBe(0);
    expect(selectModalOpen(useUIStore.getState())).toBe(false);
  });
});
