# Plain-language evaluation set (Story 91.6, SM-L4)

Release gate for NFR-CF4: the pass rate of plain-language questions on the
default model (`OLLAMA_DEFAULT_MODEL` in `src/services/ai/ollamaConfig.ts`),
measured on a fixed set in English, French and German with `think: false`.

## What it measures

`run.ts` sends each question in `cases.json` through the **shipped** path: the
real `NLQueryService` over the real `OllamaProvider` (the AD-29 port). The
system prompt, the `<user_question>` wrapper, the plan schema sent as Ollama
`format`, the single validation retry, `num_ctx` and `OLLAMA_THINK.query` all
come from `src/`; nothing is copied here. Only the executor is a stub that
records the plan. `score.mjs` passes a plan when `NLQueryExecutor` would answer
the question with it: allowed `query_type`, required entity types, the relation
filter, the day window (and no unasked one), an expected word in the search
terms, and the company read the two ways `executeGraph` reads it (a
`company_name` filter, whose null relation means `works_at`; or a `Company`
seed in the search terms with an explicit relation). No plan after the retry is
a fail, recorded as `no_plan:<error code>`.

The three `not-spoken-*` cases score the plan only. The schema demands a search
word, so a correct plan still seeds on filler, and the executor cannot list
every contact by last interaction yet (DW-1230).

Phone and email questions are not in the set: Story 91.5 answers them without
the model.

Method (Story 84.3): every case runs `k` times per model, at the model's default
temperature as in production, and two rates are reported per model and
language:

- `pass_at_1`: passed trials / trials. **The SM-L4 metric.**
- `pass_hat_k`: cases whose k trials all passed / cases (reliability).

## Rerun as a release gate

Needs Ollama running locally with both pinned tags pulled
(`OLLAMA_DEFAULT_MODEL` and `OLLAMA_ALTERNATIVE_MODEL`; the preflight prints
the `ollama pull` command for a missing one and warns when Ollama is older than
`OLLAMA_MIN_VERSION`).

```bash
npm run eval:nl-query                       # both models, k=10, gate on the default model
npm run eval:nl-query -- --models default   # default model only (gate still checked)
npm run eval:nl-query -- --k 20 --record    # 84.3's ~20 trials; rewrite results.json
npm run eval:nl-query -- --cases works-at-company --langs fr --k 1   # quick look, no gate
npm run eval:nl-query -- --rescore out/latest.json --record          # rescore saved plans
```

The run writes `out/latest.json` (every trial and its plan; git-ignored), or
`out/partial.json` if it stops early. It exits non-zero when the default
model's `pass_at_1`, overall or in any language, is below `gate.json`'s
threshold. A `--cases` or `--langs` subset is never a gate run. `--record`
rewrites the committed `results.json` (rates, latency, failures, Ollama
version, model digests) and refuses a subset or k below 5. `--rescore`
re-applies `score.mjs` to saved plans without calling the model, after a
scorer or case fix.

Rerun it before a release, and whenever the default tag, `OLLAMA_MIN_VERSION`,
`OLLAMA_NUM_CTX`, `OLLAMA_THINK` or `nl-query-prompts.ts` changes; the PR test
fails when `results.json` no longer matches the set or the pinned constants. A
k=10 run of both models takes about 30-40 minutes on an M-series Mac.

**Manual only.** CI runners have no Ollama, so no workflow runs this and it is
not part of any PR gate. The PR path runs only the model-free
`tests/unit/eval/nlQueryEval.test.ts` (scorer, aggregation, gate, and the shape
of the committed files).

## Last recorded run (2026-12-11, Ollama 0.40.21, k = 20)

Apple M5 Pro, 64 GB. Latency on an 8 GB machine at the memory floor is not
measured.

| Model               | en     | fr    | de     | all pass@1 | all pass^20 |
| ------------------- | ------ | ----- | ------ | ---------- | ----------- |
| `qwen3.5:4b-q4_K_M` | 0.8225 | 0.775 | 0.7325 | 0.7767     | 0.35        |
| `qwen3.5:9b-q4_K_M` | 0.86   | 0.825 | 0.89   | 0.8583     | 0.55        |

SM-L4 threshold: pass@1 ≥ 0.65 on the default model, overall and per language
(a regression floor about 2.6 standard errors under the weakest language at
k = 10; rationale in `spec-91-6-evaluate-the-default-model.md`).

## Files

- `cases.json`: the fixed set (one intent per case, the same question in en/fr/de).
- `score.mjs`: pure scoring, aggregation and gate.
- `run.ts`: the runner (tsx, with the eval electron stub from `eval/prompts/scripts`).
- `args.ts`: its types, flags and selection rules (pure).
- `gate.json`: the SM-L4 threshold (metric, value, per-language).
- `results.json`: the last recorded run.
