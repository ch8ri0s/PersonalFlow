// SPDX-License-Identifier: EUPL-1.2
/**
 * Fork PRs and Dependabot PRs must never reach a self-hosted runner.
 *
 * The pf-linux / pf-macos runners live on the owner's Mac and keep state
 * between jobs (the container's writable layer survives a restart). Any job a
 * pull_request-family event can start that targets a self-hosted label must
 * route fork PRs and Dependabot PRs to a GitHub-hosted runner in its
 * `runs-on`. Dependabot PRs come from a branch of this repository, so the fork
 * flag is false, yet they run the install scripts of package versions nobody
 * has reviewed:
 *
 *   ${{ (github.event.pull_request.head.repo.fork || github.event.pull_request.user.login == 'dependabot[bot]') && 'ubuntu-latest' || fromJSON(...) }}
 *
 * Jobs in a PR-triggered workflow whose `if:` makes them unreachable from a PR
 * are listed in RELEASE_ONLY_JOBS; the test re-checks each `if:` so removing
 * the event guard turns the exemption into a failure.
 */
import { describe, it, expect, vi } from 'vitest';

vi.unmock('fs');

import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { load } from 'js-yaml';

const WORKFLOWS_DIR = join(process.cwd(), '.github', 'workflows');

const PR_EVENTS = new Set([
  'pull_request',
  'pull_request_target',
  'pull_request_review',
  'pull_request_review_comment',
  // An issue_comment on a PR can check out that PR's head, but its payload has
  // no pull_request object — so it needs the looked-up guard below.
  'issue_comment',
]);

const SELF_HOSTED = /self-hosted|pf-linux|pf-macos/;
/**
 * Reads the fork flag and the PR author from the event payload — both empty on
 * issue_comment. The Dependabot clause is required, not optional.
 */
