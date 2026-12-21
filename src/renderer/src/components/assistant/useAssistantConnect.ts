// SPDX-License-Identifier: EUPL-1.2
/**
 * The connect flow of the assistant guide (Story 92.5), as a state machine:
 * idle → confirming → connecting → result.
 *
 * - `pick(entry)`: reads `mcp_enabled` first (main still decides what to
 *   write). A `confirm` entry opens the dialog (the switch picks its
 *   global-switch sentence). A `result` entry (Connected) runs
 *   `registerAssistant` only, no dialog and no consent write, while the
 *   switch is on; with it off, the dialog opens as for `confirm`, since
 *   connecting turns agent access on. Picks are ignored while a switch read
 *   or a call is pending (`isBusy`).
 * - `confirm()`: one `kg:settings:connectAssistant` call (grant → switch →
 *   writer, all in main). Re-entry is ignored while a call is in flight.
 * - `cancel()`: back to idle, nothing written.
 * - `retry()`: repeats the last call (idempotent: a kept grant, an up-to-date
 *   writer).
 *
 * `onSettled` runs after each connect or retry, so the hidden Settings panel
 * re-reads `mcp_enabled` and the grants (a stale Off switch must not later
 * create the `legacy-unnamed` grant).
 */
import { useCallback, useRef, useState } from 'react';
import { settingsClient } from '../../ipc/clients';
import type { AssistantConnectResult } from '../../ipc/operations';
import type { AssistantEntry } from './assistantEntries';
import {
  registrationAsConnectResult,
  toConnectResultView,
  type ConnectResultView,
} from './assistantConnectResult';

export type ConnectableHostId = 'claude-desktop' | 'codex-cli';

export type AssistantConnectPhase =
  | { kind: 'idle' }
  | { kind: 'confirming'; entry: AssistantEntry; switchOff: boolean }
  | { kind: 'connecting'; entry: AssistantEntry }
  | { kind: 'result'; entry: AssistantEntry; view: ConnectResultView };

export interface UseAssistantConnectResult {
  phase: AssistantConnectPhase;
  /** Start the flow for a `confirm` or `result` entry. */
  pick: (entry: AssistantEntry) => void;
  confirm: () => void;
  cancel: () => void;
  retry: () => void;
  /** Leave the results (back to the picker). */
  reset: () => void;
  /** True while a pick's switch read or a call is pending. */
  isBusy: () => boolean;
}

/** The host-table ids the connect IPC accepts. */
export function connectableHostId(
  entry: AssistantEntry
): ConnectableHostId | null {
  return entry.hostId === 'claude-desktop' || entry.hostId === 'codex-cli'
    ? entry.hostId
    : null;
}

function readSwitchOn(data: unknown): boolean {
  if (data === true) return true;
  if (data && typeof data === 'object' && 'value' in data) {
    return (data as { value: unknown }).value === true;
  }
  return false;
}

/**
 * Whether agent access reads as off. An unreadable value says so too.
 * Shared with the approval flow (Story 92.7): wording only, main decides.
 */
export async function readSwitchOff(): Promise<boolean> {
  try {
    const result = await settingsClient.get({ key: 'mcp_enabled' });
    return !(result?.success && readSwitchOn(result.data));
  } catch {
    return true;
  }
}

type ConnectCall = 'connect' | 'register';

async function runCall(
  call: ConnectCall,
  hostId: ConnectableHostId
): Promise<ConnectResultView> {
  try {
    if (call === 'register') {
      const result = await settingsClient.registerAssistant({
        host_id: hostId,
      });
      return toConnectResultView(
        result?.success && result.data
          ? { success: true, data: registrationAsConnectResult(result.data) }
          : null
      );
    }
    const result = await settingsClient.connectAssistant({ host_id: hostId });
    return toConnectResultView(
      result as { success: boolean; data?: AssistantConnectResult } | null
    );
  } catch {
    return toConnectResultView(null);
  }
}

export function useAssistantConnect(
  options: { onSettled?: () => void } = {}
): UseAssistantConnectResult {
  const { onSettled } = options;
  const [phase, setPhase] = useState<AssistantConnectPhase>({ kind: 'idle' });
  const inFlightRef = useRef(false);
  const readingRef = useRef(false);
  const lastCallRef = useRef<{
    call: ConnectCall;
    entry: AssistantEntry;
  } | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const run = useCallback(
    async (call: ConnectCall, entry: AssistantEntry) => {
      const hostId = connectableHostId(entry);
      if (!hostId || inFlightRef.current) return;
      inFlightRef.current = true;
      lastCallRef.current = { call, entry };
      setPhase({ kind: 'connecting', entry });
      try {
        const view = await runCall(call, hostId);
        setPhase({ kind: 'result', entry, view });
      } finally {
        inFlightRef.current = false;
        onSettled?.();
      }
    },
    [onSettled]
  );

  const isBusy = useCallback(
    () => readingRef.current || inFlightRef.current,
    []
  );

  const pick = useCallback(
    (entry: AssistantEntry) => {
      if (isBusy() || !connectableHostId(entry)) return;
      if (entry.route !== 'confirm' && entry.route !== 'result') return;
      readingRef.current = true;
      void readSwitchOff().then((switchOff) => {
        readingRef.current = false;
        if (entry.route === 'result' && !switchOff) {
          void run('register', entry);
          return;
        }
        setPhase({ kind: 'confirming', entry, switchOff });
      });
    },
    [isBusy, run]
  );

  const confirm = useCallback(() => {
    const current = phaseRef.current;
    if (current.kind !== 'confirming') return;
    void run('connect', current.entry);
  }, [run]);

  // The dialog also reports a close after Connect: only a pending
  // confirmation is cancelled.
  const cancel = useCallback(() => {
    setPhase((current) =>
      current.kind === 'confirming' ? { kind: 'idle' } : current
    );
  }, []);

  const retry = useCallback(() => {
    const last = lastCallRef.current;
    if (last) void run(last.call, last.entry);
  }, [run]);

  const reset = useCallback(() => {
    if (inFlightRef.current) return;
    lastCallRef.current = null;
    setPhase({ kind: 'idle' });
  }, []);

  return { phase, pick, confirm, cancel, retry, reset, isBusy };
}
