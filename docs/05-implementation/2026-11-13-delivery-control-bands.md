# Delivery control bands: detection and tier 1

Status: implemented (detection + tier 1 `log`). Tiers 2 and 3 are declared, not wired.
Source: AI-native SDLC playbook, "Maintenance and closing the loop".

## What it is

`scripts/control-bands/run.cjs` (`npm run control-bands`) is a deterministic script with no model involved. It runs daily in `.github/workflows/control-bands.yml` and on demand. It scores three delivery process metrics against a trailing baseline and logs any breach to the job summary and a JSON artifact (`control-bands-report`). It never invokes Claude, never opens issues or PRs, and never writes to the repository. A breach exits 0. Exit 1 means a runtime (GitHub) error and exit 2 means a usage or config error.

| Metric           | Period                  | Value                                                               | Bad  |
| ---------------- | ----------------------- | ------------------------------------------------------------------- | ---- |
| `ci_pass_rate`   | UTC day                 | CI/CD success / (success + failure)                                 | low  |
| `nightly_pass`   | each scheduled run      | Nightly Tests: 1 = success, 0 = failure                             | low  |
| `pr_cycle_hours` | UTC merge day           | median hours opened → merged, PRs into `dev`, scored on ln-hours    | high |

## Layout

| File                                   | Role                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------ |
| `scripts/control-bands/bands.yaml`     | Config: windows, rules, sample floors, direction, tiers                  |
| `scripts/control-bands/stats.cjs`      | Pure: rolling mean/σ, severity, Western Electric rules, tier             |
| `scripts/control-bands/classify.cjs`   | Pure: run classification (infra vs signal), period builders              |
| `scripts/control-bands/config.cjs`     | Load + validate `bands.yaml` (unknown key = error)                       |
| `scripts/control-bands/evaluate.cjs`   | Pure: periods → points, breaches, Markdown                               |
| `scripts/control-bands/github.cjs`     | Thin read-only `gh api` source (injected; never used by tests)           |
| `scripts/control-bands/run.cjs`        | Orchestration + CLI                                                      |
| `tests/unit/config/control-bands-*.test.ts` | Unit + fast-check property tests (vitest project `node`)            |

`bands.yaml` sits next to its validator rather than at the repo root. It configures this one script, and the root is kept for project-wide tooling. `js-yaml`, already a dependency, parses it with `CORE_SCHEMA`, so only plain data is accepted. The tests live in `tests/unit/config/` because that is where the other `scripts/*.cjs` tests live and the `node` project includes it. A `tests/unit/scripts/` directory would match no vitest project, so its tests would never run.

## Statistics

- **Baseline.** Each point gets the mean and sample σ of up to `window` *eligible* periods before it. The point itself is never part of its own baseline. Outage days are skipped rather than averaged in, which is why the window counts periods, not calendar days.
- **Severity.** A signed z-score, oriented so positive is always bad. σ is floored at `min_sigma`, because a flat baseline (all-green days) has σ = 0. No point is scored until `min_baseline` eligible periods exist.
- **Rules.** The four classic Western Electric rules, bad side only:
  - `we1`: 1 point beyond 3σ → tier 3
  - `we2`: 2 of 3 consecutive beyond 2σ → tier 2
  - `we3`: 4 of 5 consecutive beyond 1σ → tier 1
  - `we4`: 8 consecutive on the bad side of the mean → tier 1

  `we1` and `we2` catch spikes. `we3` and `we4` catch slow drift that never crosses 2σ. For `we2` and `we3` the current point must itself be beyond the limit.
- **Tier.** The σ zone of the strongest rule a point fired, which is the playbook's 1σ log / 2σ diagnose / 3σ propose.
- **Log scale.** Cycle times are heavy-tailed: p50 is about 7 h and p90 about 90 h over the last 300 PRs. On a linear σ every slow PR would be a 3σ event, so the metric is scored on ln(hours), and the report shows the geometric centre.

## Data traps and how they are handled

Run classes, from `classify.cjs`:

