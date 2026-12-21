// SPDX-License-Identifier: EUPL-1.2
/**
 * Nav rail slice — the one owner of the left sidebar's state (AD-104), shared
 * by the Classic and Graph sidebars and the top-bar Menu button so a mode
 * switch never changes the layout under the user.
 *
 * `sidebarMode` and `expandOnHover` are persisted through `persistedPref`
 * (AD-106) and read synchronously at slice creation; a default is never
 * written. With no stored preference `sidebarMode` resolves from the window
 * width each launch (Story 87.7, `widthDefaultSidebarMode`).
 *
 * Story 87.6 (AD-104/AD-105): intents (`pointerEntered`, `focusEntered`,
 * `escapePressed`, `holdOpen`, …) record facts only; `useNavRailController`
 * alone times, guards and commits `hoverExpanded`, `focusLatch` and
 * `transitioning`. `viewportNarrow` / `viewportCompact` start from
 * `window.innerWidth` and change only through `viewportResized`; no resize
 * rewrites `sidebarMode`. The right-hand panels stay in `sidebarSlice`.
 *
 * Story 87.8 (AD-104, AD-111): `togglePinned` is guarded by
 * `selectPinBlockReason` — while blocked it leaves `sidebarMode` alone and
 * announces why; otherwise it toggles, writes and announces the new state.
 *
 * Story 87.11 (AD-106, AD-117): `railHintSeen` is persisted as
 * `personalflow:railHintSeen`; `dismissHint()` is its only writer.
 */

import { z } from 'zod';

import { readPref, removePref, writePref } from './persistedPref';
import { selectPinBlockReason } from './selectors';
import type {
  NavRailSlice,
  PinBlockReason,
  SidebarMode,
  UISliceCreator,
} from './types';

/** Narrow-window breakpoint: below it a stored `pinned` is not applied. */
export const NAV_PIN_MIN_WIDTH = 1024;

/**
 * Compact breakpoint: below it the LinkedIn column holds the rail. An unstored
 * `sidebarMode` defaults to `pinned` only strictly above it, so a window of
 * exactly 1400px is not compact yet still opens on the rail (Story 87.7,
 * UX-DR137).
 */
export const NAV_DEFAULT_PINNED_MIN_WIDTH = 1400;

/** Preference name for `sidebarMode` (stored as `personalflow:sidebarMode`). */
export const SIDEBAR_MODE_PREF = 'sidebarMode';

/**
 * Legacy preference written by the per-layout sidebar hook this slice
 * replaced (`personalflow:sidebarCollapsed`, `true` / `false`). Migrated once.
 */
export const LEGACY_SIDEBAR_COLLAPSED_PREF = 'sidebarCollapsed';

/** Preference name for `expandOnHover` (`personalflow:sidebarExpandOnHover`). */
export const EXPAND_ON_HOVER_PREF = 'sidebarExpandOnHover';

/** Preference name for `railHintSeen` (`personalflow:railHintSeen`). */
export const RAIL_HINT_SEEN_PREF = 'railHintSeen';

/**
 * The one key per pin block reason: `togglePinned`'s announcement and the
 * pin / Menu button's description and tooltip.
 */
export const PIN_BLOCKED_ANNOUNCEMENT: Record<PinBlockReason, string> = {
  'too-narrow': 'sidebar.pinTooNarrow',
  'linkedin-column': 'sidebar.pinBlockedByColumn',
};

export const sidebarModeSchema = z.enum(['rail', 'pinned']);

/** Maps a valid legacy `sidebarCollapsed` value to its `sidebarMode`. */
const legacySidebarCollapsedSchema = z
  .enum(['true', 'false'])
  .transform((collapsed): SidebarMode =>
    collapsed === 'true' ? 'rail' : 'pinned'
  );

/** `expandOnHover` is stored as the raw `true` / `false`. */
export const expandOnHoverSchema = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

/**
 * `railHintSeen`: any present stored value (even an empty string) means the
 * hint was seen; only an absent value (or unavailable storage) reads `false`.
 */
export const railHintSeenSchema = z.string().transform(() => true);

/**
 * The unstored default (Story 87.7): `pinned` above
 * `NAV_DEFAULT_PINNED_MIN_WIDTH`, `rail` at or below it. Recomputed each
 * launch and never written; a stored preference always wins.
 */
export const widthDefaultSidebarMode = (
  width: number = globalThis.window.innerWidth
): SidebarMode => (width > NAV_DEFAULT_PINNED_MIN_WIDTH ? 'pinned' : 'rail');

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
    () => migrated ?? widthDefaultSidebarMode()
  );
};

