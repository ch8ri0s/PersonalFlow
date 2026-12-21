---
title: 'Story 91.6: Evaluate the default model'
type: 'chore'
created: '2026-12-11'
status: 'done'
baseline_commit: 'facddf6167bdfd33ced6b916f4c8b2bbd766b88e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-91-5-ask-about-my-contacts-in-plain-language.md'
final_revision: '8286f4a27342ee6dae0534a42ddf02e172d4aa2d'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** AD-29's default tag (`qwen3.5:4b-q4_K_M`), its minimum Ollama version and the SM-L4 threshold (NFR-CF4) are provisional. Nothing measures how well the default model plans plain-language questions, and nothing can be rerun before a release.

**Approach:** A fixed evaluation set in the repo (`eval/nl-query/`), built per Story 84.3's method: each case runs k times per model, and pass@1 plus pass^k are recorded. It drives the shipped `NLQueryService` over the real `OllamaProvider` in en, fr and de, with `think: false` taken from the constant module. It runs on both pinned tags, records the results, and sets the SM-L4 threshold in a committed gate file. The runner fails below that threshold, so it can serve as a manual release gate.

## Boundaries & Constraints

**Always:**

- Measure what ships. Prompts, schema, retry, `num_ctx` and `think` come from `src/`. Only the executor is stubbed; it records the plan. Model tags come from `OLLAMA_DEFAULT_MODEL` / `OLLAMA_ALTERNATIVE_MODEL`, never from literals. Temperature stays at the model default, as in production.
- "PersonalFLOW tools" means the planner's tool surface: the `fts` / `semantic` / `graph` plan, its relation and filter allow-lists, and `NLQueryExecutor`. A plan passes when the executor would answer the question correctly with it. Phone and email questions are excluded, because 91.5's pre-route answers them without the model.
- Same intents in en, fr and de, so per-language rates compare.
- The SM-L4 metric is pass@1 on the default model. The threshold applies to each language.
- Only the PR path runs model-free tests: the scorer, the aggregation, the gate, and the shape of the committed files.
- If the default tag or the minimum version must change, only `src/services/ai/ollamaConfig.ts` changes (a seed change to AD-29).

**Never:**

- No prompt, schema, port or executor change. This story measures; it does not tune.
- No CI workflow runs the eval: runners have no Ollama. No `11434` literal and no direct `ollama` / `ai-sdk-ollama` import. The harness goes through `OllamaProvider` and `OLLAMA_BASE_URL`.
- Do not make the 9b tag the default. It would break the 8 GB Apple Silicon floor.

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                         | Expected Output / Behavior                                            | Error Handling           |
| ------------------------- | ------------------------------------- | --------------------------------------------------------------------- | ------------------------ |
| Full run                  | Ollama up, both tags pulled           | `out/latest.json` written; gate checked on the default model          | below threshold → exit 1 |
| `--record`                | same                                  | `results.json` rewritten (rates, latency, failures, version, digests) | N/A                      |
| Ollama down               | nothing on `OLLAMA_BASE_URL`          | stops before any trial, says to start Ollama                          | exit 1                   |
| Tag not pulled            | default tag missing                   | stops, prints `ollama pull <tag>`                                     | exit 1                   |
| Schema failure            | no valid plan after the shipped retry | trial fails with `no_plan`                                            | N/A                      |
| Question routed to lookup | pre-route takes it                    | trial fails with `lookup_route` (the set guards against this)         | N/A                      |

</frozen-after-approval>

## Code Map

