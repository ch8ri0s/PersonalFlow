// SPDX-License-Identifier: EUPL-1.2
/**
 * navRailSlice — the one owner of the left sidebar's state (Story 86.1):
 * default, legacy `sidebarCollapsed` migration, `togglePinned` persistence and
 * `selectNavRailState`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  NAV_DEFAULT_PINNED_MIN_WIDTH,
  NAV_PIN_MIN_WIDTH,
  getInitialExpandOnHover,
  getInitialSidebarMode,
  viewportFlags,
  migrateLegacySidebarCollapsed,
  sidebarModeSchema,
} from '../ui/navRailSlice';
import {
  selectExpandOnHover,
  selectLinkedInHoldsRail,
  selectNavRailState,
  selectSidebarTransitioning,
  selectViewportCompact,
  useUIStore,
} from '../uiStore';
import type { UIStore } from '../uiStore';

const MODE_KEY = 'personalflow:sidebarMode';
const LEGACY_KEY = 'personalflow:sidebarCollapsed';
const HOVER_KEY = 'personalflow:sidebarExpandOnHover';

// ── Storage substitution helpers ────────────────────────────────────────────
const realStorage = window.localStorage;

const installStorage = (storage: unknown) =>
  Object.defineProperty(window, 'localStorage', {
    value: storage,
    writable: true,
    configurable: true,
  });

/**
 * In-memory Storage that records every write and remove, in order, so tests
 * can assert "nothing written" and "write before remove".
 */
const createRecordingStorage = (
  initial: Record<string, string> = {},
  { failWrites = false }: { failWrites?: boolean } = {}
) => {
  const data = new Map(Object.entries(initial));
  const ops: string[] = [];
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (failWrites) throw new DOMException('full', 'QuotaExceededError');
      ops.push(`set ${key}=${value}`);
      data.set(key, String(value));
    },
    removeItem: (key: string) => {
      ops.push(`remove ${key}`);
      data.delete(key);
    },
    clear: () => data.clear(),
  };
  installStorage(storage);
  return { data, ops };
};

