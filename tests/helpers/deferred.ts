// SPDX-License-Identifier: EUPL-1.2
/**
 * A promise a test settles by hand, to pin how overlapping async reads
 * interleave (which response lands first, what renders while one is held).
 */
export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * Let every pending microtask chain run to completion. A settled IPC response
 * crosses several `await`s (client, transform, hook) before it commits.
 * Needs real timers: it awaits a real `setTimeout(0)`, so it hangs under
 * `vi.useFakeTimers()`.
 */
export function flushAsync(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
