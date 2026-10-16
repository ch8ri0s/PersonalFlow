// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — in-flight AbortControllers for the long-running dedup jobs.
 *
 * `duplicate:find-all` (aborts between pipeline stages) and
 * `duplicate:run-historical-sweep` (aborts between batches) are globally
 * serialized because both mutate the pending duplicate-group set.
 * `duplicate:cancel-scan` aborts whichever are active or queued, so every
 * surface that can start a job shares one escape hatch.
 */

export type DedupJobKind = 'find_all' | 'historical_sweep';

const latestByKind = new Map<DedupJobKind, AbortController>();
const releaseByController = new WeakMap<AbortController, () => void>();
let jobTail: Promise<void> = Promise.resolve();

/**
 * Queue a fresh controller and return it when the preceding dedup job has
 * fully finished, including group persistence. A newer job of the same kind
 * aborts the previous active or queued controller immediately. The global
 * handoff prevents two clean-slate group replacements from interleaving.
 *
 * Call `endDedupJob` with the same controller in the job's `finally`; that
 * releases the next queued job even when this controller was superseded.
 */
export async function beginDedupJob(
  kind: DedupJobKind
): Promise<AbortController> {
  latestByKind.get(kind)?.abort();
  const controller = new AbortController();
  latestByKind.set(kind, controller);

  const previous = jobTail;
  let release!: () => void;
  const completion = new Promise<void>((resolve) => {
    release = resolve;
  });
  releaseByController.set(controller, release);
  jobTail = previous.catch(() => undefined).then(() => completion);

  await previous.catch(() => undefined);
  return controller;
}

export function endDedupJob(
  kind: DedupJobKind,
  controller: AbortController
): void {
  if (latestByKind.get(kind) === controller) {
    latestByKind.delete(kind);
  }
  releaseByController.get(controller)?.();
  releaseByController.delete(controller);
}

/**
 * True while a job of `kind` is active or queued. Read-only — unlike
 * `beginDedupJob` it never aborts anything, so a background caller (the
 * Story 54.2 first-sync sweep) can step aside for a sweep the user started.
 */
export function isDedupJobActive(kind: DedupJobKind): boolean {
  return latestByKind.has(kind);
}

/** Abort every active or queued latest job; returns the affected kinds. */
export function cancelDedupJobs(): DedupJobKind[] {
  const aborted: DedupJobKind[] = [];
  for (const [kind, controller] of latestByKind) {
    controller.abort();
    aborted.push(kind);
  }
  return aborted;
}
