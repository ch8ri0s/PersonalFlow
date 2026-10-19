# macOS self-hosted runner (Apple Silicon, launchd)

Runs every `macos-latest`-era job: `build`, the 3 `e2e-shards`,
`e2e-extension`, nightly `e2e-slow`, `refresh-visual-baselines` and the macOS
entry of the `release` matrix (Swift helper + codesign + notarize).

Workflows select it with `runs-on: [self-hosted, pf-macos]`. GitHub adds
`self-hosted, macOS, ARM64` automatically; `pf-macos` is the routing label.

## One instance only

Register exactly **one** macOS runner. The E2E shards each launch Electron
with remote debugging on port 9222 and open real windows; two at once on the
same Mac collide. With one runner the three shards run one after another
(longer wall-clock than hosted, but deterministic).

## Isolation — read before installing

A native runner is **not** sandboxed. Every job runs as the macOS user the
runner runs as, with that user's:

- **login keychain** — the `release` job imports the Apple signing cert
  (`CSC_LINK`) into a keychain, and any step could try to read existing items;
- `~/.ssh`, `~/.gitconfig`, `~/.npmrc`, `~/.config/gh`, browser profiles,
  Claude/Hermes tokens, everything in your home directory;
- network access to your LAN and anything listening on localhost.

**Strongly recommended: a dedicated standard (non-admin) macOS user**, e.g.
`pf-ci`, with nothing in its keychain and no access to your files:

1. System Settings → Users & Groups → Add User → Standard, name `pf-ci`.
2. Log in as `pf-ci` once, install Xcode CLT if prompted, run the install
   below **as `pf-ci`**.
3. Keep `pf-ci` logged in in the background (fast user switching:
   Control Center → user icon → switch back to yourself). The runner is a
   LaunchAgent and E2E needs that user's GUI session — it stops when `pf-ci`
   logs out or the Mac sleeps.
4. System Settings → Energy: prevent automatic sleep while on power if you
   want CI to run while you're away.

Installing under your own account works, but then the list above is exposed
to every branch that runs CI.

**Never let fork PRs reach this runner** — see `../README.md`. As a second
line of defence, the PR-triggered macOS jobs (`build`, `e2e-shards`,
`e2e-extension`) route fork PRs to `macos-latest` in their `runs-on`
expression, so a fork can never be scheduled onto this Mac.

**Stronger isolation (optional, not set up here).** This runner is
persistent: one job can leave files or launch agents behind for the next.
Personal-account repos have no runner groups to restrict it further. If that
matters, either register with `--ephemeral` and re-register after each job
(needs a PAT, like the Linux pool), or run each job in a throwaway macOS VM
(e.g. [tart](https://tart.run) with its GitHub Actions integration).

## Install (you run these)

Prereqs: Xcode command line tools (`xcode-select --install`) — node-gyp and
`swift build` need them. Node is installed per job by `actions/setup-node`;
Playwright installs Chromium per job into the user's cache.

1. Get a registration token (valid 1 hour):
   github.com/ch8ri0s/PersonalFlow/settings/actions/runners/new → macOS →
   copy the value after `--token` (do not run GitHub's snippet — the script
   does the equivalent and verifies the download checksum).

2. As the runner user, from a checkout of this repo:

   ```bash
   ci/runners/macos/setup.sh install
   ```

   It prompts for the token (hidden input), downloads the latest
   `actions-runner-osx-arm64` release into `~/actions-runner-personalflow`,
   checks its published SHA-256, registers with label `pf-macos` and
   installs + starts the launchd LaunchAgent (`svc.sh`).

   Overrides: `RUNNER_DIR`, `RUNNER_NAME`, `RUNNER_VERSION`, `RUNNER_TOKEN`
   (env vars).

3. Check the Runners settings page shows `pf-macos-<host>` as **Idle**.

## Operate

| Task       | Command                                                                              |
| ---------- | ------------------------------------------------------------------------------------ |
| Status     | `ci/runners/macos/setup.sh status`                                                   |
| Logs       | `~/Library/Logs/actions.runner.ch8ri0s-PersonalFlow.<name>/`                         |
| Stop/start | `cd ~/actions-runner-personalflow && ./svc.sh stop` / `./svc.sh start`               |
| Remove     | `ci/runners/macos/setup.sh uninstall` (asks for a remove token), then delete the dir |

The runner self-updates (it is long-lived, unlike the Linux containers).

## Known differences from `macos-latest`

- `@visual` screenshot baselines were captured on GitHub's runner; your Mac
  renders differently. They are already excluded from the PR E2E shards; run
  **Refresh Visual Baselines** once on this runner to re-capture.
- The workspace persists between jobs in `_work/`; `actions/checkout` cleans
  the repo dir, and the `actions/cache` keys still apply.
