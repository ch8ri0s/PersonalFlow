# Self-hosted CI runners

PersonalFLOW's GitHub Actions jobs run on self-hosted runners instead of
GitHub-hosted ones. The workflow logic is unchanged; only `runs-on:` differs.
Branch protection, PR status checks, Sonar (AutoScan), claude-review and
Auto-fix keep working because the jobs still run in GitHub Actions.

| Pool  | Where                     | Label      | Setup                       | Jobs                                                                               |
| ----- | ------------------------- | ---------- | --------------------------- | ---------------------------------------------------------------------------------- |
| Linux | Docker on the Mac (arm64) | `pf-linux` | [`linux/`](linux/README.md) | 19 jobs: all CI gates, Claude workflows, release helpers, Linux nightlies          |
| macOS | Native on the Mac         | `pf-macos` | [`macos/`](macos/README.md) | `build`, E2E shards + extension, nightly e2e-slow, visual baselines, macOS release |

**Not covered:** the `windows-latest` entry of the `release` matrix. It stays on
a GitHub-hosted runner, so Windows packaging only works while hosted billing
works.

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

Every `runs-on:` reads a repository variable and falls back to the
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
  that workflow's secrets. This is acceptable only because:
  - the repo is private, so only collaborators can push branches or open PRs;
  - fork PR workflows are off (step 1 above);
  - the PR-triggered macOS jobs send fork PRs to `macos-latest` in their
    `runs-on`, so a fork never reaches the Mac even if fork workflows were
    enabled;
  - no workflow uses `pull_request_target`. Never add one that checks out PR
    code on these runners.
- **Comment- and label-triggered workflows:**
  - `claude.yml` runs on `@claude` in issue and PR comments and reviews.
  - `agent-dispatch.yml` runs when the `agent:go` label is applied.

  On a private repo, only people with repo access can comment, and only triage
  or write access can label. Don't add outside collaborators without reviewing
  these two workflows first.

- **Linux containers** don't mount the Docker socket and run with
  `no-new-privileges`. Each one is ephemeral: one job, then it re-registers.
- **The macOS runner is not sandboxed.** It runs as a macOS user with that
  user's keychain and home directory. Use a dedicated standard user; see
  [`macos/README.md`](macos/README.md#isolation--read-before-installing).
- Personal-account repos have no runner groups. Both runners are registered at
  repo scope, so no other repository can use them.
