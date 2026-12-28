// SPDX-License-Identifier: EUPL-1.2
/**
 * Installers are published on this repository's own releases, and the update
 * feed serves whichever release is `latest`. A release must therefore stay a
 * prerelease (never `latest`) until every platform has uploaded: otherwise
 * update checks fail for every existing install while the build runs.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('fs');

import { readFileSync } from 'fs';
import { createRequire } from 'node:module';
import { join } from 'path';
import { load } from 'js-yaml';

interface Job {
  needs?: string | string[];
  if?: string;
  permissions?: Record<string, string>;
  steps: Array<{ run?: string }>;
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
