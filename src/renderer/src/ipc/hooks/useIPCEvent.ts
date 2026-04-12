// SPDX-License-Identifier: EUPL-1.2
/**
 * useIPCEvent - Generic React hook for typed IPC event subscriptions.
 *
 * Replaces the hand-rolled useEffect + window.kg.on() pattern with a
 * one-liner that handles subscription, cleanup, and callback stability.
 *
 * Usage:
 *   import { useIPCEvent } from '@/ipc/hooks/useIPCEvent';
 *   import { exportEvents } from '@/ipc/clients';
 *
 *   useIPCEvent(exportEvents, 'progress', (data) => {
 *     setProgress(data); // data is typed as ExportProgressPayload
 *   });
 */

import { useEffect, useRef } from 'react';
import type { IPCEventClient, IPCEventMap } from '../createIPCEventClient';

/**
 * Subscribe to a typed IPC event inside a React component.
 * Automatically cleans up on unmount or when dependencies change.
 *
 * @param client - The typed event client (from createIPCEventClient)
 * @param event - The event name (type-checked against the client's event map)
 * @param callback - Handler called with typed payload
 * @param enabled - Optional flag to conditionally subscribe (default: true)
 */
export function useIPCEvent<
  TEvents extends IPCEventMap,
  K extends keyof TEvents & string,
>(
  client: IPCEventClient<TEvents>,
  event: K,
  callback: (data: TEvents[K]) => void,
  enabled: boolean = true
): void {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  useEffect(() => {
    if (!enabled) return;

    return client.on(event, (data) => {
      callbackRef.current(data);
    });
  }, [client, event, enabled]);
}
