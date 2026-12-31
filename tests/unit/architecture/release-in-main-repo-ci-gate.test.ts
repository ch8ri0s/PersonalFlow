// SPDX-License-Identifier: EUPL-1.2
/**
 * Installers are published on this repository's own releases, and the update
 * feed serves whichever release is `latest`. A release must therefore stay a
 * prerelease (never `latest`) until every platform has uploaded: otherwise
 * update checks fail for every existing install while the build runs.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('fs');
vi.unmock('child_process');

import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'path';
import { load } from 'js-yaml';

interface Job {
  needs?: string | string[];
  if?: string;
  permissions?: Record<string, string>;
  steps: Array<{ id?: string; run?: string }>;
}

const source = readFileSync(
  join(process.cwd(), '.github/workflows/optimized-unified-ci-cd.yml'),
  'utf-8'
);
const jobs = (load(source) as { jobs: Record<string, Job> }).jobs;
const scriptOf = (job: Job): string =>
  job.steps.map((step) => step.run ?? '').join('\n');

describe('releases are published in the main repository', () => {
  it('electron-builder publishes to ch8ri0s/PersonalFlow', () => {
    const config = createRequire(import.meta.url)(
      join(process.cwd(), 'electron-builder.config.cjs')
    ) as { publish: { owner: string; repo: string } };

    expect(config.publish).toMatchObject({
      owner: 'ch8ri0s',
      repo: 'PersonalFlow',
    });
    expect(source).not.toMatch(/personalflow-releases|RELEASES_REPO_TOKEN/);
  });

  it('holds the release as a prerelease before any platform is built', () => {
    expect(scriptOf(jobs['release-hold'])).toMatch(
      /gh release edit .*--prerelease$/m
    );
    expect(jobs.release.needs).toContain('release-hold');
    expect(jobs.release.if).toContain("needs.release-hold.result == 'success'");
  });

  it('makes the release latest only after every platform succeeded', () => {
    const promote = jobs['release-promote'];

    expect(promote.if).toContain("needs.release.result == 'success'");
    expect(scriptOf(promote)).toContain('--prerelease=false --latest');
    for (const [name, job] of Object.entries(jobs)) {
      if (name !== 'release-promote') {
        expect(scriptOf(job), name).not.toContain('--prerelease=false');
      }
    }
  });

  it.each(['release-hold', 'release', 'release-promote'])(
    '%s may write releases',
    (name) => {
      expect(jobs[name].permissions).toEqual({ contents: 'write' });
    }
  );
});

/** Runs the preflight "Decide strategy" script for an event with no changes. */
function decideFor(eventName: string): Record<string, string> {
  const step = jobs.preflight.steps.find((st) => st.id === 'decide');
  const script = (step?.run ?? '').replaceAll(
    /\$\{\{\s*(.*?)\s*\}\}/g,
    (_match, expression: string) => {
      if (expression === 'github.event_name') return eventName;
      if (expression.startsWith('steps.changes.outputs.')) return '0';
      return /\|\| '([^']*)'$/.exec(expression)?.[1] ?? '';
    }
  );
  // A real file, as on GitHub: Linux cannot reopen /dev/stdout when it is a socket.
  const dir = mkdtempSync(join(tmpdir(), 'pf-decide-'));
  const outputFile = join(dir, 'output');
  let output: string;
  try {
    execFileSync('bash', ['-e', '-c', script], {
      env: { ...process.env, GITHUB_OUTPUT: outputFile },
    });
    output = readFileSync(outputFile, 'utf-8');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return Object.fromEntries(
    output
      .trim()
      .split('\n')
      .map((line) => {
        const at = line.indexOf('=');
        return [line.slice(0, at), line.slice(at + 1)];
      })
  );
}

describe('a release is tested before it is packaged', () => {
  it('runs unit and E2E tests although its commit is already on main', () => {
    expect(decideFor('release')).toMatchObject({
      should_run_tests: 'true',
      should_run_e2e: 'true',
      should_build: 'true',
    });
  });

  it('still skips them for a pull request without relevant changes', () => {
    expect(decideFor('pull_request')).toMatchObject({
      should_run_tests: 'false',
      should_run_e2e: 'false',
      should_build: 'false',
    });
  });

  it('waits for both before packaging', () => {
    expect(jobs.release.needs).toEqual(
      expect.arrayContaining(['tests', 'e2e'])
    );
  });
});
