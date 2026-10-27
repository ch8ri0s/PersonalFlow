// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphNodeModePersistence — one owner for the graph's node mode
 * (Companies vs Tags) and its persistence across sessions (Story 61.2).
 *
 * `uiStore.graphMode.graphViewMode` stays the single in-memory source of
 * truth — the Graph rail's view-mode radios (Story 87.10) write the same
 * field, so the two controls can never disagree. This hook adds:
 *
 * - a one-shot hydration read of `app.networkGraphMode` from the settings
 *   service (the epic mandates the settings service, NOT `localStorage`);
 * - `hydrated`, which flips true on success AND on failure, so a slow or
 *   broken settings read can never leave the graph unrendered;
 * - a setter that writes the store first (instant UI) and fires the persist
 *   call fire-and-forget.
 *
 * The key is free-form: `settingsSchemas` validates `{ key, value }` shape
 * only, so no registry entry or migration is needed.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { settingsClient } from '../../ipc/clients';
import { initialGraphMode } from '../../stores/ui/graphSlice';
import { useUIStore } from '../../stores/uiStore';
import { logger } from '../../utils/logger';
import {
  DEFAULT_GRAPH_NODE_MODE,
  type GraphNodeMode,
} from './useExpandCollapseGraph.positionCache';

/** Settings key — sits in the same `app.*` UI-preference namespace as `app.theme`. */
export const GRAPH_NODE_MODE_SETTING_KEY = 'app.networkGraphMode';

/**
 * The store's shipped default. Any other value present at mount means a
 * different surface already set the mode deliberately — the tag chip in the
 * contact table (`VirtualizedContactTable`) does exactly that on its way into
 * graph mode — so the persisted value must NOT overwrite it.
 *
 * DERIVED, never hand-copied: as a literal `'allRelationships'` this silently
 * inverts the moment Story 61.6 retires that value from the slice. Every mount
 * would then read "already chosen", hydration would stop running, and AC5
 * would die with the whole suite still green.
 */
const LEGACY_DEFAULT_GRAPH_VIEW_MODE = initialGraphMode.graphViewMode;

/**
 * Upper bound on how long the seed fetch waits for the settings read.
 * `getSetting` is an entity query, not a constant-time lookup; without this a
 * slow (or never-settling) main process would leave the canvas empty forever,
 * which the story forbids outright.
 */
export const GRAPH_NODE_MODE_HYDRATION_TIMEOUT_MS = 1500;

/**
 * Unwrap the `{ value }` shape defensively.
 *
 * `kg:settings:get` returns the raw stored value as `data`, but the typed
 * interface has historically declared `{ value: unknown }` — both shapes are
 * observed in the wild (see `tests/integration/settings-get-value-shape.test.ts`).
 * Unwrapping is deliberately single-level: no recursion, so a self-referential
 * object can never spin.
 */
function unwrapSettingValue(raw: unknown): unknown {
  if (raw !== null && typeof raw === 'object' && 'value' in raw) {
    return (raw as { value: unknown }).value;
  }
  return raw;
}

/**
 * Coerce anything the settings service (or the legacy 3-way store field) can
 * hand us into one of the two modes. Never throws — a non-string, a `null`,
 * or the legacy `'allRelationships'` all fall back to the default.
 */
export function normalizeGraphNodeMode(raw: unknown): GraphNodeMode {
  const value = unwrapSettingValue(raw);
  if (value === 'tagLinked') return 'tagLinked';
  return DEFAULT_GRAPH_NODE_MODE;
}

export interface UseGraphNodeModePersistenceReturn {
  /** The active mode, always one of the two — never `'allRelationships'`. */
  mode: GraphNodeMode;
  /** True once the persisted mode has been read (or the read has failed). */
  hydrated: boolean;
  /** Set the mode: store first, then persist fire-and-forget. */
  setMode: (mode: GraphNodeMode) => void;
}

/** Fire-and-forget persist. Failure is never an error state — but it is never
 * silent either: "the app keeps forgetting my mode" has no other symptom. */
function persistGraphNodeMode(mode: GraphNodeMode): void {
  settingsClient
    .update({ key: GRAPH_NODE_MODE_SETTING_KEY, value: mode })
    .catch((err: unknown) => {
      logger.warn('useGraphNodeModePersistence: mode persist failed', {
        mode,
        error: err instanceof Error ? err.message : String(err),
      });
    });
}

/** Mutable refs the hydration read writes through, plus its two setters. */
interface ModeHydrationDeps {
  setGraphViewMode: (mode: GraphNodeMode) => void;
  setHydrated: (value: boolean) => void;
  userChangedRef: { current: boolean };
  persistedModeRef: { current: GraphNodeMode | null };
  canPersistRef: { current: boolean };
  /** The store's mode right now (read when the timeout or the read lands). */
  readMode: () => GraphNodeMode;
  /** The store's mode at mount: what hydration expects to find there. */
  modeAtMount: GraphNodeMode;
}

/**
 * One-shot read of the persisted mode. Extracted from the hook body so the
 * hook itself stays inside the 100-line function budget `check:components`
 * enforces. Returns the effect's cleanup.
 */
