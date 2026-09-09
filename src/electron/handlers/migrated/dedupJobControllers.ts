// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — in-flight AbortControllers for the long-running dedup jobs.
 *
 * `duplicate:find-all` (aborts between pipeline stages) and
 * `duplicate:run-historical-sweep` (aborts between batches) each run at most
 * once at a time. `duplicate:cancel-scan` aborts whichever are in flight, so
 * every surface that can start a job shares one escape hatch.
 */

export type DedupJobKind = 'find_all' | 'historical_sweep';

const inflight = new Map<DedupJobKind, AbortController>();

/**
 * Register a fresh controller for `kind` and return it. Call `endDedupJob`
 * with the same controller in the job's `finally` so a slow, superseded run
 * never clears a newer one's registration.
 */
export function beginDedupJob(kind: DedupJobKind): AbortController {
  const controller = new AbortController();
  inflight.set(kind, controller);
  return controller;
}

export function endDedupJob(
  kind: DedupJobKind,
  controller: AbortController
): void {
  if (inflight.get(kind) === controller) {
    inflight.delete(kind);
  }
}

/** Abort every in-flight job; returns the kinds that were actually aborted. */
export function cancelDedupJobs(): DedupJobKind[] {
  const aborted: DedupJobKind[] = [];
  for (const [kind, controller] of inflight) {
    controller.abort();
    aborted.push(kind);
  }
  return aborted;
}
