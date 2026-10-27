// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 87.8 — `statusSlice.announce`, the pin selectors and the guarded,
 * announcing `togglePinned` (AD-104, AD-111).
 */
import { beforeEach, describe, expect, it } from 'vitest';

import {
  NAV_DEFAULT_PINNED_MIN_WIDTH,
  NAV_PIN_MIN_WIDTH,
  PIN_BLOCKED_ANNOUNCEMENT,
} from '../ui/navRailSlice';
import {
  selectAnnouncement,
  selectNavRailState,
  selectPinAvailable,
  selectPinBlockReason,
  selectPinPressed,
  useUIStore,
} from '../uiStore';

const MODE_KEY = 'personalflow:sidebarMode';

const store = () => useUIStore.getState();
const announcedKey = () => selectAnnouncement(store())?.key;

/** Puts the store at `width` with the LinkedIn column open or closed. */
const at = (width: number, columnOpen = false) => {
  store().viewportResized(width);
  useUIStore.setState({ enhancementSidebarOpen: columnOpen });
};

beforeEach(() => {
  localStorage.clear();
  useUIStore.setState({
    sidebarMode: 'rail',
    announcement: null,
    hoverExpanded: false,
    focusLatch: false,
    enhancementSidebarOpen: false,
  });
  at(1200);
});

describe('statusSlice.announce', () => {
  it('starts with no announcement', () => {
    useUIStore.setState({ announcement: null });
    expect(selectAnnouncement(store())).toBeNull();
  });

  it('stores { id, key, params } with a fresh id on every call', () => {
    store().announce('sidebar.pinned');
    const first = selectAnnouncement(store());
    expect(first).toEqual({
      id: expect.any(Number),
      key: 'sidebar.pinned',
      params: undefined,
    });

    store().announce('sidebar.pinned');
    const second = selectAnnouncement(store());
    expect(second?.key).toBe('sidebar.pinned');
    expect(second?.id).not.toBe(first?.id);

    // A reset to null never restarts the ids.
    useUIStore.setState({ announcement: null });
    store().announce('sidebar.pinned');
    const third = selectAnnouncement(store());
    expect(third!.id).toBeGreaterThan(second!.id);

    store().announce('activity.statusRunning', { count: 2 });
    expect(selectAnnouncement(store())).toMatchObject({
      key: 'activity.statusRunning',
      params: { count: 2 },
    });
  });
});

describe('pin selectors', () => {
  it.each([
    [1023, false, 'too-narrow'],
    [1023, true, 'too-narrow'],
    [1024, false, null],
    [1024, true, 'linkedin-column'],
    [1399, false, null],
    [1399, true, 'linkedin-column'],
    [1400, false, null],
    [1400, true, null],
  ] as const)(
    'at %ipx with the column open=%s the block reason is %s',
    (width, columnOpen, reason) => {
      at(width, columnOpen);
      expect(selectPinBlockReason(store())).toBe(reason);
      expect(selectPinAvailable(store())).toBe(reason === null);
    }
  );

  it('uses the shell breakpoints', () => {
    expect(NAV_PIN_MIN_WIDTH).toBe(1024);
    expect(NAV_DEFAULT_PINNED_MIN_WIDTH).toBe(1400);
  });

  it('pressed reads the stored intent, even while pinned is withheld', () => {
    useUIStore.setState({ sidebarMode: 'pinned' });
    at(1023);
    expect(selectNavRailState(store())).toBe('rail');
    expect(selectPinPressed(store())).toBe(true);
    useUIStore.setState({ sidebarMode: 'rail' });
    expect(selectPinPressed(store())).toBe(false);
  });
});

describe('togglePinned', () => {
  it('pins at 1200px, writes the pref and announces sidebar.pinned', () => {
    store().togglePinned();
    expect(store().sidebarMode).toBe('pinned');
    expect(localStorage.getItem(MODE_KEY)).toBe('pinned');
    expect(announcedKey()).toBe('sidebar.pinned');
  });

  it('unpins and announces sidebar.unpinned', () => {
    useUIStore.setState({ sidebarMode: 'pinned' });
    store().togglePinned();
    expect(store().sidebarMode).toBe('rail');
    expect(localStorage.getItem(MODE_KEY)).toBe('rail');
    expect(announcedKey()).toBe('sidebar.unpinned');
  });

  it('pinning from hover-expanded keeps the expanded width (pinned)', () => {
    useUIStore.setState({ hoverExpanded: true });
    expect(selectNavRailState(store())).toBe('hover-expanded');
    store().togglePinned();
    expect(selectNavRailState(store())).toBe('pinned');
  });

  it.each([
    ['too narrow', 1023, false, 'sidebar.pinTooNarrow'],
    ['held by the column', 1200, true, 'sidebar.pinBlockedByColumn'],
    ['too narrow with the column open', 1023, true, 'sidebar.pinTooNarrow'],
  ] as const)(
    'while %s it leaves sidebarMode, writes nothing and announces %s',
    (_label, width, columnOpen, key) => {
      at(width, columnOpen);
      store().togglePinned();
      expect(store().sidebarMode).toBe('rail');
      expect(localStorage.getItem(MODE_KEY)).toBeNull();
      expect(announcedKey()).toBe(key);

      // A stored pinned is kept too.
      useUIStore.setState({ sidebarMode: 'pinned' });
      store().togglePinned();
      expect(store().sidebarMode).toBe('pinned');
    }
  );

  it('a kept pinned applies again once the block lifts', () => {
    useUIStore.setState({ sidebarMode: 'pinned' });
    at(1023);
    store().togglePinned();
    expect(selectNavRailState(store())).toBe('rail');
    at(1024);
    expect(selectNavRailState(store())).toBe('pinned');
  });

  it('maps each block reason to its key', () => {
    expect(PIN_BLOCKED_ANNOUNCEMENT).toEqual({
      'too-narrow': 'sidebar.pinTooNarrow',
      'linkedin-column': 'sidebar.pinBlockedByColumn',
    });
  });
});
