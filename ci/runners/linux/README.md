# Linux self-hosted runners (Docker)

Ephemeral GitHub Actions runners for every `ubuntu-latest`-era job in
`.github/workflows/`: preflight, quality (typecheck/lint/check:\*), tests,
coverage-gate, mutation-gate, integration-related, sprint-status, the E2E
aggregator, release-extension/notes/promote, legacy-check, the Claude
workflows and the Linux nightlies.

Workflows select them with `runs-on: [self-hosted, pf-linux]` (see
[Switching back to hosted runners](#switching-back-to-hosted-runners)).

## Where to run them

**On the Mac (recommended).** A PR fans out ~8 Linux jobs at once, including
two 4 GB-heap typechecks, vitest with coverage and Stryker. The M5 Pro / 64 GB
handles 4 replicas × 3 CPU / 8 GB comfortably. Containers are **linux/arm64**
there — fine: nothing in the Linux jobs needs x64, which is why workflows route
on the `pf-linux` label rather than on `X64`.

Trade-off: Linux CI only runs while Docker Desktop is up and the Mac is awake.
Queued jobs wait (up to 24 h) and start when a runner comes back.

**On the Hostinger VPS (not recommended).** 2 CPU / 7.8 GB already shared with
Hermes and gbrain. One replica at most, capped low, and expect the heavy jobs
(quality, tests, coverage-gate, mutation-gate) to be slow or OOM. If you do:

```bash
PF_RUNNER_REPLICAS=1 PF_RUNNER_CPUS=1.5 PF_RUNNER_MEMORY=4g docker compose up -d --build
```

Do not run the Mac and the VPS pools at the same time with the same label —
GitHub hands any job to any idle matching runner, so heavy jobs would land on
the VPS.

## What is in the image

`Dockerfile` = `myoung34/github-runner:ubuntu-noble` (actions/runner, git, gh,
jq, curl) + `build-essential`, `python3`, `pkg-config` (node-gyp fallback when a
native package has no prebuild for the host), and `ripgrep` for Preflight's
legacy-markers scan. Node is installed per job by
`actions/setup-node`, as on hosted runners.

E2E can run here too for non-PR jobs (pull requests always use GitHub-hosted
runners, see [`../README.md`](../README.md); the old `PF_E2E_RUNS_ON` variable is
no longer read).
Jobs cannot apt-install at run time (`no-new-privileges` disables sudo), so the
image bakes in Playwright's `install-deps chromium` list (Chromium libraries,
fonts, xvfb) plus the extra libraries Electron loads (GTK, libsecret, …), and
workflows skip `--with-deps` on self-hosted runners. Bump `PLAYWRIGHT_VERSION`
in the Dockerfile when `playwright` moves in `package-lock.json`, then rebuild
(`docker compose up -d --build --force-recreate`).

## Set up (you run these)

1. **Create a fine-grained PAT** — github.com → Settings → Developer settings
   → Fine-grained tokens → Generate:
   - Resource owner: `ch8ri0s`; Repository access: **Only select** →
     `PersonalFlow`
   - Repository permissions: **Administration: Read and write** (needed to
     register runners). Nothing else.
   - Expiry: 90 days or less; put a reminder in your calendar.

   Ephemeral runners re-register after every job, which is why this needs a
   PAT rather than the one-hour registration token from the UI.

2. **Configure**

   ```bash
   cd ci/runners/linux
   cp .env.example .env
   chmod 600 .env
   # edit .env, paste the PAT into GH_RUNNER_PAT=
   ```

   `.env` is gitignored (root `.gitignore`, `.env` pattern). Never commit it.

3. **Start**

   ```bash
   docker compose up -d --build
   docker compose logs -f --tail=50
   ```

   Expect `Runner successfully added` and `Listening for Jobs` × replicas.

4. **Check** — github.com/ch8ri0s/PersonalFlow/settings/actions/runners shows
   `pf-linux-*` runners as **Idle** with labels `self-hosted, Linux, ARM64,
pf-linux`.

## Operating

| Task                       | Command                                                   |
| -------------------------- | --------------------------------------------------------- |
| Stop all runners           | `docker compose down`                                     |
| Change replica count       | `docker compose up -d --scale runner=6`                   |
| Pristine filesystems       | `docker compose up -d --force-recreate`                   |
| Update runner/base (≤30 d) | `docker compose build --pull && docker compose up -d`     |
| Rotate the PAT             | edit `.env`, then `docker compose up -d --force-recreate` |

Auto-update is disabled inside the containers (an ephemeral runner that
self-updates would loop). GitHub stops assigning jobs to runners more than
~30 days behind the latest actions/runner release, so rebuild with `--pull`
monthly.

Stale offline runners left after a crash are auto-removed by GitHub after a
day; you can also delete them on the Runners settings page.

## Security notes

- **The PAT is not visible to jobs.** `UNSET_CONFIG_VARS=true` removes it from
  the runner's environment, and jobs run as the non-root `runner` user
  (`RUN_AS_ROOT=false`), which can't read the root entrypoint's original
  environment. `no-new-privileges` turns off `sudo`, so a job can't escalate.
  The one side effect: `docker compose down` can't deregister runners that are
  idle at the time. They show as offline and GitHub removes them after a day.
  Even so, keep the PAT narrow (one repo, Administration only, short expiry).
- The Docker socket is **not** mounted and containers run with
  `no-new-privileges`, so a job cannot reach the host's Docker daemon or other
  stacks.
- Jobs still run arbitrary code from the branch under test with the
  workflow's secrets. That is acceptable only because the repo is private and
  fork PR workflows are off — see `../README.md`.
