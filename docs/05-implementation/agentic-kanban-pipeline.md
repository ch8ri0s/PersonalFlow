# Agentic Kanban pipeline — board-driven, softcom-dev-workflow-based

> Status: implemented 2026-10-09 (workflows, board bridge, phase prompts);
> 2026-10-11 two modes: personal (5-minute sweep is the trigger) and organization
> (Supabase Edge Function relay, sweep as backstop).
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
2. **Drag to `▶ Frame`.** ~5 min later the card is `⏳ Running`; when it lands
   in `👀 Review`, read the comment: the five frame fields, the contract-check
   totals, the red flags and the gaps as a checklist. Answer gaps in a reply
   and drag back to `▶ Frame` to re-frame, or **lock the contract by dragging
   to `▶ Slice`** (or straight to `▶ Ship` when it is obviously one slice).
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

- **Two modes, one contract.** _Personal mode_ (default): board, repository
  and PAT all under the user account; the 5-minute sweep below is the
  trigger, because GitHub delivers `projects_v2_item` webhooks for
  organization-owned projects only (verified against the docs' webhook
  schema, 2026-10). _Organization mode_: the board lives in an organization
  the user owns and the relay below labels the card within seconds; the
  sweep becomes the backstop. Switching is `project.owner` /
  `project.ownerType` in `.github/kanban.json` plus the App install.
- **`kanban-poll.yml`** (every 5 min, `workflow_dispatch` for an immediate or
  dry run) runs `scripts/kanban/board.cjs poll`: open issue · this repo ·
  launch column · no `agent:*` label → `agent:<phase>`. In personal mode this
  is the trigger; expect 5 to 10 minutes between the drag and `⏳ Running`,
  which is noise on a run that lasts hours.
- **`supabase/functions/github-kanban-relay`** (organization mode) — a GitHub
  App subscribed to `projects_v2_item` posts every card change to this
  Supabase Edge Function. The function verifies the `X-Hub-Signature-256` HMAC, keeps
  only Status-field edits (and newly created items), resolves the card's issue
  over GraphQL, applies the same rule as the sweep (open issue · this repo ·
  launch column · no `agent:*` label) and applies `agent:<phase>` with the
  PAT, so the drag fires `agent-dispatch.yml` within seconds. The contract is
  read from `.github/kanban.json` on `dev` through the contents API (cached
  5 min), so there is one source of truth. Core logic is runtime-agnostic
  (`relay.ts`, unit-tested under vitest); `index.ts` is the Deno wrapper.
  GitHub Actions itself has no event for a Projects v2 column move, which is
  why the relay exists.
- **`agent-dispatch.yml`** (on `issues: labeled`, `agent:*`) resolves the phase,
  checks out `dev`, moves the card to `⏳ Running`, composes the prompt
  (`.github/agent-prompts/_preamble.md` + `<phase>.md`), installs the plugin
  from the Softcom marketplace, runs Claude Code, reads `.agent/outcome`
  (`review` | `blocked` | `done`), moves the card, removes the label. One run
  per card at a time (`concurrency` keyed on the issue number).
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

1. **Board** — a Projects v2 board, board layout, column field = `Status`,
   owner and number in `.github/kanban.json` (personal mode: the user's
   project, e.g. `users/ch8ri0s/projects/1`). Organization mode only: create
   the board under an organization you own, set `project.ownerType` to
   `organization` and `project.owner` to the org; its built-in *auto-add*
   cannot see a user-owned repo, which is what `kanban-intake.yml` is for
   (it also works in personal mode and keeps intake deterministic).
   Browser-driven setup prompts (Claude in Chrome):
   `agentic-kanban-pipeline-browser-setup.md`.
