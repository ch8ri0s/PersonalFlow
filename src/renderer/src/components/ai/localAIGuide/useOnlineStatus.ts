// SPDX-License-Identifier: EUPL-1.2
/**
 * `navigator.onLine`, kept current through the window's `online` /
 * `offline` events (Story 91.9: the guide's "needs an internet connection"
 * hint). Read only: nothing is announced for a change.
 */
import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

const getSnapshot = (): boolean => globalThis.navigator?.onLine ?? true;

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
