// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's session store (Story 93.3, UX-DR35): each way in's `{state, status}`
 * for this renderer session. Module state, so a row used in this session keeps
 * its state (e.g. Done with a count) across Back and route changes; a relaunch
 * starts a fresh renderer and every row is idle again.
 *
 * This is the seam Stories 93.5–93.6 write to (`setWayInState`); step 1 only
 * reads it (`useWayInStates`). The Apple Contacts row reads its own runner
 * instead (`appleSync.ts`, Story 93.4), which also owns the in-flight import.
 */
import { useSyncExternalStore } from 'react';
import type {
  ChoiceRowState,
  ChoiceRowStatus,
} from '../../../components/setup/ChoiceRow';
import { WAYS_IN, type WayInId } from './waysIn';

export interface WayInSessionState {
  state: ChoiceRowState;
  status?: ChoiceRowStatus;
  /**
   * Contacts added by the way's last finished run (Done rows). A row that
   * re-words itself at render (the import row, Story 93.5) reads it, so its
   * words follow a language change.
   */
  count?: number;
}

export type WayInStates = Readonly<Record<WayInId, WayInSessionState>>;

const IDLE: WayInSessionState = { state: 'idle' };

const idleStates = (): WayInStates =>
  Object.fromEntries(WAYS_IN.map((way) => [way.id, IDLE])) as Record<
    WayInId,
    WayInSessionState
  >;

// The snapshot is replaced (never mutated) on every write, so
// `useSyncExternalStore` sees a stable reference between writes.
let snapshot: WayInStates = idleStates();
const listeners = new Set<() => void>();

const emit = () => {
  listeners.forEach((listener) => listener());
};

export function getWayInState(id: WayInId): WayInSessionState {
  // eslint-disable-next-line security/detect-object-injection -- id is the closed WayInId union
  return snapshot[id];
}

export function setWayInState(id: WayInId, value: WayInSessionState): void {
  snapshot = { ...snapshot, [id]: value };
  emit();
}

/** Every row back to idle (tests; a relaunch gets this for free). */
export function resetWaysInSession(): void {
  snapshot = idleStates();
  emit();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => snapshot;

/** Every way in's session state; re-renders on each write. */
export function useWayInStates(): WayInStates {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
