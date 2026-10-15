// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — one cancel channel covers every in-flight dedup job.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  beginDedupJob,
  endDedupJob,
  cancelDedupJobs,
  isDedupJobActive,
} from '../../../src/electron/handlers/migrated/dedupJobControllers';

describe('dedupJobControllers', () => {
  beforeEach(async () => {
    // Module-level registry: drain anything a previous test left behind.
    cancelDedupJobs();
    for (const kind of ['find_all', 'historical_sweep'] as const) {
      const controller = await beginDedupJob(kind);
      endDedupJob(kind, controller);
    }
  });

  it('reports nothing to cancel when idle', () => {
    expect(cancelDedupJobs()).toEqual([]);
  });

  it('isDedupJobActive reports active and queued jobs without aborting them (Story 54.2)', async () => {
    expect(isDedupJobActive('historical_sweep')).toBe(false);

    const findAll = await beginDedupJob('find_all');
    const sweepPending = beginDedupJob('historical_sweep');

    // The queued sweep counts as active; probing never aborts either job.
    expect(isDedupJobActive('historical_sweep')).toBe(true);
    expect(isDedupJobActive('find_all')).toBe(true);
    expect(findAll.signal.aborted).toBe(false);

    endDedupJob('find_all', findAll);
    const sweep = await sweepPending;
    expect(sweep.signal.aborted).toBe(false);
    endDedupJob('historical_sweep', sweep);

    expect(isDedupJobActive('historical_sweep')).toBe(false);
    expect(isDedupJobActive('find_all')).toBe(false);
  });

  it('aborts every active or queued job and names them', async () => {
    const findAll = await beginDedupJob('find_all');
    const sweepPending = beginDedupJob('historical_sweep');

    const aborted = cancelDedupJobs();

    expect(aborted.sort()).toEqual(['find_all', 'historical_sweep']);
    expect(findAll.signal.aborted).toBe(true);
    endDedupJob('find_all', findAll);
    const sweep = await sweepPending;
    expect(sweep.signal.aborted).toBe(true);
    endDedupJob('historical_sweep', sweep);
  });

  it('forgets a job once it ends', async () => {
    const findAll = await beginDedupJob('find_all');
    endDedupJob('find_all', findAll);

    expect(cancelDedupJobs()).toEqual([]);
    expect(findAll.signal.aborted).toBe(false);
  });

  it('waits for a superseded job to finish before starting its replacement', async () => {
    const stale = await beginDedupJob('find_all');
    let freshStarted = false;

    const freshPending = beginDedupJob('find_all').then((controller) => {
      freshStarted = true;
      return controller;
    });

    expect(stale.signal.aborted).toBe(true);
    await Promise.resolve();
    expect(freshStarted).toBe(false);

    endDedupJob('find_all', stale);
    const fresh = await freshPending;
    expect(fresh.signal.aborted).toBe(false);
    endDedupJob('find_all', fresh);
  });

  it('does not let a superseded run clear the newer registration', async () => {
    const stale = await beginDedupJob('find_all');
    const freshPending = beginDedupJob('find_all');
    endDedupJob('find_all', stale);
    const fresh = await freshPending;

    endDedupJob('find_all', stale);

    expect(cancelDedupJobs()).toEqual(['find_all']);
    expect(fresh.signal.aborted).toBe(true);
    endDedupJob('find_all', fresh);
  });

  it('skips an already queued job when a newer same-kind job supersedes it', async () => {
    const active = await beginDedupJob('find_all');
    const stalePending = beginDedupJob('find_all');
    const freshPending = beginDedupJob('find_all');

    endDedupJob('find_all', active);
    const stale = await stalePending;
    expect(stale.signal.aborted).toBe(true);

    let freshStarted = false;
    void freshPending.then(() => {
      freshStarted = true;
    });
    await Promise.resolve();
    expect(freshStarted).toBe(false);

    endDedupJob('find_all', stale);
    const fresh = await freshPending;
    expect(fresh.signal.aborted).toBe(false);
    endDedupJob('find_all', fresh);
  });

  it('serializes the other job kind without aborting it', async () => {
    const sweep = await beginDedupJob('historical_sweep');
    let findAllStarted = false;
    const findAllPending = beginDedupJob('find_all').then((controller) => {
      findAllStarted = true;
      return controller;
    });

    expect(sweep.signal.aborted).toBe(false);
    await Promise.resolve();
    expect(findAllStarted).toBe(false);

    endDedupJob('historical_sweep', sweep);
    const findAll = await findAllPending;
    expect(findAll.signal.aborted).toBe(false);
    endDedupJob('find_all', findAll);
  });
});
