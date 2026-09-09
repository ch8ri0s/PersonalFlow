// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — one cancel channel covers every in-flight dedup job.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  beginDedupJob,
  endDedupJob,
  cancelDedupJobs,
} from '../../../src/electron/handlers/migrated/dedupJobControllers';

describe('dedupJobControllers', () => {
  beforeEach(() => {
    // Module-level registry: drain anything a previous test left behind.
    cancelDedupJobs();
    for (const kind of ['find_all', 'historical_sweep'] as const) {
      endDedupJob(kind, beginDedupJob(kind));
    }
  });

  it('reports nothing to cancel when idle', () => {
    expect(cancelDedupJobs()).toEqual([]);
  });

  it('aborts every registered job and names them', () => {
    const findAll = beginDedupJob('find_all');
    const sweep = beginDedupJob('historical_sweep');

    const aborted = cancelDedupJobs();

    expect(aborted.sort()).toEqual(['find_all', 'historical_sweep']);
    expect(findAll.signal.aborted).toBe(true);
    expect(sweep.signal.aborted).toBe(true);
  });

  it('forgets a job once it ends', () => {
    const findAll = beginDedupJob('find_all');
    endDedupJob('find_all', findAll);

    expect(cancelDedupJobs()).toEqual([]);
    expect(findAll.signal.aborted).toBe(false);
  });

  it('aborts a still-running job of the same kind when a new one starts', () => {
    const stale = beginDedupJob('find_all');

    const fresh = beginDedupJob('find_all');

    expect(stale.signal.aborted).toBe(true);
    expect(fresh.signal.aborted).toBe(false);
  });

  it('does not let a superseded run clear the newer registration', () => {
    const stale = beginDedupJob('find_all');
    const fresh = beginDedupJob('find_all');

    endDedupJob('find_all', stale);

    expect(cancelDedupJobs()).toEqual(['find_all']);
    expect(fresh.signal.aborted).toBe(true);
  });

  it('leaves the other kind alone when a job is superseded', () => {
    const sweep = beginDedupJob('historical_sweep');
    beginDedupJob('find_all');
    beginDedupJob('find_all');

    expect(sweep.signal.aborted).toBe(false);
  });
});