- `src/services/kg/intelligence/NLQueryService.ts` -- `query()` runs the budget check, then the lookup, the gate and the plan; constructed with a port and a recording executor (no readiness gate).
- `src/services/kg/intelligence/NLQueryExecutor.ts` -- what a correct plan means: a graph plan with `company_name` traverses `relation_type` (default `works_at`) incoming from the company and ignores `entity_types`. Graph plans without a company seed from FTS over the search terms; `last_interaction_before_days` post-filters.
- `src/services/ai/OllamaProvider.ts` -- `new OllamaProvider(undefined, { resolveModel, isReady })`; it has no `classifySender`, so a three-method adapter makes it a `GenerationPort`.
- `src/services/ai/ollamaConfig.ts` -- the tags, `OLLAMA_BASE_URL`, `OLLAMA_NUM_CTX`, `OLLAMA_THINK`, `OLLAMA_MIN_VERSION` (AC2's only editable file).
- `eval/prompts/scripts/register-electron-stub.mjs` -- reused so the services' logger chain loads in plain Node.
- `tests/unit/architecture/ad29-single-generation-port.test.ts` -- scans `src`, `extensions` only; `eval/` is outside it.

## Tasks & Acceptance

**Execution:**

- [x] `eval/nl-query/cases.json` -- 20 intents × en/fr/de: works at, formerly at, knows, reported to, member of, name lookups with accents, company lookup, city, role and industry, three time windows, company plus time, tag, notes.
- [x] `eval/nl-query/score.mjs` -- `scorePlan`, `aggregate` (pass@1, pass^k), `checkGate`.
- [x] `eval/nl-query/run.ts` -- preflight (version, digests), warm-up, k trials per case per language per model, one model at a time, p50/p95 latency; `--k --models --langs --cases --record --no-gate`.
- [x] `package.json` -- `eval:nl-query`; `.gitignore` -- `eval/nl-query/out/`.
- [x] `eval/nl-query/README.md` -- method, rerun commands, manual-only gate.
- [x] `tests/unit/eval/nlQueryEval.test.ts` -- scorer, aggregation, gate, committed set/gate/results shape; no set question is a lookup or over budget.
- [x] Run both tags (k=20), record `results.json`, set `gate.json`.
- [x] `deferred-work.md` -- DW entries for findings outside scope.

**Acceptance Criteria:**

- Given the set, when it runs on both tags, then pass@1 and pass^k are recorded per model and language, and `gate.json` holds the SM-L4 threshold.
- Given the results, when the tag or the minimum version must change, then only `ollamaConfig.ts` changes.
- Given the repo, when `npm run eval:nl-query` runs on a Mac with Ollama, then it rechecks the gate and exits non-zero below it.

## Implementation Notes

- **Checkpoint 1 self-approved** (delegated end-to-end build, no human in the loop); the reading of "PersonalFLOW tools" as the planner's tool surface is logged as DW-1233.
- **Recorded run** (`eval/nl-query/results.json`): 2026-12-11, Ollama 0.40.21, k = 20, 20 cases × en/fr/de, `num_ctx` 8192, `think: false`, model temperature default. Scored with the post-review scorer via `--rescore` of the k = 20 plans (the run itself started before the review fixes; its plans are unchanged, only the judging is).

  | Model               | en pass@1 | fr pass@1 | de pass@1 | all pass@1 | all pass^20 | p50 / p95 ms |
  | ------------------- | --------- | --------- | --------- | ---------- | ----------- | ------------ |
  | `qwen3.5:4b-q4_K_M` | 0.8225    | 0.775     | 0.7325    | 0.7767     | 0.35        | 850 / 1445   |
  | `qwen3.5:9b-q4_K_M` | 0.86      | 0.825     | 0.89      | 0.8583     | 0.55        | 1692 / 3845  |

- **Host:** Apple M5 Pro, 64 GB (recorded as `host` in `results.json`; future runs fill it from `os`). Latency at the 8 GB floor and 84.3's per-RAM-tier runs were not measured.
- **Without the three `not-spoken-*` intents** (DW-1230: plan right, answer wrong): 4b pass@1 en 0.7971, fr 0.7412, de 0.7088, all 0.749; 9b en 0.8412, fr 0.8029, de 0.8735, all 0.8392. The 4b still clears 0.65 in every language.
- **AC2: no constant changed.** The default tag stays `qwen3.5:4b-q4_K_M`: it clears the gate, and 9b (+8 points) cannot be the default under the 8 GB Apple Silicon floor; it stays the 16 GB alternative. `OLLAMA_MIN_VERSION` stays 0.40.0 (above the 0.17.4 `qwen35` architecture floor reported by a third-party guide; only 0.40.21 measured, DW-1231). `ollamaConfig.ts` changes in comments only (provisional wording replaced).
- `eslint.config.js`: `eval/**/*.ts` joins the block that turns off the fs/object-injection security warnings for dev tooling; lint-staged runs ESLint with `--max-warnings 0`.
- `deferred-work.md`: DW-1230..1235; DW-1252's snapshot path wrapped in backticks so Prettier stops rewriting `__snapshots__` to bold.
- The k = 20 run's committed `failures` show `no_plan` without an error code: the code was added to the reason by the review fix after that run started.

## Design Notes

- **SM-L4 threshold: pass@1 ≥ 0.65 on the default model, overall and in each of en, fr and de** (`gate.json`). It is a regression floor, not a target: the weakest language measured 0.7325 over 400 trials, and the gate is checked at the default k = 10 (200 trials per language, standard error ≈ 0.031), so 0.65 sits about 2.6 standard errors below it, a false failure well under 1% per language on an unchanged setup. pass^k gets no floor: at k = 20 it is 0.35, dominated by four intents the prompt plans wrongly (DW-1232); raising both is prompt work, measured by rerunning this set.
- Scoring follows the executor, not intuition: a graph plan with `company_name` ignores `entity_types` and defaults to `works_at`; a company seed in `search_terms` needs `Company` and an explicit relation.

## Spec Change Log

## Review Triage Log

| #   | Layer                              | Finding                                                                             | Verdict | Route  | Evidence                                                                                                                                                                                                                                                                                         |
| --- | ---------------------------------- | ----------------------------------------------------------------------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | blind, edge-case, verification-gap | A company found only in `search_terms` passed with Contact seeds or a null relation | medium  | patch  | `executeGraph` without `company_name` seeds FTS restricted to `entity_types` and traverses both ways (all relations when null). `scoreCompany` now requires a `Company` seed and an explicit accepted relation on that path; null is accepted only with `company_name` (defaults to `works_at`). |
| 2   | blind, edge-case                   | `knows-person` / `member-of-group` accepted a null relation; Rotary scored by terms | medium  | patch  | Null traverses every relation of the seed. Knows now needs `knows`; member-of is a company case needing `member_of`.                                                                                                                                                                             |
| 3   | blind                              | `tagged-with` checked only the word                                                 | low     | patch  | Now graph + `tagged_with` + a Tag seed, the only path the executor answers tag membership on.                                                                                                                                                                                                    |
| 4   | edge-case                          | `company-and-time` accepted any relation                                            | low     | patch  | Added `relation_types: [works_at, null]`.                                                                                                                                                                                                                                                        |
| 5   | edge-case                          | An unasked day filter still passed                                                  | low     | patch  | The post-filter drops hits; `days:unexpected` added.                                                                                                                                                                                                                                             |
| 6   | edge-case                          | A company split across terms (`['Swiss','Re']`) missed                              | low     | patch  | Terms are joined with a space, as the executor does.                                                                                                                                                                                                                                             |
| 7   | edge-case                          | A per-language `terms_any` without the trial language skipped the check             | low     | patch  | Missing language now fails the check, and the set test pins all three keys.                                                                                                                                                                                                                      |
| 8   | blind                              | The three `not-spoken-*` cases pass plans whose answer is wrong                     | low     | patch  | Model-side the plan is right; the executor gap is DW-1230. Stated in `cases.json` note and README so SM-L4 is read correctly.                                                                                                                                                                    |
| 9   | blind, edge-case                   | `--record` accepted a subset or k < 5                                               | low     | patch  | `recordRefusal` refuses `--cases`, `--langs`, `--models` subsets and k < 5.                                                                                                                                                                                                                      |
| 10  | blind, edge-case                   | A subset run passed the gate                                                        | medium  | patch  | `enforceGate` skips subset runs with a message; `checkGate` fails a missing language.                                                                                                                                                                                                            |
| 11  | verification-gap                   | The gate's exit code was untested                                                   | medium  | patch  | Gate decision moved to exported `enforceGate`; tests cover below/at threshold, alternative-only, `--no-gate`, subset.                                                                                                                                                                            |
| 12  | verification-gap                   | Stale-plan reuse and `lookup_route` were untested                                   | medium  | patch  | `runTrial` / `recordingExecutor` exported; tests drive the real `NLQueryService` with a fake port: valid plan then schema failure gives `no_plan:NL_QUERY_PARSE_ERROR`, a phone question gives `lookup_route`.                                                                                   |
| 13  | blind, edge-case                   | A late error or one timeout discarded the whole run                                 | low     | patch  | NO_PROVIDER is recorded as `provider_unavailable` and the run stops after 3 in a row; finished trials go to `out/partial.json`.                                                                                                                                                                  |
| 14  | blind                              | `no_plan` hid the error code                                                        | low     | patch  | Recorded as `no_plan:<error_code>`.                                                                                                                                                                                                                                                              |
| 15  | blind                              | Unknown `--cases` ids silently dropped                                              | low     | patch  | `selectCases` rejects them.                                                                                                                                                                                                                                                                      |
| 16  | edge-case                          | Trailing flag, empty `--models`, duplicate models                                   | low     | patch  | `parseArgs` requires a value and de-duplicates.                                                                                                                                                                                                                                                  |
| 17  | blind                              | Preflight never compared the version to `OLLAMA_MIN_VERSION`                        | low     | patch  | Warns below the floor.                                                                                                                                                                                                                                                                           |
| 18  | blind                              | README hardcoded the tags                                                           | low     | patch  | Points at the constants; preflight prints the pull command.                                                                                                                                                                                                                                      |
| 19  | blind, edge-case                   | Stale `results.json` not caught; a tag change throws a TypeError                    | low     | patch  | Tests compare cases, k, langs, `num_ctx`, `think`, minimum version and both tags (`toContain` first); trial counts must match k × cases.                                                                                                                                                         |
| 20  | blind                              | The 0.75 threshold had no recorded reason                                           | medium  | patch  | Threshold set from the k=20 run with its rationale in Design Notes.                                                                                                                                                                                                                              |
| 21  | blind                              | DW-1231 cited no source                                                             | low     | patch  | URL added.                                                                                                                                                                                                                                                                                       |
| 22  | blind                              | New DW ids may collide                                                              | false   | reject | DW-1230..1239 were assigned to this build by the orchestrator.                                                                                                                                                                                                                                   |
| 23  | blind                              | `works-at-company-city-name` misnamed                                               | low     | patch  | Renamed `works-at-company-with-article`.                                                                                                                                                                                                                                                         |
| 24  | edge-case                          | Warm-up failure unlabelled                                                          | low     | reject | It fails before any trial of that model; earlier trials now land in `out/partial.json`.                                                                                                                                                                                                          |
| 25  | edge-case                          | Ollama HTTP 500 scored as a schema failure                                          | low     | reject | Both surface as PARSE_ERROR from `NLQueryService`; telling them apart needs message parsing. Rare, and `out/latest.json` keeps the error per trial.                                                                                                                                              |

## Verification

**Commands:**

- `npx vitest run tests/unit/eval/nlQueryEval.test.ts tests/unit/architecture/ad29-single-generation-port.test.ts` -- green
- `npm run typecheck && npm run lint` -- no errors
- `npm run eval:nl-query -- --k 20 --record` (local Ollama) -- gate passes
