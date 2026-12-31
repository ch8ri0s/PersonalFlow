# Self-hosted CI runners

Some of PersonalFLOW's GitHub Actions jobs run on self-hosted runners instead of
GitHub-hosted ones: pushes to `dev`, scheduled workflows and trusted Claude
requests. Pull requests, releases and manual builds are always hosted. The workflow logic is unchanged; only `runs-on:` differs.
Branch protection, PR status checks, Sonar (AutoScan), claude-review and
Auto-fix keep working because the jobs still run in GitHub Actions.

| Pool  | Where                     | Label      | Setup                       | Jobs                                                                           |
| ----- | ------------------------- | ---------- | --------------------------- | ------------------------------------------------------------------------------ |
| Linux | Docker on the Mac (arm64) | `pf-linux` | [`linux/`](linux/README.md) | CI gates on a push to `dev`, Claude workflows on plain issues, Linux nightlies |
| macOS | Native on the Mac         | `pf-macos` | [`macos/`](macos/README.md) | nightly e2e-slow, visual baselines                                             |

**Not covered:** releases and manual dispatches of the CI/CD workflow. SignPath,
which signs the Windows installer, only accepts a build when every job before the
signing request ran on a GitHub-hosted runner. Those jobs therefore ignore the
variables below.

## Billing context (checked 2026-10-19)

- **No per-minute fee for self-hosted runners today.** GitHub announced a
  $0.002/min platform charge for self-hosted runners on private repos
  (2025-12-16, due 2026-03-01) and postponed it within about two days. GitHub's
  billing docs still say Actions usage is free for self-hosted runners, but
  GitHub has not withdrawn the idea.
- **Not documented:** whether self-hosted jobs run while the account is blocked
  for "recent account payments have failed". Community reports suggest the
  block applies to hosted runners only. The first PR CI run on these runners is
  the test. Artifact uploads and the Actions cache use GitHub storage and may be
  refused separately.

## How workflows pick a runner

Every self-hosted `runs-on:` reads a repository variable and falls back to the
self-hosted label set:

```yaml
runs-on: ${{ fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
runs-on: ${{ fromJSON(vars.PF_MACOS_RUNS_ON || '["self-hosted","pf-macos"]') }}
```

### Switching back to hosted runners

Settings → Secrets and variables → Actions → **Variables** → New repository
variable. Include the double quotes: the value is parsed as JSON.

| Variable           | Value             |
| ------------------ | ----------------- |
| `PF_LINUX_RUNS_ON` | `"ubuntu-latest"` |
| `PF_MACOS_RUNS_ON` | `"macos-latest"`  |

Delete the variables to return to self-hosted. You can also switch one pool
only, for example Linux back to hosted while macOS stays on the Mac.

## Registering the runners (you run these)

1. **Lock down fork PRs first.** Open Settings → Actions → General.
   - Under "Fork pull request workflows in private repositories", make sure
     **Run workflows from fork pull requests** is **unchecked**. That is the
     default; leave every option below it off.
2. **Linux pool.** Follow [`linux/README.md`](linux/README.md): create a
   fine-grained PAT, `cp .env.example .env`, then `docker compose up -d --build`.
3. **macOS runner.** Follow [`macos/README.md`](macos/README.md). Ideally create
   a dedicated `pf-ci` macOS user, get a registration token, then run
   `ci/runners/macos/setup.sh install`.
4. **Check** that github.com/ch8ri0s/PersonalFlow/settings/actions/runners
   shows the `pf-linux-*` runners and `pf-macos-*` as **Idle**.
5. **Test** by re-running the checks on the PR that introduced this directory.
   Jobs should show "Runner name: pf-…" in their setup log. If they stay
   _Queued_, the label doesn't match an online runner. If they fail in about 2s
   with the billing message, the billing block also covers self-hosted runners;
   only fixing billing helps then.

## Security model

- **No secrets in the repo.** The registration token is typed into
  `setup.sh` and never stored. The Linux PAT lives only in
  `ci/runners/linux/.env`, which is gitignored. Workflow secrets stay in GitHub
  Secrets, as before.
