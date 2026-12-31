// SPDX-License-Identifier: EUPL-1.2
/**
 * Pull requests must never reach a self-hosted runner, whoever opened them.
 *
 * The pf-linux / pf-macos runners live on the owner's Mac and keep state
 * between jobs (the container's writable layer survives a restart). A PR can
 * carry unreviewed code: a fork, a Dependabot bump running new install
 * scripts, or a PR approved too fast. GitHub advises against self-hosted
 * runners on public repositories for that reason. So any job a
 * pull_request-family event can start that targets a self-hosted label must
 * route every PR to a GitHub-hosted runner in its `runs-on`:
 *
 *   ${{ github.event.pull_request && 'ubuntu-latest' || fromJSON(...) }}
 *
 * `github.event_name != 'push' && ...` is accepted too: it also covers PRs.
 *
 * The release workflow is stricter. SignPath only signs the Windows installer
 * when every job before the signing request ran on a GitHub-hosted runner, so
 * there only a push to dev may reach a self-hosted runner.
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
/** Any pull_request payload routes to a hosted runner — empty on issue_comment. */
const EVENT_PR_GUARD =
  /^\$\{\{\s*github\.(event\.pull_request|event_name\s*!=\s*'push')\s*&&\s*'(ubuntu|macos)-latest'\s*\|\|/;
/** Only a push falls through to the rest of the expression. */
const PUSH_ONLY_GUARD =
  /^\$\{\{\s*github\.event_name\s*!=\s*'push'\s*&&\s*'(ubuntu|macos)-latest'\s*\|\|/;
/** Reads "is this a PR?" from a checkout-free resolver job; fails closed. */
const RESOLVED_PR_GUARD =
  /^\$\{\{\s*needs\.([\w-]+)\.outputs\.pr\s*!=\s*'false'\s*&&\s*'(ubuntu|macos)-latest'\s*\|\|/;

const RELEASE_WORKFLOW = 'optimized-unified-ci-cd.yml';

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

/** Returns `workflow:job` keys that a PR could run on a self-hosted runner. */
export function findUnguardedJobs(file: string, source: string): string[] {
  const workflow = load(source) as Workflow;
  const triggers = triggerNames(workflow);
  if (!triggers.some((t) => PR_EVENTS.has(t))) return [];
  const jobs = workflow.jobs ?? {};
  const eventGuardSuffices = !triggers.includes('issue_comment');

  // A resolver job may stay self-hosted only while it runs no actions at all
  // (no checkout): it reads the event payload and emits `pr`.
  const resolvers = new Set<string>();
  for (const job of Object.values(jobs)) {
    const resolver = RESOLVED_PR_GUARD.exec(runsOnText(job).trim())?.[1];
    const needs = [job.needs ?? []].flat();
    const steps = jobs[resolver ?? '']?.steps ?? [];
    if (resolver && needs.includes(resolver) && steps.every((st) => !st.uses))
      resolvers.add(resolver);
  }

  const isGuarded = (runsOn: string): boolean => {
    if (eventGuardSuffices && EVENT_PR_GUARD.test(runsOn)) return true;
    const resolver = RESOLVED_PR_GUARD.exec(runsOn)?.[1];
    return resolver !== undefined && resolvers.has(resolver);
  };

  return Object.entries(jobs)
    .filter(([name, job]) => {
      const runsOn = runsOnText(job).trim();
      if (!SELF_HOSTED.test(runsOn) || isGuarded(runsOn)) return false;
      return !resolvers.has(name);
    })
    .map(([name]) => `${file}:${name}`);
}

/**
 * Jobs that a release or a manual dispatch could run on a self-hosted runner.
 * A repository variable counts: its value can be a self-hosted label.
 */
export function findJobsNotHostedOnRelease(source: string): string[] {
  const jobs = (load(source) as Workflow).jobs ?? {};
  return Object.entries(jobs)
    .filter(([, job]) => {
      const runsOn = runsOnText(job).trim();
      const mayBeSelfHosted =
        SELF_HOSTED.test(runsOn) || runsOn.includes('vars.');
      return mayBeSelfHosted && !PUSH_ONLY_GUARD.test(runsOn);
    })
    .map(([name]) => name);
}

function workflowFiles(): string[] {
  return readdirSync(WORKFLOWS_DIR).filter((f) => /\.ya?ml$/.test(f));
}

function readWorkflow(file: string): string {
  return readFileSync(join(WORKFLOWS_DIR, file), 'utf-8');
}

describe('PR runner CI gate', () => {
  it('no pull_request-reachable job targets a self-hosted runner without the PR guard', () => {
    const offenders = workflowFiles().flatMap((f) =>
      findUnguardedJobs(f, readWorkflow(f))
    );
    expect(
      offenders,
      "add `github.event.pull_request && 'ubuntu-latest' ||` (or a resolver-job guard for issue_comment) to these runs-on"
    ).toEqual([]);
  });

  it('a release runs every job on a GitHub-hosted runner', () => {
    expect(
      findJobsNotHostedOnRelease(readWorkflow(RELEASE_WORKFLOW)),
      "SignPath refuses the build: use a hosted label, or start runs-on with `github.event_name != 'push' && 'ubuntu-latest' ||`"
    ).toEqual([]);
  });

  it('flags release jobs that could reach a self-hosted runner', () => {
    const fixture = `
on:
  release:
jobs:
  hosted:
    runs-on: \${{ matrix.os }}
  pushOnly:
    runs-on: \${{ github.event_name != 'push' && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
  prGuardOnly:
    runs-on: \${{ github.event.pull_request && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
  variableOnly:
    runs-on: \${{ fromJSON(vars.PF_MACOS_RUNS_ON) }}
  literal:
    runs-on: [self-hosted, pf-macos]
`;
    expect(findJobsNotHostedOnRelease(fixture)).toEqual([
      'prGuardOnly',
      'variableOnly',
      'literal',
    ]);
  });

  it('flags an unguarded self-hosted job in a PR-triggered workflow', () => {
    const fixture = `
on:
  pull_request_review:
jobs:
  guarded:
    runs-on: \${{ github.event.pull_request && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
  hosted:
    runs-on: ubuntu-latest
  unguarded:
    runs-on: \${{ fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
  literal:
    runs-on: [self-hosted, pf-macos]
  forkOnly:
    runs-on: \${{ github.event.pull_request.head.repo.fork && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
`;
    // forkOnly: the old fork-only guard sent same-repo PRs (Dependabot, a PR
    // approved too fast) to the self-hosted runner.
    expect(findUnguardedJobs('fixture.yml', fixture)).toEqual([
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
    runs-on: \${{ github.event.pull_request && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
`;
    expect(findUnguardedJobs('fixture.yml', fixture)).toEqual([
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
    runs-on: \${{ needs.pr-origin.outputs.pr != 'false' && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
`;
    expect(
      findUnguardedJobs('ok.yml', resolved('      - run: echo pr=true'))
    ).toEqual([]);
    expect(
      findUnguardedJobs(
        'bad.yml',
        resolved('      - uses: actions/checkout@v5')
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
    expect(findUnguardedJobs('fixture.yml', fixture)).toEqual([]);
  });
});
