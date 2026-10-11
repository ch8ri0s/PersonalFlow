# Agentic Kanban pipeline — board-driven, softcom-dev-workflow-based

> Status: implemented 2026-10-09 (workflows, board bridge, phase prompts);
> 2026-10-11 settled for a solo setup: everything under the personal account,
> the 5-minute sweep is the trigger, long phases run on a self-hosted runner.
> Supersedes the v1 `agent:go` single-shot dispatch described in the
> `agent-task` issue template's earlier revision.
> Engine: **softcom-dev-workflow 2.0.0** (Softcom Claude plugin — DEFINITION ·
> EXECUTION · DAY layers). BMAD v6 stays the intent engine (`_bmad-output/`).

## What it is

A GitHub Projects (v2) board is the entry point. Every card is a GitHub issue.
Dragging a card into a `▶` column launches exactly one phase of the delivery
loop on a GitHub Actions runner; the agent runs the matching softcom skill
headless, records its result on the issue and on the card branch, moves the
card to `👀 Review` (or `⛔ Blocked`), and stops. **Nothing starts without a
drag.** The human stays the decider at every gate the plugin declares
(post-frame, post-check, pre-implement, pre-promote) and at the merge.

```
            ┌──────────┐  drag   ┌──────────┐  drag  ┌──────────┐  drag  ┌──────────┐
  Inbox ──▶ │ ▶ Frame  │ ──────▶ │ ▶ Slice  │ ─────▶ │ ▶ Ship   │ ─────▶ │▶ Validate│
            └────┬─────┘         └────┬─────┘        └────┬─────┘        └────┬─────┘
  beats 1-2 frame+check     beat 3 split → sub-issues   beat 4 → PR     beat 5 certify
                 ▼                     ▼                   ▼                 ▼
            👀 Review ◀───────────────────────────────────────────────  ⛔ Blocked
                 │  feedback as a comment, then drag                        │
                 ▼                                                          │
            ┌──────────┐   push + replies    ┌──────────┐  after merge      │
            │ ▶ Fix    │ ──────────────────▶ │ ▶ Close  │ ──▶ ✅ Done  ◀────┘ (human)
            └──────────┘                     └──────────┘
   release card: `release vX.Y.Z` ──drag──▶ ▶ Release ──▶ release/vX.Y.Z → main PR
```

| Column       | Phase label      | Plugin beat / skill (run headless)                               | Human reads next                                   |
| ------------ | ---------------- | ---------------------------------------------------------------- | -------------------------------------------------- |
| `▶ Frame`    | `agent:frame`    | beats 1-2: `/softcom-frame` → `/softcom-check` (+ `softcom-render`) | frame, contract-check totals, gaps checklist       |
| `▶ Slice`    | `agent:slice`    | beat 3: `/softcom-slice`; ≥2 slices → one sub-issue card each     | slice table, child cards, dependency order         |
| `▶ Ship`     | `agent:ship`     | beat 4: `/softcom-ship --engine=bmad --base=dev --enforce-coverage` | the PR (criteria → test table, green-facts DoD)    |
| `▶ Validate` | `agent:validate` | beat 5: `sfc-day-shipper` procedure (quartet, CI wait, reviewer) | certification comment on the PR; merge decision    |
| `▶ Fix`      | `agent:fix`      | beat 4 re-entry: review threads + red checks → push + replies     | the updated PR                                     |
| `▶ Close`    | `agent:close`    | phase 7: `/close-the-loop` → `MEMORY.md` lesson / next-intent card | lesson PR or new card                              |
| `▶ Release`  | `agent:release`  | `/release` git-flow: `release/vX.Y.Z` → `main` PR                 | the release PR; publish after merge                |