- **Self-hosted runners execute whatever the branch under test contains**, with
  that workflow's secrets. The repository is **public**, and GitHub advises
  against self-hosted runners on public repositories: approving a fork PR's run
  too fast, a Dependabot bump that runs new install scripts, or any PR branch
  could run unreviewed code on the Mac. So:
  - **no pull request ever runs on these runners**, whoever opened it. Every
    job a pull_request-family event (`pull_request`, `pull_request_target`,
    `pull_request_review`, `pull_request_review_comment`, and `issue_comment`
    on a PR) can start routes PRs to a GitHub-hosted runner in its `runs-on`
    (the **PR guard**, below). Hosted runners are free on a public repository;
  - the self-hosted runners only take trusted events: a push to `dev` (code a
    maintainer merged), a manual dispatch of the nightly workflows, the scheduled
    workflows, and an `@claude` request on a plain issue (trusted commenters
    only);
  - no workflow uses `pull_request_target`. Never add one: its runs skip the
    fork approval step and get the repository's secrets.

### PR guard

PR-reachable jobs put a PR check in front of the variable lookup:

```yaml
runs-on: ${{ github.event.pull_request && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
```

The CI/CD workflow uses a stricter form, so that releases and manual builds are
hosted as well:

```yaml
runs-on: ${{ github.event_name != 'push' && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
```

On any PR event the payload has a `pull_request` object and the expression
yields the hosted label. On every other event `github.event.pull_request` is empty, so the expression falls through to the
usual lookup. This matters because the Linux containers are not clean between
jobs: the writable layer, including the work dir, survives each restart (see
[`linux/docker-compose.yml`](linux/docker-compose.yml)). PR code that ran
there could leave files behind for the next trusted job.

`tests/unit/architecture/fork-pr-runner-ci-gate.test.ts` parses every workflow
and fails when a PR-reachable job targets a self-hosted label without the
guard; an older fork-only guard (`head.repo.fork && …`) is rejected too. It also
fails when a job of the CI/CD workflow could reach a self-hosted runner on
anything but a push.

**`issue_comment` needs a resolver.** An `@claude` comment on a PR arrives as
`issue_comment`, whose payload has no `pull_request` object, so the guard above
would evaluate to self-hosted. `claude.yml` therefore runs a `pr-origin` job
first. It reads the event payload only (the issue's `pull_request` link), with
no checkout and no API call, and the `claude` job routes on its output:

```yaml
runs-on: ${{ needs.pr-origin.outputs.pr != 'false' && 'ubuntu-latest' || fromJSON(vars.PF_LINUX_RUNS_ON || '["self-hosted","pf-linux"]') }}
```

The `!= 'false'` check fails closed: an empty output routes to the hosted
runner. The test rejects the event-payload guard in any workflow triggered by
`issue_comment`, and it accepts the `needs.<job>.outputs.pr` guard only when
that resolver job runs no actions.

**The guard is defence in depth, not the boundary.** For `pull_request` events
GitHub reads the workflow file from the PR's merge commit, so a fork PR can
edit `runs-on` in its own copy of the workflow. What actually keeps fork code
off the Mac is that fork workflows don't run without your approval:

- the repository is public, so set Settings → Actions → General →
  "Approval for running fork pull request workflows from contributors" →
  **Require approval for all external contributors**; and
- read a fork PR's workflow changes before you approve its run. A fork PR that
  edits `runs-on` back to a self-hosted label would reach the Mac once
  approved.

You change these settings yourself; nothing in the repo changes them.

- **Comment- and label-triggered workflows:**
  - `claude.yml` runs on `@claude` in issue and PR comments and reviews.
  - `agent-dispatch.yml` runs when the `agent:go` label is applied.

  On a private repo, only people with repo access can comment, and only triage
  or write access can label. Don't add outside collaborators without reviewing
  these two workflows first.

- **Linux containers** don't mount the Docker socket and run with
  `no-new-privileges`. Each runner registration is ephemeral (one job, then it
  re-registers), but the container's filesystem persists across those restarts.
- **The macOS runner is not sandboxed.** It runs as a macOS user with that
  user's keychain and home directory. Use a dedicated standard user; see
  [`macos/README.md`](macos/README.md#isolation--read-before-installing).
- Personal-account repos have no runner groups. Both runners are registered at
  repo scope, so no other repository can use them.