describe('navRailSlice', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    installStorage(realStorage);
    localStorage.clear();
  });

  it('exports the shell breakpoints', () => {
    expect(NAV_PIN_MIN_WIDTH).toBe(1024);
    expect(NAV_DEFAULT_PINNED_MIN_WIDTH).toBe(1400);
  });

  it('exports the sidebarMode schema (rail | pinned)', () => {
    expect(sidebarModeSchema.options).toEqual(['rail', 'pinned']);
  });

  // ---------------------------------------------------------------------------
  // Initial sidebarMode
  // ---------------------------------------------------------------------------
  describe('initial sidebarMode', () => {
    it('defaults to pinned on a fresh install and writes nothing', () => {
      const { data, ops } = createRecordingStorage();

      expect(getInitialSidebarMode()).toBe('pinned');
      expect(ops).toEqual([]);
      expect(data.size).toBe(0);
    });

    it.each(['rail', 'pinned'] as const)(
      'reads a stored %s preference',
      (stored) => {
        const { ops } = createRecordingStorage({ [MODE_KEY]: stored });

        expect(getInitialSidebarMode()).toBe(stored);
        expect(ops).toEqual([]);
      }
    );

    it('falls back to pinned for an invalid stored value and writes nothing', () => {
      const { data, ops } = createRecordingStorage({ [MODE_KEY]: 'bogus' });

      expect(getInitialSidebarMode()).toBe('pinned');
      expect(ops).toEqual([]);
      expect(data.get(MODE_KEY)).toBe('bogus');
    });

    it('falls back to pinned when storage throws', () => {
      const deny = (): never => {
        throw new DOMException('denied', 'SecurityError');
      };
      installStorage({ getItem: deny, setItem: deny, removeItem: deny });

      expect(getInitialSidebarMode()).toBe('pinned');
    });
  });

  // ---------------------------------------------------------------------------
  // Legacy personalflow:sidebarCollapsed migration
  // ---------------------------------------------------------------------------
  describe('legacy sidebarCollapsed migration', () => {
    it('maps true to rail: writes sidebarMode first, then removes the legacy key', () => {
      const { data, ops } = createRecordingStorage({ [LEGACY_KEY]: 'true' });

      expect(getInitialSidebarMode()).toBe('rail');
      expect(ops).toEqual([`set ${MODE_KEY}=rail`, `remove ${LEGACY_KEY}`]);
      expect(data.has(LEGACY_KEY)).toBe(false);
    });

    it('maps false to pinned: writes sidebarMode first, then removes the legacy key', () => {
      const { data, ops } = createRecordingStorage({ [LEGACY_KEY]: 'false' });

      expect(getInitialSidebarMode()).toBe('pinned');
      expect(ops).toEqual([`set ${MODE_KEY}=pinned`, `remove ${LEGACY_KEY}`]);
      expect(data.get(MODE_KEY)).toBe('pinned');
    });

    it('writes and removes nothing when the legacy key is absent', () => {
      const { ops } = createRecordingStorage();

      migrateLegacySidebarCollapsed();

      expect(ops).toEqual([]);
    });

    it('writes and removes nothing for an invalid legacy value', () => {
      const { data, ops } = createRecordingStorage({ [LEGACY_KEY]: 'yes' });

      expect(getInitialSidebarMode()).toBe('pinned');
      expect(ops).toEqual([]);
      expect(data.get(LEGACY_KEY)).toBe('yes');
    });

    it('runs at most once — a later init keeps the user’s newer choice', () => {
      const { data, ops } = createRecordingStorage({ [LEGACY_KEY]: 'true' });

      expect(getInitialSidebarMode()).toBe('rail');
      // The user pins the sidebar after the upgrade.
      data.set(MODE_KEY, 'pinned');

      expect(getInitialSidebarMode()).toBe('pinned');
      expect(ops).toEqual([`set ${MODE_KEY}=rail`, `remove ${LEGACY_KEY}`]);
    });

    it('keeps a valid stored sidebarMode when both keys are present', () => {
      // A baseline build sharing userData rewrites the legacy key on toggle.
      const { data, ops } = createRecordingStorage({
        [MODE_KEY]: 'pinned',
        [LEGACY_KEY]: 'true',
      });

      expect(getInitialSidebarMode()).toBe('pinned');
      expect(ops).toEqual([`remove ${LEGACY_KEY}`]);
      expect(data.get(MODE_KEY)).toBe('pinned');
    });

    it('keeps the legacy key when the new key cannot be written', () => {
      const { data, ops } = createRecordingStorage(
        { [LEGACY_KEY]: 'true' },
        { failWrites: true }
      );

      // The migrated mode still applies this launch.
      expect(getInitialSidebarMode()).toBe('rail');
      expect(ops).toEqual([]);
      expect(data.get(LEGACY_KEY)).toBe('true');
    });

    it('runs in the slice initialiser when the store is created', async () => {
      localStorage.setItem(LEGACY_KEY, 'true');
      vi.resetModules();

      const { useUIStore: freshStore } = await import('../uiStore');

      expect(freshStore.getState().sidebarMode).toBe('rail');
      expect(localStorage.getItem(MODE_KEY)).toBe('rail');
      expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
    });

    it('creates the store pinned, with storage untouched, on a fresh install', async () => {
      vi.resetModules();

      const { useUIStore: freshStore } = await import('../uiStore');

      expect(freshStore.getState().sidebarMode).toBe('pinned');
      expect(localStorage).toHaveLength(0);
    });

    it('creates the store from a stored rail preference, with storage untouched', async () => {
      localStorage.setItem(MODE_KEY, 'rail');
      vi.resetModules();

      const { useUIStore: freshStore } = await import('../uiStore');

      expect(freshStore.getState().sidebarMode).toBe('rail');
      expect(localStorage.getItem(MODE_KEY)).toBe('rail');
      expect(localStorage).toHaveLength(1);
    });
  });

  // ---------------------------------------------------------------------------
  // togglePinned + selectNavRailState
  // ---------------------------------------------------------------------------
  describe('togglePinned', () => {
    beforeEach(() => {
      useUIStore.setState({ sidebarMode: 'pinned' });
    });

    it('flips sidebarMode and persists it as a raw string', () => {
      useUIStore.getState().togglePinned();
      expect(useUIStore.getState().sidebarMode).toBe('rail');
      expect(localStorage.getItem(MODE_KEY)).toBe('rail');

      useUIStore.getState().togglePinned();
      expect(useUIStore.getState().sidebarMode).toBe('pinned');
      expect(localStorage.getItem(MODE_KEY)).toBe('pinned');
    });

    it('persists a value the next launch reads back', () => {
      useUIStore.getState().togglePinned();

      expect(getInitialSidebarMode()).toBe('rail');
    });

    it('still flips the in-memory state when storage throws', () => {
      const deny = (): never => {
        throw new DOMException('full', 'QuotaExceededError');
      };
      installStorage({ getItem: deny, setItem: deny, removeItem: deny });

      expect(() => useUIStore.getState().togglePinned()).not.toThrow();
      expect(useUIStore.getState().sidebarMode).toBe('rail');
    });
  });

  describe('selectNavRailState', () => {
    const stateWith = (sidebarMode: string) =>
      ({ sidebarMode }) as unknown as UIStore;

    it('returns pinned when sidebarMode is pinned', () => {
      expect(selectNavRailState(stateWith('pinned'))).toBe('pinned');
    });

    it('returns rail when sidebarMode is rail', () => {
      expect(selectNavRailState(stateWith('rail'))).toBe('rail');
    });

    it('returns rail for any other value', () => {
      expect(selectNavRailState(stateWith('bogus'))).toBe('rail');
    });

    it('tracks togglePinned on the live store', () => {
      useUIStore.setState({ sidebarMode: 'pinned' });
      useUIStore.getState().togglePinned();

      expect(selectNavRailState(useUIStore.getState())).toBe('rail');
    });
  });

  // ---------------------------------------------------------------------------
  // Story 87.6 — expandOnHover, facts, commits, viewport, the derived state
  // ---------------------------------------------------------------------------
  describe('expandOnHover', () => {
    it('defaults to true and writes nothing', () => {
      const { ops } = createRecordingStorage();

      expect(getInitialExpandOnHover()).toBe(true);
      expect(ops).toEqual([]);
    });

    it.each([
      ['true', true],
      ['false', false],
      ['bogus', true],
    ] as const)('reads a stored %s as %s', (stored, expected) => {
      createRecordingStorage({ [HOVER_KEY]: stored });

      expect(getInitialExpandOnHover()).toBe(expected);
    });

    it('setExpandOnHover writes the raw boolean through', () => {
      useUIStore.getState().setExpandOnHover(false);
      expect(selectExpandOnHover(useUIStore.getState())).toBe(false);
      expect(localStorage.getItem(HOVER_KEY)).toBe('false');

      useUIStore.getState().setExpandOnHover(true);
      expect(localStorage.getItem(HOVER_KEY)).toBe('true');
      expect(getInitialExpandOnHover()).toBe(true);
    });
  });

  describe('intents record facts only', () => {
    beforeEach(() => {
      useUIStore.setState({
        pointerInside: false,
        focusInside: false,
        holdCount: 0,
        hoverExpanded: false,
        focusLatch: false,
        transitioning: false,
      });
    });

    it('never set hoverExpanded, focusLatch or transitioning', () => {
      const s = useUIStore.getState();
      s.pointerEntered();
      s.focusEntered(true, true);
      s.holdOpen();
      s.escapePressed();
      const after = useUIStore.getState();
      expect(after.pointerInside).toBe(true);
      expect(after.focusInside).toBe(true);
      expect(after.holdCount).toBe(1);
      expect(after.hoverExpanded).toBe(false);
      expect(after.focusLatch).toBe(false);
      expect(after.transitioning).toBe(false);
    });

    it('pointerLeft and focusLeft clear their facts', () => {
      const s = useUIStore.getState();
      s.pointerEntered();
      s.focusEntered(false, false);
      s.pointerLeft();
      s.focusLeft();
      expect(useUIStore.getState().pointerInside).toBe(false);
      expect(useUIStore.getState().focusInside).toBe(false);
    });

    it('focusEntered counts only keyboard entries from outside', () => {
      const before = useUIStore.getState().keyboardEntrySeq;
      const s = useUIStore.getState();
      s.focusEntered(true, false);
      s.focusEntered(false, true);
      expect(useUIStore.getState().keyboardEntrySeq).toBe(before);
      s.focusEntered(true, true);
      expect(useUIStore.getState().keyboardEntrySeq).toBe(before + 1);
    });

    it('releaseHold never goes below 0', () => {
      useUIStore.getState().releaseHold();
      expect(useUIStore.getState().holdCount).toBe(0);
    });

    it('the commits set their field', () => {
      const s = useUIStore.getState();
      s.commitHoverExpanded(true);
      s.commitFocusLatch(true);
      s.commitTransitioning(true);
      const after = useUIStore.getState();
      expect(after.hoverExpanded).toBe(true);
      expect(after.focusLatch).toBe(true);
      expect(selectSidebarTransitioning(after)).toBe(true);
    });
  });

  describe('viewport', () => {
    it('flags narrow below 1024 and compact below 1400', () => {
      expect(viewportFlags(1023)).toEqual({
        viewportNarrow: true,
        viewportCompact: true,
      });
      expect(viewportFlags(1024)).toEqual({
        viewportNarrow: false,
        viewportCompact: true,
      });
      expect(viewportFlags(1400)).toEqual({
        viewportNarrow: false,
        viewportCompact: false,
      });
    });

    it('viewportResized updates the flags and never sidebarMode', () => {
      useUIStore.setState({ sidebarMode: 'pinned' });
      useUIStore.getState().viewportResized(900);
      expect(useUIStore.getState().viewportNarrow).toBe(true);
      expect(selectViewportCompact(useUIStore.getState())).toBe(true);
      expect(useUIStore.getState().sidebarMode).toBe('pinned');
      useUIStore.getState().viewportResized(1500);
      expect(useUIStore.getState().viewportNarrow).toBe(false);
      expect(useUIStore.getState().viewportCompact).toBe(false);
    });

    it('initialises the flags synchronously from window.innerWidth', async () => {
      const descriptor = Object.getOwnPropertyDescriptor(window, 'innerWidth');
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: 1023,
      });
      vi.resetModules();
      const { useUIStore: freshStore } = await import('../uiStore');
      expect(freshStore.getState().viewportNarrow).toBe(true);
      expect(freshStore.getState().viewportCompact).toBe(true);
      if (descriptor) Object.defineProperty(window, 'innerWidth', descriptor);
    });
  });

  describe('selectNavRailState (87.6 formula)', () => {
    const base = {
      sidebarMode: 'rail',
      viewportNarrow: false,
      viewportCompact: false,
      enhancementSidebarOpen: false,
      hoverExpanded: false,
      focusLatch: false,
    };
    const select = (overrides: Record<string, unknown>) =>
      selectNavRailState({ ...base, ...overrides } as unknown as UIStore);

    it('is pinned only when not narrow and the column does not hold the rail', () => {
      expect(select({ sidebarMode: 'pinned' })).toBe('pinned');
      expect(select({ sidebarMode: 'pinned', viewportNarrow: true })).toBe(
        'rail'
      );
      expect(
        select({
          sidebarMode: 'pinned',
          viewportCompact: true,
          enhancementSidebarOpen: true,
        })
      ).toBe('rail');
      expect(
        select({ sidebarMode: 'pinned', enhancementSidebarOpen: true })
      ).toBe('pinned');
    });

    it('is hover-expanded while hoverExpanded or focusLatch, unless pinned', () => {
      expect(select({ hoverExpanded: true })).toBe('hover-expanded');
      expect(select({ focusLatch: true })).toBe('hover-expanded');
      expect(
        select({
          sidebarMode: 'pinned',
          viewportNarrow: true,
          focusLatch: true,
        })
      ).toBe('hover-expanded');
      expect(select({ sidebarMode: 'pinned', hoverExpanded: true })).toBe(
        'pinned'
      );
    });

    it('the column holds the rail only when open while compact', () => {
      const holds = (o: Record<string, unknown>) =>
        selectLinkedInHoldsRail({ ...base, ...o } as unknown as UIStore);
      expect(
        holds({ enhancementSidebarOpen: true, viewportCompact: true })
      ).toBe(true);
      expect(holds({ enhancementSidebarOpen: true })).toBe(false);
      expect(holds({ viewportCompact: true })).toBe(false);
    });
  });
});