function startModeHydration(deps: ModeHydrationDeps): () => void {
  const {
    setGraphViewMode,
    setHydrated,
    userChangedRef,
    persistedModeRef,
    canPersistRef,
    readMode,
    modeAtMount,
  } = deps;
  let cancelled = false;
  /** The store value hydration expects: the mount value, or its own default. */
  let expectedMode = modeAtMount;

  /**
   * Another surface changed the mode while the read was pending (the Graph
   * rail's view-mode radios, Story 87.10, or the contact-table tag chip) —
   * write paths other than `setMode` never set `userChangedRef`. That is a
   * deliberate choice: keep it, let it persist, and apply nothing over it.
   */
  const choseElsewhere = (): boolean => {
    if (userChangedRef.current) return true;
    if (readMode() === expectedMode) return false;
    userChangedRef.current = true;
    canPersistRef.current = true;
    return true;
  };

  /**
   * Collapse whatever the store is on at mount onto the mode we actually
   * render. Historically (pre-61.6e) the store shipped the legacy
   * `'allRelationships'` default, which `GraphModeCanvas` mapped to NO
   * relation filter at all — the shell rendered `knows`/`colleagues`/
   * `tagged_with` edges in a graph the toggle labels "Companies". The store
   * default is the rendered default now, but a failed or slow read must still
   * land on Company mode, not on whatever the store happened to hold.
   *
   * Deliberately does NOT set `canPersistRef`: this default was never confirmed
   * against the setting, so it must not be written back over it.
   */
  const applyDefaultMode = () => {
    if (cancelled || choseElsewhere()) return;
    if (persistedModeRef.current !== null) return;
    expectedMode = DEFAULT_GRAPH_NODE_MODE;
    setGraphViewMode(DEFAULT_GRAPH_NODE_MODE);
  };

  const timeoutId = setTimeout(() => {
    // Unblock the seed fetch; a late resolve can still apply the mode below.
    if (cancelled) return;
    applyDefaultMode();
    setHydrated(true);
  }, GRAPH_NODE_MODE_HYDRATION_TIMEOUT_MS);

  settingsClient
    .get({ key: GRAPH_NODE_MODE_SETTING_KEY })
    .then((result) => {
      // An unset key resolves with `data: null` — normalize gives the default.
      if (cancelled || choseElsewhere()) return;
      const storedValue = normalizeGraphNodeMode(result?.data);
      // We now know what the setting holds, so background writes are safe.
      persistedModeRef.current = storedValue;
      canPersistRef.current = true;
      setGraphViewMode(storedValue);
    })
    .catch((err: unknown) => {
      // A failed read is not an error state: fall through to the default.
      logger.warn('useGraphNodeModePersistence: mode read failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      applyDefaultMode();
    })
    .finally(() => {
      clearTimeout(timeoutId);
      if (!cancelled) setHydrated(true);
    });

  return () => {
    cancelled = true;
    clearTimeout(timeoutId);
  };
}

export function useGraphNodeModePersistence(): UseGraphNodeModePersistenceReturn {
  const storedMode = useUIStore((state) => state.graphMode.graphViewMode);
  const setGraphViewMode = useUIStore((state) => state.setGraphViewMode);
  const mode = normalizeGraphNodeMode(storedMode);

  const [hydrated, setHydrated] = useState(false);
  const hydrationStartedRef = useRef(false);
  /** Store value observed on the very first render, before hydration ran. */
  const modeAtMountRef = useRef(storedMode);
  /** Set as soon as the user operates the toggle — hydration must not undo it. */
  const userChangedRef = useRef(false);
  /** Last mode we know the setting agrees with. `null` until hydration ends, so
   * a failed or timed-out read never overwrites a stored mode we couldn't see. */
  const persistedModeRef = useRef<GraphNodeMode | null>(null);
  /** False until we either read the setting or saw another surface choose a
   * mode deliberately. Blocks the background persist below from writing a
   * default we never confirmed over a stored value we failed to read. */
  const canPersistRef = useRef(false);

  useEffect(() => {
    if (hydrationStartedRef.current) return;
    hydrationStartedRef.current = true;

    // Another surface (the tag chip, the legacy sidebar selector) already
    // chose a mode for this mount. Honour it and skip hydration entirely —
    // applying the persisted value here would silently discard the mode the
    // user just asked for.
    const modeAlreadyChosen =
      modeAtMountRef.current !== LEGACY_DEFAULT_GRAPH_VIEW_MODE;
    if (modeAlreadyChosen) {
      // A deliberate choice by another surface — safe to persist it below.
      canPersistRef.current = true;
      setHydrated(true);
      return;
    }

    return startModeHydration({
      setGraphViewMode,
      setHydrated,
      userChangedRef,
      persistedModeRef,
      canPersistRef,
      readMode: () => useUIStore.getState().graphMode.graphViewMode,
      modeAtMount: modeAtMountRef.current,
    });
  }, [setGraphViewMode]);

  // Persist whichever surface changed the mode — not just the new toggle.
  // `setGraphViewMode` has three callers: this hook's `setMode`, the Graph rail's
  // view-mode radios, and the contact-table tag chip. AC5 ("the mode that
  // was active when the app closed is active on reopen") is about the mode, not
  // about which control set it, so persisting only from the toggle would leave
  // a sidebar-only user with no persistence at all.
  useEffect(() => {
    if (!hydrated || !canPersistRef.current) return;
    if (persistedModeRef.current === mode) return;
    persistedModeRef.current = mode;
    persistGraphNodeMode(mode);
  }, [hydrated, mode]);

  const setMode = useCallback(
    (next: GraphNodeMode) => {
      // An explicit user action: persist even if the hydration read failed —
      // the user has just told us what they want, so there is nothing left to
      // preserve. The effect above would otherwise stay blocked.
      userChangedRef.current = true;
      canPersistRef.current = true;
      setGraphViewMode(next);
      // Persist here as well as in the effect above. When the store already
      // holds `next` — the common case after a failed read, where the store was
      // collapsed onto the default and the user then clicks that same option —
      // `mode` does not change, so the effect never re-runs and an explicit
      // choice would go unsaved.
      if (persistedModeRef.current !== next) {
        persistedModeRef.current = next;
        persistGraphNodeMode(next);
      }
    },
    [setGraphViewMode]
  );

  return { mode, hydrated, setMode };
}
