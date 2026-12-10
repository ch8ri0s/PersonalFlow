// SPDX-License-Identifier: EUPL-1.2
/**
 * One promise chain per assistant host (Story 92.9): connect, register,
 * revoke and launch repair for the same host id run one after the other.
 *
 * Without it, repair could read `enabled`, the user revoke and the removal
 * run, then repair write: the entry would be back on a revoked host. Work
 * for different hosts runs in parallel. A rejected step never blocks the
 * chain. Never nest `runForHost` on the same host id: it would wait on
 * itself.
 */

const chains = new Map<string, Promise<void>>();

/** Run `fn` after every earlier step queued for `hostId` has settled. */
export function runForHost<T>(
  hostId: string,
  fn: () => Promise<T>
): Promise<T> {
  const previous = chains.get(hostId) ?? Promise.resolve();
  const run = previous.then(fn);
  const settled = run.then(
    () => undefined,
    () => undefined
  );
  chains.set(hostId, settled);
  void settled.then(() => {
    if (chains.get(hostId) === settled) chains.delete(hostId);
  });
  return run;
}
