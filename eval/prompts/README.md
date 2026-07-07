# Prompt Eval Harness (Epic 51, Story 51.1)

Measures the quality of PersonalFLOW's **shipped** local-AI prompts against the
real bundled model (`onnx-community/gemma-3-1b-it-ONNX`, dtype q4). Every
prompt-touching change in Epic 51 (and beyond) must cite a before/after delta
from the baseline this harness produces.

## How to run

```bash
npm run download-gemma        # one-time: cache the model into ./models (~840 MB)
npm run eval:prompts          # run the harness → eval/prompts/out/latest-metrics.json
npm run eval:prompts:baseline # run AND rewrite the committed ratchet floor
```

**Nightly-only.** This harness is model-dependent and slow (~3 min). It is
deliberately NOT part of `test`, `test:ci:full`, or any blocking PR path —
Story 51.7 wires it as a nightly ratchet job (same isolation rationale as the
coverage/Stryker jobs). The only thing on the PR path is the fast, model-free
smoke test at `tests/unit/eval/promptEvalHarness.smoke.test.ts`.

## What it measures (42 fixtures)

| Capability            | Fixtures                    | Metric                                         | Shipped prompt source                                                    |
| --------------------- | --------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------ |
| Entity extraction     | 12 (5 accented/non-English) | `extraction_f1`                                | `src/services/kg/transformers/extraction/EntityExtractionService.ts`     |
| Dedup pairs           | 12 (6 dup / 6 non-dup)      | `dedup_accuracy`                               | `src/services/kg/transformers/extraction/DuplicationAnalysisService.ts`  |
| Sender classification | 12 (3 per class)            | `classification_accuracy`                      | `src/services/kg/transformers/extraction/SenderClassificationService.ts` |
| LinkedIn visible-text | 6                           | `linkedin_text_field_accuracy` (supplementary) | `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts`   |

Rich-profile / Voyager fixtures are explicitly OUT of scope here — they need
`chat()` (Story 51.2) and are added by Story 51.7.

## Architecture: the provider measures shipped code

`providers/localModelProvider.ts` is a promptfoo `file://` custom provider
that imports and calls the **real** services end-to-end — prompt construction
happens inside the shipped code, never in this directory. There is no second
copy of any prompt to drift (the review's UU-9 hazard). Two headless shims,
both eval-local:

- **`electron` stub** (`scripts/electron-stub.mjs` + `register-electron-stub.mjs`):
  the services' logger chain imports `electron`; in plain Node that import is a
  hard ESM error. The runner injects a module hook resolving `electron` to a
  stub whose `app` is `undefined` — the exact headless state
  `electronLogger.ts` already guards for. No `src/` change.
- **chat port shim**: the local path has no `chat()` until Story 51.2, so the
  LinkedIn extractor's messages are flattened into the single-user envelope
  `TextGenerationService` applies to every prompt. Prompt content still comes
  verbatim from the extractor's own `buildMessages()`.

## Scoring definitions (compare like-for-like, Story 51.7)

- **`extraction_f1`** — macro-average of per-fixture F1. An extracted entity
  matches ground truth when `type` AND normalized `name` are equal.
  Normalization is per-type: Email → lowercase; Phone → digits only; others →
  NFC + lowercase + collapsed whitespace, **diacritics preserved** (accented
  fidelity is part of what's being measured).
- **`dedup_accuracy`** — mean binary agreement of the shipped YES/NO substring
  verdict with the fixture label. Story 51.4 replaces this mechanism; 51.1
  baselines it as-is.
- **`classification_accuracy`** — mean binary match on the four-class label.
  The shipped `business_contact`-on-parse-failure fallback is scored as-is.
- **`linkedin_text_field_accuracy`** — mean per-fixture fraction of expected
  scalar fields (first/last name, current company/title) extracted correctly.

## Baseline & determinism

`baselines/baseline.json` (committed) is the ratchet floor consumed by Story
51.7: per-metric scores, model id, git SHA, timestamp, and a `tolerance` of
±0.05. Each capability runs with the generation options the shipped service
hardcodes (temperature 0.1, `do_sample: true`, top_p 0.95) — pinned, but a 1B
q4 model is **not bit-reproducible**, so scores within the tolerance band are
NOT regressions and no assertion is a hard equality on raw model text. Run
outputs (`out/`) are git-ignored; only the baseline is version-controlled.

Observed cross-run variance: the three 12-fixture metrics reproduced exactly
across back-to-back runs, but the 6-fixture `linkedin_text_field_accuracy`
moved ±0.08 (two field flips at 1/24 granularity). Story 51.7 should size the
ratchet tolerance per metric — small-N metrics need a wider band than ±0.05.

## Hermeticity

`npm run eval:prompts` never touches the network: the provider forces
`env.allowRemoteModels = false` before any pipeline exists, pre-checks the
model cache with an actionable error (`npm run download-gemma`), and the
runner disables promptfoo telemetry/update checks.

## Neutral location (Epic 52 reuse)

`eval/prompts/` is a deliberate, documented top-level directory — not under
any LinkedIn/Gmail code path. The dedup fixtures (`fixtures/dedup/`) are
connector-neutral by design so Epic 52's dedup rework can reuse them without
importing Epic 51 coupling.