const EVENT_FORK_GUARD =
  /^\$\{\{\s*\(\s*github\.event\.pull_request\.head\.repo\.fork\s*\|\|\s*github\.event\.pull_request\.user\.login\s*==\s*'dependabot\[bot\]'\s*\)\s*&&\s*'(ubuntu|macos)-latest'\s*\|\|/;
/** Reads the fork flag from a resolver job that looked the PR up; fails closed. */
const RESOLVED_FORK_GUARD =
  /^\$\{\{\s*needs\.([\w-]+)\.outputs\.fork\s*!=\s*'false'\s*&&\s*'(ubuntu|macos)-latest'\s*\|\|/;

/** `workflow:job` → why no pull_request-family event can start it. */
const RELEASE_ONLY_JOBS: Record<string, string> = {
  'optimized-unified-ci-cd.yml:release':
    "if: requires event_name == 'release' or a workflow_dispatch with platform_build",
  'optimized-unified-ci-cd.yml:release-extension':
    "if: requires event_name == 'release'",
  'optimized-unified-ci-cd.yml:release-notes':
    "if: requires event_name == 'release'",
  'optimized-unified-ci-cd.yml:release-promote':
    "if: requires event_name == 'release'",
};

interface Job {
  'runs-on'?: unknown;
  if?: unknown;
  needs?: string | string[];
  steps?: Array<{ uses?: string }>;
}

interface Workflow {
  on?: unknown;
  true?: unknown; // YAML 1.1 parsers read a bare `on:` key as boolean true
  jobs?: Record<string, Job>;
}

function triggerNames(workflow: Workflow): string[] {
  const on = workflow.on ?? workflow.true;
  if (typeof on === 'string') return [on];
  if (Array.isArray(on)) return on.map(String);
  if (on && typeof on === 'object') return Object.keys(on);
  return [];
}

function runsOnText(job: Job): string {
  const runsOn = job['runs-on'];
  return Array.isArray(runsOn) ? runsOn.join(',') : String(runsOn ?? '');
}

/** Returns `workflow:job` keys that a fork PR could run on a self-hosted runner. */
export function findUnguardedJobs(
  file: string,
  source: string,
  exempt: Record<string, string> = RELEASE_ONLY_JOBS
): string[] {
  const workflow = load(source) as Workflow;
  const triggers = triggerNames(workflow);
  if (!triggers.some((t) => PR_EVENTS.has(t))) return [];
  const jobs = workflow.jobs ?? {};
  const eventGuardSuffices = !triggers.includes('issue_comment');

  // A resolver job may stay self-hosted only while it runs no actions at all
  // (no checkout): it reads the API and emits `fork`.
  const resolvers = new Set<string>();
  for (const job of Object.values(jobs)) {
    const resolver = RESOLVED_FORK_GUARD.exec(runsOnText(job).trim())?.[1];
    const needs = [job.needs ?? []].flat();
    const steps = jobs[resolver ?? '']?.steps ?? [];
    if (resolver && needs.includes(resolver) && steps.every((st) => !st.uses))
      resolvers.add(resolver);
  }

  const isGuarded = (runsOn: string): boolean => {
    if (eventGuardSuffices && EVENT_FORK_GUARD.test(runsOn)) return true;
    const resolver = RESOLVED_FORK_GUARD.exec(runsOn)?.[1];
    return resolver !== undefined && resolvers.has(resolver);
  };

  return Object.entries(jobs)
    .filter(([name, job]) => {
      const runsOn = runsOnText(job).trim();
      if (!SELF_HOSTED.test(runsOn) || isGuarded(runsOn)) return false;
      if (resolvers.has(name)) return false;
      return !(`${file}:${name}` in exempt);
    })
    .map(([name]) => `${file}:${name}`);
}

function workflowFiles(): string[] {
  return readdirSync(WORKFLOWS_DIR).filter((f) => /\.ya?ml$/.test(f));
}

function readWorkflow(file: string): string {
  return readFileSync(join(WORKFLOWS_DIR, file), 'utf-8');
}

describe('fork PR runner CI gate', () => {
  it('no pull_request-reachable job targets a self-hosted runner without the fork guard', () => {
    const offenders = workflowFiles().flatMap((f) =>
      findUnguardedJobs(f, readWorkflow(f))
    );
    expect(
      offenders,
      "add `(github.event.pull_request.head.repo.fork || github.event.pull_request.user.login == 'dependabot[bot]') && 'ubuntu-latest' ||` (or a resolver-job guard for issue_comment) to these runs-on"
    ).toEqual([]);
  });

  it.each(Object.keys(RELEASE_ONLY_JOBS))(
    '%s stays unreachable from pull_request events',
    (key) => {
      const [file, jobName] = key.split(':');
      const workflow = load(readWorkflow(file)) as Workflow;
      const job = workflow.jobs?.[jobName];
      expect(job, `${key} no longer exists — drop the exemption`).toBeDefined();

      const condition = String(job?.if ?? '');
      expect(condition).toMatch(/github\.event_name == 'release'/);
      expect(condition).not.toMatch(/pull_request/);
    }
  );

  it('flags an unguarded self-hosted job in a PR-triggered workflow', () => {
    const fixture = `
on:
  pull_request_review:
jobs:
  guarded:
    runs-on: \${{ (github.event.pull_request.head.repo.fork || github.event.pull_request.user.login == 'dependabot[bot]') && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
  hosted:
    runs-on: ubuntu-latest
  unguarded:
    runs-on: \${{ fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
  literal:
    runs-on: [self-hosted, pf-macos]
  forkOnly:
    runs-on: \${{ github.event.pull_request.head.repo.fork && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
`;
    // forkOnly: a Dependabot PR is not a fork, so a fork-only guard would send
    // it to the self-hosted runner.
    expect(findUnguardedJobs('fixture.yml', fixture, {})).toEqual([
      'fixture.yml:unguarded',
      'fixture.yml:literal',
      'fixture.yml:forkOnly',
    ]);
  });

  it('rejects the event-payload guard on issue_comment workflows', () => {
    const fixture = `
on:
  issue_comment:
jobs:
  claude:
    runs-on: \${{ (github.event.pull_request.head.repo.fork || github.event.pull_request.user.login == 'dependabot[bot]') && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
`;
    expect(findUnguardedJobs('fixture.yml', fixture, {})).toEqual([
      'fixture.yml:claude',
    ]);
  });

  it('accepts a resolved guard only from a checkout-free resolver job', () => {
    const resolved = (resolverSteps: string) => `
on:
  issue_comment:
jobs:
  pr-origin:
    runs-on: [self-hosted, pf-linux]
    steps:
${resolverSteps}
  claude:
    needs: pr-origin
    runs-on: \${{ needs.pr-origin.outputs.fork != 'false' && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
`;
    expect(
      findUnguardedJobs('ok.yml', resolved('      - run: echo fork=true'), {})
    ).toEqual([]);
    expect(
      findUnguardedJobs(
        'bad.yml',
        resolved('      - uses: actions/checkout@v5'),
        {}
      )
    ).toEqual(['bad.yml:pr-origin', 'bad.yml:claude']);
  });

  it('ignores workflows no pull_request-family event can start', () => {
    const fixture = `
on:
  schedule:
    - cron: '0 3 * * *'
jobs:
  nightly:
    runs-on: [self-hosted, pf-linux]
`;
    expect(findUnguardedJobs('fixture.yml', fixture, {})).toEqual([]);
  });
});