2. **Secrets** (repository → Settings → Secrets):
   - `CLAUDE_CODE_OAUTH_TOKEN` — already used by the review workflow.
   - `PROJECT_TOKEN` — personal mode: a **fine-grained** PAT, resource owner
     = your account, repository access = this repo, repository permissions
     Contents / Issues / Pull requests read-write, Metadata read, Workflows
     read-write only if the agent may edit `.github/workflows`, and the
     account permission **Projects: read-write**. Organization mode: a
     **classic** PAT with scopes `repo` + `project` (a fine-grained PAT has
     one resource owner and cannot write both an org board and a user repo).
     Used for board writes, labels, pushes and `gh pr create` so that CI and
     the review fire on agent PRs.
   - `SOFTCOM_PLUGINS_TOKEN` — PAT with Contents read on the Softcom marketplace
     repo (`Softcom-Technologies-Organization/claude-plugins`) if it is private.
     Override the repo with the variable `SOFTCOM_PLUGINS_REPO`.
   - Variable `AGENT_MODEL` (optional) — pins the model passed to Claude Code.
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
5. **Relay** (organization mode only; skip in personal mode) — deploy the
   Edge Function and point a GitHub App at it:

   ```bash
   # from the repo root, Supabase CLI logged in and linked to the project
   supabase secrets set \
     GITHUB_TOKEN=<the PROJECT_TOKEN PAT> \
     GITHUB_WEBHOOK_SECRET=<random 32+ chars> \
     GITHUB_REPOSITORY=ch8ri0s/PersonalFlow \
     KANBAN_CONFIG_REF=dev
   supabase functions deploy github-kanban-relay --no-verify-jwt
   # → https://<project-ref>.supabase.co/functions/v1/github-kanban-relay
   ```

   Then GitHub → Settings → Developer settings → GitHub Apps → *New GitHub
   App* on the board's owner: webhook URL = the function URL, webhook secret
   = `GITHUB_WEBHOOK_SECRET`, permissions **Projects: read** (organization) and
   **Metadata: read**, subscribe to **Projects v2 item**, install the App on
   the organization (and the repo). The *ping* delivery must show `200`.
   `--no-verify-jwt` is required: GitHub signs with its own secret, not a
   Supabase JWT; the function enforces the HMAC itself and answers `401`
   otherwise. A failed delivery returns `500` and can be redelivered from the
   App's *Recent deliveries*; the sweep covers the rest.
6. **Dry run** — Actions → *Kanban Poll* → *Run workflow* with `dry_run` to see
   which cards would launch without labelling them.

## Operating notes

- **Re-dispatch** = drag the card out and back into a `▶` column (the label is
  removed at the end of every run, so a new drop is a new launch).
- **Relay health**: the GitHub App's *Recent deliveries* page is the log
  (`200` with `{"outcome": …}` per card move). Supabase → Edge Functions →
  logs show the same outcome line per delivery id. Rotate the PAT in both
  places (`PROJECT_TOKEN` repository secret and the `GITHUB_TOKEN` function
  secret) at the same time.
- **A card in `⏳ Running` that stays there**: the run is at
  `Actions → Agent Dispatch`; the job is capped at 350 min. If a run dies
  before the routing step, move the card by hand or run
  `node scripts/kanban/board.cjs status <n> review`.
- **Direct labelling** still works: applying `agent:<phase>` by hand (or
  `/claude` mentions on issues via `claude.yml`) bypasses the board.
- **Beads** (`bd`) is not on the runner. Beads stays the local ledger for
  humans and interactive sessions; the pipeline's ledger is the issue thread
  and `STATE.md`.
- **Costs**: a ship phase is hours of Claude Code on a hosted runner; the
  frame/slice/close phases are minutes. The board makes every launch a
  deliberate act — there is no autonomous mode and none is planned until the
  plugin's `vetoIf` predicates are calibrated (sfc-day v2).
- The plugin 2.0.0 dropped the fourth sector pack; PersonalFLOW runs with the
  universal six no-gos mapped to repo-concrete checks in `_preamble.md`. The
  1.x copies still under `.claude/skills/` (`contract-check`,
  `facts-first-*`, `squad-frame`) are for interactive sessions and can be
  removed once the marketplace plugin is installed locally.