State columns: `Inbox` (new cards), `⏳ Running` (a phase is executing),
`👀 Review` (the agent is done; read the issue's latest `## ▶ <phase>` comment),
`⛔ Blocked` (precondition missing or a gate failed twice; the comment says
what to do), `✅ Done` (set by the built-in "item closed → Done" automation).

## The user's typical loop

1. **File a card** with the *Agent task* issue template (user story, EARS
   criteria, out-of-scope). The template's `agent-task` label fires
   `kanban-intake.yml`, which adds the issue to the board in `Inbox`.
2. **Drag to `▶ Frame`.** Within ~5 to 10 min the card is `⏳ Running`; when it
   lands in `👀 Review`, read the comment: the five frame fields, the
   contract-check totals, the red flags and the gaps as a checklist. Answer
   gaps in a reply and drag back to `▶ Frame` to re-frame, or **lock the
   contract by dragging to `▶ Slice`** (or straight to `▶ Ship` when it is
   obviously one slice).
3. **Slice** creates one sub-issue per slice; each is its own card in `Inbox`.
   Drag the first one to `▶ Ship`. Dependent slices wait for its merge.
4. **Ship** opens the PR. CI, the diff-coverage, mutation and integration
   gates and the automated Claude review fire on their own.
5. Drag to `▶ Validate` for a certification pass, or leave review comments on
   the PR and drag to `▶ Fix`. Repeat until green and certified.
6. **Merge** (you, in GitHub). The issue closes via `Closes #n`; the built-in
   automation moves the card to `✅ Done`.
7. Optionally drag to `▶ Close` to route the signal (lesson, next intent).
8. **Release**: file an issue titled `release vX.Y.Z` with the *Release card*
   template, drag to `▶ Release`, merge the release PR, publish the GitHub
   release — packaging runs on publish (`optimized-unified-ci-cd.yml`).

## How it works

- **`kanban-poll.yml`** (every 5 min, `workflow_dispatch` for an immediate or
  dry run) runs `scripts/kanban/board.cjs poll`: open issue · this repo ·
  launch column · no `agent:*` label → `agent:<phase>`. This sweep is the
  trigger. GitHub Actions has no event for a Projects v2 column move, and
  `projects_v2_item` webhooks exist for organization-owned projects only
  (verified against GitHub's webhook schema in `github/docs`, 2026-10), so
  a board under a personal account has nothing to relay. Five to ten minutes
  between the drag and `⏳ Running` is noise on a run that lasts hours; it was
  judged not worth an organization, a GitHub App and an edge function.
- **`kanban-intake.yml`** (on the `agent-task` / `release-card` label) adds
  the issue to the board in `Inbox` with the PAT — deterministic intake that
  does not depend on the board's built-in auto-add filter.
- **`agent-dispatch.yml`** (on `issues: labeled`, `agent:*`) resolves the phase,
  checks out `dev`, moves the card to `⏳ Running`, composes the prompt
  (`.github/agent-prompts/_preamble.md` + `<phase>.md`), installs the plugin
  from the Softcom marketplace, runs Claude Code, reads `.agent/outcome`
  (`review` | `blocked` | `done`), moves the card, removes the label. One run
  per card at a time (`concurrency` keyed on the issue number). It runs on a
  **self-hosted runner** (§ Runner); the poll and intake jobs stay on hosted
  runners since they take seconds.
- **Card branch**: `feature/issue-<n>-<slug>`, created by the first phase and
  shared by all phases; the slice folder is
  `_bmad-output/implementation-artifacts/issue-<n>-<slug>/` (`frame.md`,
  `STATE.md`, `contract-check-report.md/.html`, `facts.yaml`, `slices.md`) per
  the plugin's BMAD v6 adapter. The durable record is the issue thread + the
  PR; `.sfc/` and `.agent/` are gitignored caches.
- **Gates stay the plugin's.** The phase prompts never re-implement the gate
  chain; they invoke the skills and add only what the runner needs: headless
  defaults (no `AskUserQuestion`), the branch convention, repo gate commands,
  the outcome file. `_operating-rules.md` (fresh evidence, root cause before
  fix, two attempts then halt) binds in every phase.

## Setup (once)

1. **Board** — a Projects v2 board under your account, board layout, column
   field = `Status`, owner and number in `.github/kanban.json`
   (`users/ch8ri0s/projects/1`). Browser-driven setup prompt (Claude in
   Chrome): `agentic-kanban-pipeline-browser-setup.md`.
2. **Secrets** (repository → Settings → Secrets):
   - `CLAUDE_CODE_OAUTH_TOKEN` — already used by the review workflow.
   - `PROJECT_TOKEN` — a **fine-grained** PAT, resource owner = your account,
     repository access = this repo, repository permissions Contents / Issues /
     Pull requests read-write, Metadata read, Workflows read-write only if the
     agent may edit `.github/workflows`, and the account permission
     **Projects: read-write**. Used for board writes, labels, pushes and
     `gh pr create` so that CI and the review fire on agent PRs (a label or a
     PR made with the workflow's own `GITHUB_TOKEN` triggers nothing).
   - `SOFTCOM_PLUGINS_TOKEN` — PAT with Contents read on the Softcom marketplace
     repo (`Softcom-Technologies-Organization/claude-plugins`) if it is private.
     Override the repo with the variable `SOFTCOM_PLUGINS_REPO`.
   - Variables (optional): `AGENT_MODEL` pins the model passed to Claude Code;
     `AGENT_RUNNER` overrides the dispatch runner label (default
     `self-hosted`; `ubuntu-latest` to fall back to hosted minutes);
     `AGENT_TIMEOUT_MINUTES` overrides the dispatch job cap (default `120`).
3. **Labels + columns** — from a machine with the PAT in the environment:
   ```bash
   PROJECT_TOKEN=… GITHUB_REPOSITORY=ch8ri0s/PersonalFlow \
     node scripts/kanban/board.cjs bootstrap --write-fields
   ```
   Creates the labels in `.github/kanban.json` and appends the missing
   `Status` options (existing options are kept verbatim). Re-run any time.
4. **Built-in board automations** (project → Workflows): *Item closed →
   ✅ Done*, *Pull request merged → ✅ Done*, *Item added → Inbox*. Intake is
   done by `kanban-intake.yml`; the built-in *Auto-add* may stay off.
5. **Runner** — see the next section. Without a registered runner, dispatch
   runs queue forever (or set `AGENT_RUNNER=ubuntu-latest` to spend hosted
   minutes).
6. **Dry run** — Actions → *Kanban Poll* → *Run workflow* with `dry_run` to see
   which cards would launch without labelling them.

## Runner (self-hosted, the cost decision)

A ship phase is hours of Claude Code. GitHub's hosted quota is 2,000 minutes
a month on Free and 3,000 on Pro for a private repository, so a handful of
cards would exhaust it. A self-hosted runner costs no minutes, builds this
repo's native modules and Swift helper where they are meant to build (macOS),
and keeps the gate chain on hardware you own.

**On a Mac (recommended — an always-on Mac mini is ideal):**

1. Prerequisites on the machine: Xcode Command Line Tools, Node 22
   (`.nvmrc`), `gh` (`brew install gh`), `git`, `uv` (BMAD skills), and a
   user account that is not an admin. Sign nothing in: the workflow brings its
   own tokens.
2. GitHub → repo → Settings → Actions → Runners → *New self-hosted runner* →
   macOS / ARM64. Follow the printed commands (`./config.sh --url
   https://github.com/ch8ri0s/PersonalFlow --token …`), keep the default
   labels (`self-hosted`, `macOS`, `ARM64`), name it e.g. `mac-mini-agent`.
3. Install it as a service so it survives reboots:
   `./svc.sh install && ./svc.sh start`. Settings → Runners must show it
   *Idle*.
4. Only ever register it on this **private** repository: a self-hosted runner
   on a public repo executes code from any fork's PR.

**On a Linux VM** (Infomaniak Public Cloud or Hetzner, 2 vCPU / 8 GB is
enough): same registration flow with the Linux package; the workflow's
`npm ci` + `npm run rebuild:node` build the natives for Linux. The macOS-only
Apple Contacts helper is simply not built there, which the test suite
tolerates.

**Job cap.** The dispatch job is bounded at 120 min until the first ship
phases have been observed end to end; raise `AGENT_TIMEOUT_MINUTES` (hosted
cap: 360) once a full ship run has completed. Start with two or three cards
through `▶ Frame` only — minutes each — to see where the plugin's headless
mode leaves `> Gap:` markers before paying for a ship run.

## Operating notes

- **Re-dispatch** = drag the card out and back into a `▶` column (the label is
  removed at the end of every run, so a new drop is a new launch).
- **A card in `⏳ Running` that stays there**: the run is at
  `Actions → Agent Dispatch`. If a run dies before the routing step, move the
  card by hand or run `node scripts/kanban/board.cjs status <n> review`. A
  run that never starts means the self-hosted runner is offline.
- **Direct labelling** still works: applying `agent:<phase>` by hand (or
  `/claude` mentions on issues via `claude.yml`) bypasses the board.
- **Beads** (`bd`) is not on the runner. Beads stays the local ledger for
  humans and interactive sessions; the pipeline's ledger is the issue thread
  and `STATE.md`.
- **Costs**: Claude usage goes through `CLAUDE_CODE_OAUTH_TOKEN`, i.e. your
  existing subscription; runner minutes are yours. The board makes every
  launch a deliberate act — there is no autonomous mode and none is planned
  until the plugin's `vetoIf` predicates are calibrated (sfc-day v2).
- **Instant trigger, if ever needed**: an organization-owned board emits
  `projects_v2_item` webhooks; a small relay (GitHub App → edge function →
  `agent:<phase>` label) existed in this repo's history (commit `b22cb807`)
  and was removed as not worth its moving parts for a solo setup.
- The plugin 2.0.0 dropped the fourth sector pack; PersonalFLOW runs with the
  universal six no-gos mapped to repo-concrete checks in `_preamble.md`. The
  1.x copies still under `.claude/skills/` (`contract-check`,
  `facts-first-*`, `squad-frame`) are for interactive sessions and can be
  removed once the marketplace plugin is installed locally.
