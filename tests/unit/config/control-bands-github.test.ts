// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for scripts/control-bands/github.cjs through an injected `exec` — no
 * `gh` process and no network. Checks the read-only `gh api` calls it makes,
 * NDJSON parsing, the job-list file cache and the split
 * of a date range that reaches the 1000-result API cap.
 */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const fs: typeof import('node:fs') = require('node:fs');
const os: typeof import('node:os') = require('node:os');
const path: typeof import('node:path') = require('node:path');
const { createGhSource } = require('../../../scripts/control-bands/github.cjs');

function fakeExec(responses: (args: string[]) => string) {
  const calls: string[][] = [];
  const exec = async (_bin: string, args: string[]) => {
    calls.push(args);
    return responses(args);
  };
  return { calls, exec };
}

const lines = (rows: unknown[]) =>
  rows.map((r) => JSON.stringify(r)).join('\n');

describe('createGhSource', () => {
  it('lists a workflow’s runs by name with GET-only `gh api` calls', async () => {
    const { calls, exec } = fakeExec((args) => {
      const url = args.find((a) => a.startsWith('repos/')) as string;
      if (url.includes('/workflows?'))
        return lines([
          { id: 7, name: 'Nightly Tests' },
          { id: 9, name: 'CI/CD' },
        ]);
      return lines([{ id: 1, conclusion: 'success' }]);
    });
    const source = createGhSource({
      repo: 'o/r',
      exec,
      ghBinary: '/gh',
      cacheDir: null,
    });
    const runs = await source.listWorkflowRuns({
      workflow: 'CI/CD',
      since: '2026-09-01',
    });
    expect(runs).toEqual([{ id: 1, conclusion: 'success' }]);
    expect(calls[1]).toContain(
      'repos/o/r/actions/workflows/9/runs?per_page=100&created=>=2026-09-01'
    );
    for (const args of calls) {
      expect(args[0]).toBe('api');
      expect(args).not.toContain('--method');
      expect(args).not.toContain('-X');
    }
  });

  it('fails loudly on an unknown workflow', async () => {
    const { exec } = fakeExec(() => lines([{ id: 9, name: 'CI/CD' }]));
    const source = createGhSource({
      repo: 'o/r',
      exec,
      ghBinary: '/gh',
      cacheDir: null,
    });
    await expect(
      source.listWorkflowRuns({ workflow: 'Nope', since: '2026-09-01' })
    ).rejects.toThrow(/no workflow named "Nope"/);
  });

  /** Answers like the runs API: newest first, at most 1000 per query. */
  function cappedRunsSource(runs: { id: number; created_at: string }[]) {
    const { calls, exec } = fakeExec((args) => {
      const url = args.find((a) => a.startsWith('repos/')) as string;
      if (url.includes('/workflows?')) return lines([{ id: 9, name: 'CI/CD' }]);
      const filter = url.split('created=')[1];
      const [from, to] = filter.startsWith('>=')
        ? [filter.slice(2), '9999-12-31']
        : filter.split('..');
      return lines(
        runs
          .filter((r) => {
            const day = r.created_at.slice(0, 10);
            return day >= from && day <= to;
          })
          .slice(0, 1000)
      );
    });
    const source = createGhSource({
      repo: 'o/r',
      exec,
      ghBinary: '/gh',
      cacheDir: null,
      now: () => new Date('2026-09-08T06:40:00Z'),
    });
    return { calls, source };
  }

  const runsPerDay = (days: string[], perDay: number) =>
    days.flatMap((day, d) =>
      Array.from({ length: perDay }, (_, i) => ({
        id: d * perDay + i,
        created_at: `${day}T12:00:00Z`,
      }))
    );

  it('splits the date range at the 1000-run API cap and returns every run once, newest first', async () => {
    const days = [8, 7, 6, 5, 4, 3, 2, 1].map((d) => `2026-09-0${d}`);
    const all = runsPerDay(days, 400);
    const { calls, source } = cappedRunsSource(all);
    const runs = await source.listWorkflowRuns({
      workflow: 'CI/CD',
      since: '2026-09-01',
    });
    expect(runs).toEqual(all);
    // The newest window stays open-ended, so runs created meanwhile count.
    expect(calls.some((c) => c[2].endsWith('created=>=2026-09-07'))).toBe(true);
  });

  it('fails loudly when a single day reaches the API cap', async () => {
    const { source } = cappedRunsSource(
      runsPerDay(['2026-09-08', '2026-09-03'], 1000)
    );
    await expect(
      source.listWorkflowRuns({ workflow: 'CI/CD', since: '2026-09-01' })
    ).rejects.toThrow(/2026-09-08.*API cap/);
  });

  it('caches job lists on disk and reads them back without calling gh', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bands-cache-'));
    const jobs = [{ name: 'Preflight', conclusion: 'failure', steps: [] }];
    const { calls, exec } = fakeExec(() => JSON.stringify(jobs));
    const source = createGhSource({
      repo: 'o/r',
      exec,
      ghBinary: '/gh',
      cacheDir: dir,
    });
    expect(await source.listRunJobs(42)).toEqual(jobs);
    expect(await source.listRunJobs(42)).toEqual(jobs);
    expect(calls).toHaveLength(1);
    expect(fs.existsSync(path.join(dir, 'jobs-42.json'))).toBe(true);
  });

  it('pages closed PRs newest-updated first, keeps merged ones, and stops once a page is older than `since`', async () => {
    const pr = (number: number, merged: string | null, updated: string) => ({
      number,
      created_at: '2026-08-01T00:00:00Z',
      merged_at: merged,
      updated_at: updated,
    });
    const page1 = [
      pr(9, '2026-09-05T00:00:00Z', '2026-09-06T00:00:00Z'),
      pr(8, null, '2026-09-04T00:00:00Z'),
      ...Array.from({ length: 97 }, (_, i) =>
        pr(100 + i, '2026-09-02T00:00:00Z', '2026-09-03T00:00:00Z')
      ),
      pr(7, '2026-08-20T00:00:00Z', '2026-08-31T00:00:00Z'),
    ];
    const { calls, exec } = fakeExec((args) =>
      args[1].includes('page=1')
        ? lines(page1)
        : lines([pr(1, '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z')])
    );
    const source = createGhSource({
      repo: 'o/r',
      exec,
      ghBinary: '/gh',
      cacheDir: null,
    });
    const prs = await source.listMergedPrs({
      base: 'dev',
      since: '2026-09-01',
    });
    expect(prs).toHaveLength(98);
    expect(prs[0]).toEqual({
      number: 9,
      created_at: '2026-08-01T00:00:00Z',
      merged_at: '2026-09-05T00:00:00Z',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toBe(
      'repos/o/r/pulls?state=closed&base=dev&sort=updated&direction=desc&per_page=100&page=1'
    );
  });

  it('resolves the repository from the checkout when none is given', async () => {
    const { calls, exec } = fakeExec((args) =>
      args[1] === 'repos/{owner}/{repo}' ? 'o/r\n' : '[]'
    );
    const source = createGhSource({ exec, ghBinary: '/gh', cacheDir: null });
    await source.listRunJobs(1);
    expect(calls[1]).toContain('repos/o/r/actions/runs/1/jobs?per_page=100');
  });
});
