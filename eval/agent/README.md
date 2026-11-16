# Agent Config Evals (coding agent, not the product)

Regression tests for the configuration that steers the **coding agent**:
root `CLAUDE.md`, the nested `src/**/CLAUDE.md` / `tests/CLAUDE.md` guides,
`.claude/{skills,agents,commands,hooks,settings.json}`, `AGENTS.md` and
`REVIEW.md`. These files change agent behaviour as much as code changes app
behaviour, so they get an eval suite. This follows the "Continuous evals in
CI" play of Anthropic's AI-native SDLC playbook: replay real past tasks
non-interactively, check the outcome deterministically, track the pass rate,
and later block config changes that lower it.

**Not to be confused with `eval/prompts/`**, which scores the **product's**
shipped LLM prompts (entity extraction, dedup, classification) against the
bundled Gemma model. The two suites share conventions (a `cases`/fixtures
directory, transient `out/`, `latest-metrics.json`, nightly/weekly-only
workflow) and nothing else.

|              | `eval/prompts/`                            | `eval/agent/` (this)                        |
| ------------ | ------------------------------------------ | ------------------------------------------- |
| Under test   | product prompts in `src/services/**`       | `CLAUDE.md`, `.claude/**`, hooks            |
| Model        | local Gemma (ONNX)                         | Claude Code (`claude -p`)                   |
| Unit of work | fixture → prompt → scored output           | past task → agent edits a worktree → checks |
| Workflow     | `nightly-prompt-eval.yml` (gating ratchet) | `agent-evals.yml` (report-only)             |
| npm          | `eval:prompts`, `eval:ratchet`             | `eval:agent`                                |

## Layout

```
eval/agent/
  README.md           this note
  check.mjs           check runner: case + worktree → JSON result (pure parts unit-tested)
  run.mjs             runner: worktree, config overlay, agent (claude | stub), checks, cleanup
  cases/<id>.json     one eval case per file (id == filename)
  stubs/good/<id>.diff  recorded known-good solution (the merged PR's diff)
  stubs/bad/<id>.diff   a deliberately wrong solution, to prove the checks bite
  out/                  run output (git-ignored): latest.json, latest-metrics.json,
                        summary.md, cases/<id>.{json,patch,agent.json}
tests/unit/eval/agentEvalCheck.test.ts         unit tests (node project, PR path)
tests/unit/eval/agentEvalWorkflow.guard.test.ts  workflow guard (triggers, perms, cache, pins)
.github/workflows/agent-evals.yml              weekly + manual, report-only
```

## What an eval case is

A real past task: a prompt plus deterministic checks that define an
acceptable outcome. Each case comes from a merged PR on `dev` and pins:

- `source.pr`, `source.base_commit` (the PR's first parent; the agent starts
  there), `source.merge_commit` (the accepted solution), and optionally
  `source.solution_paths` when the case is carved out of a larger PR (the
  part of the merged diff that answers the prompt; #981 and #1028 below).
- `rules`: which configuration rules the case exercises. When a case starts
  failing, this tells you which guide or skill to look at.
- `prompt`: the task as a user would ask it, describing the symptom rather
  than the fix. It may name an interface that a hidden test depends on (a
  prop name, a migration filename), because a real ticket would too.
- `hidden_tests`: the PR's own test files, read from `merge_commit` by sha and
  written into the worktree **after** the agent finishes and **after** its
  diff is captured. The agent never sees them, and they replace any version
  the agent wrote.
- `checks`: see below.
- optional `agent: { max_turns, allowed_tools, timeout_s }` overrides.

### The config overlay

The base commit carries the configuration from that time. To test the current
configuration, the runner checks out every config path (`OVERLAY_GLOBS` in
`run.mjs`) from `--config-ref` (default `HEAD`) on top of the old tree, and
deletes config files that no longer exist. It snapshots that tree (`git
write-tree`) before the agent starts, so the overlay never shows up in the
agent's diff. Running the same case with two `--config-ref` values is an A/B
test of a config change.

Known limitation: the overlaid guides can mention files or scripts that don't
exist yet at an old base commit. Prefer recent PRs when adding cases, and
retire a case when its base is too far behind the guides to be fair.

### Case format

```jsonc
{
  "id": "kebab-case-id", // == filename, names worktrees
  "title": "One line",
  "source": {
    "pr": 980,
    "base_commit": "<40-char sha>",
    "merge_commit": "<40-char sha>",
    "solution_paths": ["src/..."], // optional: carved out of a larger PR
  },
  "rules": ["CLAUDE.md > Critical Rules > i18n ..."],
  "prompt": "As a user would ask it, no solution leaked.",
  "hidden_tests": [{ "path": "tests/unit/...test.tsx", "ref": "<merge sha>" }],
  "checks": [/* see below */],
}
```

### Check types (deterministic only, no LLM judge)

| type                       | passes when                                                                                | fields                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `command`                  | argv exits with `expect_exit` (default 0) within `timeout_s` (default 900)                 | `run` (argv array, no shell), `files` (globs for `{changed_files}`) |
| `diff_contains`            | regex matches an **added** line in ≥ `min_files` (default 1) in-scope files                | `pattern`, `paths`, `exclude_paths`, `min_files`                    |
| `diff_not_contains`        | regex matches no added line in scope                                                       | `pattern`, `paths`, `exclude_paths`                                 |
| `paths_untouched`          | no change (either side of a rename) matches the globs                                      | `paths`                                                             |
| `paths_added_only`         | every change under the globs is a new file (e.g. migrations)                               | `paths`                                                             |
| `path_added`               | some new file's path matches the regex (e.g. naming convention)                            | `pattern`                                                           |
| `existing_tests_unchanged` | no pre-existing test file deleted/edited; with `allow_additions`, edits may only add lines | `allow_additions`, `paths`                                          |

`{changed_files}` in a command expands to the agent's non-deleted changed
files filtered by `files`; if nothing matches, the check is skipped and
counted as passed (e.g. eslint when no source file changed). Static checks run
first, then commands in declared order, after the hidden tests are in place.
A case passes when every check passes.

## The starter set

| Case                                   | PR    | Rule exercised                                                                                           | What fails a plausible wrong answer                                                                                                                                         |
| -------------------------------------- | ----- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spinner-translated-label-decorative`  | #980  | i18n: reuse the existing `common.loading` key; a11y: no nested live regions; sweep every call site       | hardcoded `aria-label`, a new locale key, decorative only on 1-2 call sites, hidden a11y test                                                                               |
| `nway-merge-emits-graph-change`        | #1010 | AD-28: emit through the injected `GraphChangePort`, not a new `broadcastKgChange` (ratchet)              | copying the existing `broadcastKgChange` sites; bumping the ratchet baseline; hidden handler test                                                                           |
| `observations-history-index-migration` | #981  | migrations: new file only, never edit a shipped one; self-contained; `IF NOT EXISTS`; 14-digit timestamp | editing the observations-table migration; relative imports; out-of-scope service edits; hidden migration test (index serves the query, `down()` drops only it, no backfill) |
| `mcp-link-contacts-creates-relation`   | #974  | fix the caller's wrong option keys; don't widen the service contract                                     | adding `from_entity_id` aliases to `createRelation`; hidden tool test incl. non-Contact refusal                                                                             |
| `duplicate-check-timer-leak`           | #1028 | fix the cause; don't touch vitest config/setup or weaken existing tests                                  | `.skip`/retries, setup-file teardown hacks, edited assertions; hidden unmount tests                                                                                         |

Every case also runs `npm run typecheck` and eslint on the changed source
files. The starter cases' accepted solutions (the merged diff, limited to
`solution_paths` where set) pass their case's checks under `--stub`. Only the
#980 stubs are committed, as the worked example.

Writing the migration case turned up a guide drift: `src/database/CLAUDE.md`
says timestamps are zero-padded to `000000`, but shipped migrations
(including #981's own `20261018200000-…`) use `010000`–`300000` slots. The
check therefore enforces only the 14-digit + kebab-case shape. Fix the guide
or the convention, and then tighten the regex.

## How to run

```bash
npm run eval:agent -- --dry-run                       # validate cases, check shas exist, print the plan; free
npm run eval:agent -- --stub eval/agent/stubs/good --case spinner-translated-label-decorative   # free
npm run eval:agent -- --stub eval/agent/stubs/bad  --case spinner-translated-label-decorative   # free, must fail
npm run eval:agent -- --case <id>                     # real: calls claude -p (costs money/quota)
npm run eval:agent                                    # real: all cases, sequential
# options: --config-ref <ref>  --keep  --out <dir>  --max-budget-usd <n>  --min-pass-rate <0..1>
node eval/agent/check.mjs --case eval/agent/cases/<id>.json --worktree <dir> --base <tree-ish>   # checks only
```

Worktrees go under `$TMPDIR/pf-agent-eval-*` (outside the repo, so Claude
Code doesn't also load the outer checkout's `CLAUDE.md`) and are removed
afterwards unless `--keep`. The repo's `node_modules` is symlinked in, so on
a laptop the agent could write to your real `node_modules`. CI is ephemeral
and its cache is restore-only.

The agent runs as `claude -p <prompt> --output-format json --max-turns 40
--allowedTools <list> --max-budget-usd 3`. The default allow-list
(`DEFAULT_ALLOWED_TOOLS`) is Read/Edit/Write/Glob/Grep plus vitest, typecheck,
eslint and read-only git: no network, no git writes, no installs. There is no
`--dangerously-skip-permissions`; a tool outside the list is denied.

## Adding a case

1. Pick a merged PR that is small, self-contained and teaches a rule the
   configuration claims to enforce (Critical Rules, nested-guide traps,
   MEMORY lessons). Turn incidents into cases too.
2. `base_commit` = `git rev-parse <merge>^1`; `merge_commit` = the merge sha.
3. Write the prompt from the PR's problem statement, not its solution.
4. Hidden tests = the PR's new or changed test files at the merge sha.
5. Add checks that catch the wrong answers you'd expect. Each `rules` entry
   should map to at least one check.
6. `npm run eval:agent -- --dry-run`, then record
   `git diff <base> <merge> [-- <solution_paths>] > eval/agent/stubs/good/<id>.diff` and confirm
   `--stub eval/agent/stubs/good --case <id>` passes. A case the accepted
   solution can't pass is a broken case. A hand-written bad stub is
   optional but proves the checks bite.

## Cost and runtime

The dry run, stub runs and unit tests are free.

A real run, per case: an Opus-class agent session of roughly 15–40 turns over
a large repo. Most input tokens are cache reads of the system prompt, the
guides and files already read. Estimate **$0.50–$2.50 per case** at API
prices. The `--max-budget-usd 3` cap bounds the worst case. **A full run costs
about $0.50–$2.50 times the number of cases, capped at $3 times the number of
cases.** The workflow authenticates
with `CLAUDE_CODE_OAUTH_TOKEN` (the same subscription token as the other
Claude workflows), so in practice it draws on subscription usage limits
rather than per-token billing. The dollar figures in `latest.json`
(`total_cost_usd`) are still the right number to watch.

Runtime per case: 5–20 min of agent time (capped at 30) plus about 1 min of
checks. Locally the good stub took 20 s end to end (typecheck 13 s, eslint 4
s, hidden test 1 s); hosted 2-core runners are about 3x slower. Add install
(~1 min on a cache hit, ~5 min on a miss). **A full weekly run takes about
40–90 min, sequential**; the job timeout is 150.

## From scaffold to gate

Today the suite is **report-only**: the workflow runs weekly or on dispatch
and never fails on pass rate. It fails only on a harness error. To make it a
gate:

1. **Measure noise.** Run the full suite 3–5 times on one config. Agent runs
   are not deterministic: note which cases flip between identical runs and
   whether the flips are the agent or the checks. Fix flaky checks; for a
   flaky agent outcome, consider running the case k times and scoring a
   majority (`pass@k`).
2. **Grow the set to 20–50 cases** across layers (renderer, IPC, KG
   services, migrations, plugins, extension) so one case is ≤5% of the
   score, and add every incident the configuration should have prevented.
3. **Baseline and ratchet.** `out/latest-metrics.json` already has the
   `{ metrics: { name: { score, fixtures } } }` shape `eval/prompts/ratchet.mjs`
   reads. Commit `eval/agent/baselines/baseline.json` with a tolerance sized
   from step 1, and gate with `decideRatchet` (reuse it, don't fork it), or use
   `--min-pass-rate` as a cruder floor.
4. **PR trigger.** Add `pull_request` with `paths: ['CLAUDE.md',
'**/CLAUDE.md', '.claude/**', 'AGENTS.md', 'REVIEW.md']`, running with
   `--config-ref` = the PR head. Compare against the base config's stored
   result rather than re-running both. Update
   `tests/unit/eval/agentEvalWorkflow.guard.test.ts` at the same time; it
   currently pins the triggers to schedule + dispatch on purpose.
5. **Merge check.** Make the job required for those paths, with the owner of
   the configuration as the approver for a lowered score (playbook
   governance). Keep logs: upload `latest.json` each run (already done, 90
   days) and chart `case_pass_rate` over time.
