// SPDX-License-Identifier: EUPL-1.2
/**
 * Hands the event loop one turn (Story 70.4): resolves on the next
 * `setImmediate`, after pending I/O callbacks have run. Every chunked yield
 * of the agent call queue and the heavy read tools shares this helper, so a
 * test can count the yields with one spy.
 *
 * `setImmediate` is imported from `node:timers` rather than read from the
 * global, so fake timers installed by a test never stall a yield.
 */
import { setImmediate } from 'node:timers';

export function yieldToEventLoop(): Promise<void> {
  return new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}
