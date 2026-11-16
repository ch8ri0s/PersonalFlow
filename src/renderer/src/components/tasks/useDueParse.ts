// SPDX-License-Identifier: EUPL-1.2
/**
 * useDueParse (M9) — live preview of a typed due date. Debounced calls to the
 * pure `kg:task:parseDue` channel with the local clock and time zone;
 * latest-wins, so a slow older answer never replaces a newer one.
 */
import { useEffect, useRef, useState } from 'react';
import { taskClient } from '../../ipc/clients';
import type { ParsedDue } from '../../ipc/operations/taskOperations';

export type DueParseState =
  | { status: 'empty' }
  | { status: 'pending' }
  | { status: 'ok'; parsed: ParsedDue }
  | { status: 'invalid' };

export const DUE_PARSE_DEBOUNCE_MS = 250;

export function useDueParse(text: string): DueParseState {
  const trimmed = text.trim();
  const [state, setState] = useState<DueParseState>({ status: 'empty' });
  const seq = useRef(0);

  useEffect(() => {
    const mine = ++seq.current;
    if (trimmed === '') {
      setState({ status: 'empty' });
      return;
    }
    setState({ status: 'pending' });
    const timer = setTimeout(async () => {
      let next: DueParseState = { status: 'invalid' };
      try {
        const result = await taskClient.parseDue({
          text: trimmed,
          now: Date.now(),
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        if (result.success && result.data) {
          next = { status: 'ok', parsed: result.data };
        }
      } catch {
        // An unreachable parser reads as "not understood": submit stays blocked.
      }
      if (mine === seq.current) setState(next);
    }, DUE_PARSE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed]);

  return state;
}