/** The persisted `expandOnHover`; `true` when absent or invalid. */
export const getInitialExpandOnHover = (): boolean =>
  readPref(EXPAND_ON_HOVER_PREF, expandOnHoverSchema, true);

/** The persisted `railHintSeen`; `false` when absent or storage throws. */
export const getInitialRailHintSeen = (): boolean =>
  readPref(RAIL_HINT_SEEN_PREF, railHintSeenSchema, false);

/** The viewport flags of a window `width` wide. */
export const viewportFlags = (
  width: number
): { viewportNarrow: boolean; viewportCompact: boolean } => ({
  viewportNarrow: width < NAV_PIN_MIN_WIDTH,
  viewportCompact: width < NAV_DEFAULT_PINNED_MIN_WIDTH,
});

export const createNavRailSlice: UISliceCreator<NavRailSlice> = (set, get) => ({
  sidebarMode: getInitialSidebarMode(),
  expandOnHover: getInitialExpandOnHover(),
  railHintSeen: getInitialRailHintSeen(),
  pointerInside: false,
  focusInside: false,
  holdCount: 0,
  keyboardEntrySeq: 0,
  escapeSeq: 0,
  hoverExpanded: false,
  focusLatch: false,
  transitioning: false,
  ...viewportFlags(globalThis.window.innerWidth),

  togglePinned: () => {
    const state = get();
    const blockReason = selectPinBlockReason(state);
    if (blockReason !== null) {
      // eslint-disable-next-line security/detect-object-injection -- blockReason is the closed PinBlockReason union
      state.announce(PIN_BLOCKED_ANNOUNCEMENT[blockReason]);
      return;
    }
    const sidebarMode: SidebarMode =
      state.sidebarMode === 'pinned' ? 'rail' : 'pinned';
    writePref(SIDEBAR_MODE_PREF, sidebarMode);
    set({ sidebarMode }, false, 'togglePinned');
    get().announce(
      sidebarMode === 'pinned' ? 'sidebar.pinned' : 'sidebar.unpinned'
    );
  },

  setExpandOnHover: (enabled) => {
    writePref(EXPAND_ON_HOVER_PREF, enabled);
    set({ expandOnHover: enabled }, false, 'setExpandOnHover');
  },

  dismissHint: () => {
    if (get().railHintSeen) return;
    writePref(RAIL_HINT_SEEN_PREF, true);
    set({ railHintSeen: true }, false, 'dismissHint');
  },

  pointerEntered: () => {
    if (!get().pointerInside)
      set({ pointerInside: true }, false, 'pointerEntered');
  },
  pointerLeft: () => {
    if (get().pointerInside)
      set({ pointerInside: false }, false, 'pointerLeft');
  },
  focusEntered: (fromOutside, focusVisible) => {
    const state = get();
    const keyboardEntry = fromOutside && focusVisible;
    if (state.focusInside && !keyboardEntry) return;
    set(
      {
        focusInside: true,
        keyboardEntrySeq: state.keyboardEntrySeq + (keyboardEntry ? 1 : 0),
      },
      false,
      'focusEntered'
    );
  },
  focusLeft: () => {
    if (get().focusInside) set({ focusInside: false }, false, 'focusLeft');
  },
  escapePressed: () =>
    set({ escapeSeq: get().escapeSeq + 1 }, false, 'escapePressed'),
  holdOpen: () => set({ holdCount: get().holdCount + 1 }, false, 'holdOpen'),
  releaseHold: () =>
    set({ holdCount: Math.max(0, get().holdCount - 1) }, false, 'releaseHold'),
  viewportResized: (width) => {
    const next = viewportFlags(width);
    const state = get();
    if (
      state.viewportNarrow === next.viewportNarrow &&
      state.viewportCompact === next.viewportCompact
    ) {
      return;
    }
    set(next, false, 'viewportResized');
  },

  commitHoverExpanded: (expanded) => {
    if (get().hoverExpanded !== expanded) {
      set({ hoverExpanded: expanded }, false, 'commitHoverExpanded');
    }
  },
  commitFocusLatch: (latched) => {
    if (get().focusLatch !== latched) {
      set({ focusLatch: latched }, false, 'commitFocusLatch');
    }
  },
  commitTransitioning: (transitioning) => {
    if (get().transitioning !== transitioning) {
      set({ transitioning }, false, 'commitTransitioning');
    }
  },
});
