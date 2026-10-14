// SPDX-License-Identifier: EUPL-1.2
/**
 * Nav rail slice — the one owner of the left sidebar's state (AD-104), shared
 * by the Classic and Graph sidebars and the top-bar Menu button so a mode
 * switch never changes the layout under the user.
 *
 * `sidebarMode` is persisted through `persistedPref` (AD-106) and read
 * synchronously at slice creation. With no stored preference it resolves to
 * `pinned` (today's expanded default) and nothing is written. The width-based
 * default (Story 87.7), the narrow-window rule (Story 87.6) and hover state
 * arrive in Epic 87. The right-hand panels stay in `sidebarSlice`.
 */

import { z } from 'zod';

import { readPref, removePref, writePref } from './persistedPref';
import type { NavRailSlice, SidebarMode, UISliceCreator } from './types';

/**
 * Narrow-window breakpoint. Not applied yet: pinning is allowed at any width
 * until the narrow-window rule arrives in Story 87.6.
 */
export const NAV_PIN_MIN_WIDTH = 1024;

/**
 * Width-default breakpoint. Not applied yet: the default is `pinned` at every
 * width until the width-based default arrives in Story 87.7.
 */
export const NAV_DEFAULT_PINNED_MIN_WIDTH = 1400;

/** Preference name for `sidebarMode` (stored as `personalflow:sidebarMode`). */
export const SIDEBAR_MODE_PREF = 'sidebarMode';

/**
 * Legacy preference written by the per-layout sidebar hook this slice
 * replaced (`personalflow:sidebarCollapsed`, `true` / `false`). Migrated once.
 */
export const LEGACY_SIDEBAR_COLLAPSED_PREF = 'sidebarCollapsed';

export const sidebarModeSchema = z.enum(['rail', 'pinned']);

/** Maps a valid legacy `sidebarCollapsed` value to its `sidebarMode`. */
const legacySidebarCollapsedSchema = z
  .enum(['true', 'false'])
  .transform(
    (collapsed): SidebarMode => (collapsed === 'true' ? 'rail' : 'pinned')
  );

const DEFAULT_SIDEBAR_MODE: SidebarMode = 'pinned';

/**
 * Migrate the legacy `sidebarCollapsed` key: write the mapped `sidebarMode`
 * first, then remove the legacy key. An absent or invalid legacy value writes
 * and removes nothing. When a valid `sidebarMode` is already stored it wins:
 * the legacy key is removed and nothing is written. Removing the key makes the
 * migration run at most once; if the write fails the legacy key is kept so the
 * next launch retries.
 *
 * @returns The mapped mode when the legacy value was migrated (even if the
 *   write failed), otherwise `null`.
 */
export const migrateLegacySidebarCollapsed = (): SidebarMode | null => {
  const migrated = readPref<SidebarMode | null>(
    LEGACY_SIDEBAR_COLLAPSED_PREF,
    legacySidebarCollapsedSchema,
    null
  );
  if (migrated === null) return null;

  const stored = readPref<SidebarMode | null>(
    SIDEBAR_MODE_PREF,
    sidebarModeSchema,
    null
  );
  if (stored !== null) {
    removePref(LEGACY_SIDEBAR_COLLAPSED_PREF);
    return null;
  }

  if (writePref(SIDEBAR_MODE_PREF, migrated)) {
    removePref(LEGACY_SIDEBAR_COLLAPSED_PREF);
  }
  return migrated;
};

/**
 * Run the legacy migration, then read the stored `sidebarMode`. The migrated
 * mode is the fallback, so a failed migration write still applies this launch.
 */
export const getInitialSidebarMode = (): SidebarMode => {
  const migrated = migrateLegacySidebarCollapsed();
  return readPref(
    SIDEBAR_MODE_PREF,
    sidebarModeSchema,
    migrated ?? DEFAULT_SIDEBAR_MODE
  );
};

export const createNavRailSlice: UISliceCreator<NavRailSlice> = (set, get) => ({
  sidebarMode: getInitialSidebarMode(),

  togglePinned: () => {
    const sidebarMode: SidebarMode =
      get().sidebarMode === 'pinned' ? 'rail' : 'pinned';
    writePref(SIDEBAR_MODE_PREF, sidebarMode);
    set({ sidebarMode }, false, 'togglePinned');
  },
});