| Class               | Rule                                                                                         | Treatment            |
| ------------------- | -------------------------------------------------------------------------------------------- | -------------------- |
| `zero_step_failure` | failure; every executed job ran 0 steps within `zero_step_max_seconds` (Actions billing lapse) | infra, excluded      |
| `queue_timeout`     | cancelled after ≥ `queue_timeout_hours`; every executed job at 0 steps (no self-hosted runner) | infra, excluded      |
| `startup_failure`   | workflow produced no jobs                                                                    | infra, excluded      |
| `cancelled`         | any other cancellation (concurrency-superseded, manual)                                      | benign, excluded     |
| `pass` / `fail`     | success / failure or timed_out with executed steps                                           | the only outcomes    |

- Job lists are fetched only for *suspects*: failures of at most `suspect_failure_max_seconds` and cancellations of at least `queue_timeout_hours`. That was about 290 job calls for 120 days. Locally they are cached in the OS temp dir; CI runs with `--no-cache`. A short failure with no job data is classed as a real failure; the script never guesses it is infrastructure.
- **Minimum sample.** A period with fewer than `min_sample` outcomes is reported as `insufficient_sample` (or `infrastructure_only` when it has none). It is neither scored nor used in any baseline. For CI, a day needs at least 4 outcomes.
- The runs API returns at most 1000 results for a filtered query. When a date range reaches that cap, the source splits it into smaller ranges, down to single days. It fails loudly only if one day alone reaches the cap, rather than silently truncating the baseline.
- Merged PRs come from the pulls list, which `pull-requests: read` covers. The repo is private, so the search API was avoided. The list is paged newest-updated first and stops at the first page older than the history start.

The report includes `infrastructure_by_workflow[*].windows`: infra days merged into outage windows, split only by a day with a real outcome. On the 2026-11-13 run these matched the known outages:

- CI/CD: zero-step Sep 14–27 (the report starts on Sep 14; raw data shows it starting Sep 9) and Oct 8–24.
- CI/CD: queue timeouts from Oct 19 (mixed in with the zero-step tail) through Nov 7.
- Nightly: zero-step Sep 14–30, and Oct 12–23 followed by queue timeouts Oct 26 – Nov 10.

## Tuning evidence (2026-11-13, live, read-only)

- **60 days:** 3 breaches in 37 scored periods, all on `pr_cycle_hours`:
  - Oct 2: `we2` + `we3`, tier 2
  - Oct 3: `we3`, tier 1
  - Oct 4: `we4`, tier 1

  This is the backlog of PRs held up while CI could not run during the September billing lapse merging at once, with a median of 226 h on Oct 2. It is a real cycle-time signal.
- **120 days:** 6 breaches in 123 scored periods. The other three are nightly `we4` on Aug 5–7: eight or more consecutive red nightlies, the drift rule doing its job.
- `ci_pass_rate` fired nothing. Its baseline is 0.66 ± 0.24, because PR-branch CI includes red-first and in-progress runs. Combined with daily samples of 4–20, that leaves the band wide.

## Known limits

- A control band detects *change*. A metric that is chronically bad does not breach. The nightly baseline is about 30 % green, so three red nights in a row (Nov 11–13) score only 0.6σ each. Catching that needs a spec limit (an absolute floor), not a band.
- `ci_pass_rate` uses one σ for every day regardless of that day's sample size. A p-chart (σ = √(p(1−p)/nᵢ) per day) would be tighter on busy days. That is a candidate follow-up.
- Breaching points stay in later baselines, so a long excursion widens its own band.

## Tiers 2 and 3: what wiring them needs

Both are declared in `bands.yaml` with `wired: false`, and `config.cjs` rejects `wired: true` for them.

- **Tier 2 (diagnose).** A separate job, gated on the JSON report having a tier ≥ 2 breach, that runs Claude headless and read-only with the tool list in `bands.yaml`. It needs a secret and `id-token`, so it should sit outside this minimal-permission job. Its output is an `intent.md` in the Stage-1 format posted to a triage queue, plus a timestamped log of breach → intent latency (the playbook's leading indicator).
- **Tier 3 (propose).** PR-only routes into the normal review gate, or named pre-approved runbooks, with branch protection as the hard stop. It needs dedup against already-open findings (an exact body-marker key, not search) and a dismissal record that feeds band tuning.
