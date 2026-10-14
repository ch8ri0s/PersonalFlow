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
  getInitialSidebarMode,
  migrateLegacySidebarCollapsed,
  sidebarModeSchema,
} from '../ui/navRailSlice';
import { selectNavRailState, useUIStore } from '../uiStore';
import type { UIStore } from '../uiStore';

const MODE_KEY = 'personalflow:sidebarMode';
const LEGACY_KEY = 'personalflow:sidebarCollapsed';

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
});
