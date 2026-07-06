# Story 51.1: Prompt Eval Harness — Baseline the Current Prompts

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer changing AI prompts,
I want today's prompt quality measured before anything changes,
so that every subsequent change ships with a before/after number instead of a guess.

**Epic context:** Epic 51 ("Trustworthy Local AI") makes LinkedIn enrichment work fully offline on the bundled Gemma model, stops hostile profile content from hijacking prompts, and measures prompt quality instead of guessing. Ordered per **ADR-E1: measure → change → harden → ratchet**. This story is the **measure** step and comes FIRST — before `chat()` is wired (51.2), before the sanitizer rewrite (51.5), before the ratchet (51.7). Every prompt-touching story after this one MUST cite a delta from the baseline this story produces. (Issues #565 + #566 + #569; FR-AR32 partial.)

**Audience:** Backend / tooling only. No renderer changes, no IPC, no DB. This is a developer-facing evaluation harness that runs outside the app.

**Why "measure first" is non-negotiable:** The architecture review (`docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` §4.3) found the codebase has NO way to measure prompt quality — `comparative-quality.test.ts` mocks the model by design and `prompts.test.ts` only asserts string shape. You cannot improve prompts you cannot measure. This harness is the safety net that makes 51.2–51.7 provably non-regressive.

## Acceptance Criteria

1. **AC1 — promptfoo harness scores the real local model.** A promptfoo config evaluates the actual bundled model — either promptfoo's Transformers.js provider (`onnx-community/gemma-3-1b-it-ONNX`, `dtype: q4`, `localFilesOnly: true`) OR a `file://` custom provider that calls PersonalFLOW's own inference path (`TextGenerationService.generateText`). The `file://` custom-provider route is preferred because it exercises the _real_ prompt-construction code (`EntityExtractionService`, `DuplicationAnalysisService`, `SenderClassificationService`), so the baseline reflects shipped behavior, not a re-implementation. (FR-AR32)

2. **AC2 — 30–50 golden fixtures across the three working local-AI capabilities.** Fixtures cover: (a) **entity extraction** from email-signature / free-text blocks, (b) **dedup pairs** (duplicate + non-duplicate), (c) **sender classification** (the four classes), (d) **LinkedIn visible-text** extraction inputs. Fixtures MUST include **non-English / accented names** (the review notes existing fixtures use `Dubois-Lefèvre`, `École Polytechnique` while the prompts are English-only and untested against them). Rich-profile extraction fixtures are explicitly OUT of scope here — they need `chat()` (51.2) and are added in 51.7.

3. **AC3 — Metrics computed via `derivedMetrics`.** The config computes and reports **extraction F1**, **dedup accuracy**, and **sender-classification accuracy** using promptfoo `derivedMetrics` (or equivalent assertion aggregation). Each fixture carries the ground-truth label needed to score it.

4. **AC4 — Baseline artifact written.** Running the harness writes a machine-readable baseline artifact (`eval/prompts/baselines/baseline.json` or equivalent) containing per-metric scores + the model id + a timestamp + the git SHA. This artifact is the ratchet floor consumed by Story 51.7. Commit the initial baseline.

5. **AC5 — Neutral fixture/config location.** Fixtures and config live in a **neutral top-level location** (`eval/prompts/`), NOT under `src/services/kg/intelligence/linkedin/` or any LinkedIn/Gmail code path, so Epic 52 (dedup rework) can reuse the same dedup fixtures without importing Epic 51's LinkedIn coupling. (FR-AR32)

6. **AC6 — Hermetic run.** `npm run eval:prompts` runs with **no network access** — `localFilesOnly: true`, model artifacts resolved from the on-disk Transformers.js cache, no Hugging Face fetch. If the model is not cached locally, the harness fails with a clear "run the model download first" message, never a silent network pull. (aligns with NFR-AR8)

7. **AC7 — `npm run eval:prompts` script added.** A package.json script `eval:prompts` runs the harness. It is NOT added to the blocking PR test path (`test:ci:full`) — the eval harness is a separate, slower, model-dependent job (wired as a nightly gate only in Story 51.7, mirroring the coverage/Stryker job isolation lesson in MEMORY.md).

8. **AC8 — Determinism controls documented.** The harness pins sampling for reproducibility (low temperature / greedy where the underlying service allows) and documents that a 1B q4 model is not bit-reproducible; the baseline stores a metric value with a documented tolerance band consumed by 51.7's ratchet. No assertion in this story is a hard equality on raw model text.

## Tasks / Subtasks

- [ ] **Task 1 — Add promptfoo as a dev dependency + `eval:prompts` script** (AC: 1, 7)
  - [ ] 1.1 `npm i -D promptfoo` (latest stable — verify version resolves against the repo's Node ≥22.13; pin the exact version in `package.json`). Confirm it does not drag an incompatible peer (the repo has a documented ESLint/lockfile drift history — run `npm run lint` after install).
  - [ ] 1.2 Add `"eval:prompts": "promptfoo eval -c eval/prompts/promptfooconfig.yaml"` to `package.json` scripts. Do NOT add it to `test`, `test:ci:full`, or any blocking path.
  - [ ] 1.3 Add `eval/prompts/baselines/*.json` results and promptfoo's `.promptfoo/` output cache to `.gitignore` EXCEPT the committed baseline artifact (AC4) — the baseline is version-controlled; run outputs are not.

- [ ] **Task 2 — Custom `file://` provider over PersonalFLOW's real inference path** (AC: 1, 6, 8)
  - [ ] 2.1 Create `eval/prompts/providers/localModelProvider.mjs` — a promptfoo custom provider exposing `callApi(prompt, context)`. It constructs the real `TextGenerationService` (via `TransformersPipelineManager`) with `localFilesOnly: true` and returns `{ output }`. Reuse the app's model id `onnx-community/gemma-3-1b-it-ONNX` (q4). See `src/services/kg/transformers/text/TextGenerationService.ts` for the call shape.
  - [ ] 2.2 The provider must run OUTSIDE Electron (plain Node). Confirm `TransformersPipelineManager` can initialize without the Electron main process; if it cannot, fall back to promptfoo's built-in `huggingface:text-generation` / transformers provider pointed at the same cached model (AC1 allows either). Document which route was used and why in a header comment.
  - [ ] 2.3 On missing local model cache, throw a clear actionable error (AC6) — never allow a network fetch.

- [ ] **Task 3 — Golden fixtures** (AC: 2, 3)
  - [ ] 3.1 `eval/prompts/fixtures/extraction/*.json` — email-signature + free-text inputs, each with a ground-truth `entities[]` label. Include ≥3 accented/non-English cases (`Dubois-Lefèvre`, `École Polytechnique`, umlauts, CJK where relevant).
  - [ ] 3.2 `eval/prompts/fixtures/dedup/*.json` — labeled duplicate + non-duplicate entity-text pairs. Keep this set connector-neutral so Epic 52 can reuse it.
  - [ ] 3.3 `eval/prompts/fixtures/classification/*.json` — sender inputs (email/displayName/headers) labeled with one of `personal_contact | business_contact | automated_service | mailing_list` (see `SenderClassificationService.ts` definitions).
  - [ ] 3.4 `eval/prompts/fixtures/linkedin-text/*.json` — visible-text extraction inputs with expected fields. (NOT rich-profile/Voyager — that's 51.7.)
  - [ ] 3.5 Total fixture count: 30–50. Record the count in a README for the eval dir.

- [ ] **Task 4 — promptfoo config + prompt adapters** (AC: 1, 3)
  - [ ] 4.1 `eval/prompts/promptfooconfig.yaml` — wires the provider (Task 2), the fixture test cases (Task 3), and per-capability prompt construction. For each capability, the prompt fed to the provider MUST be the ACTUAL prompt the shipped service builds. Two options: import the service and call it end-to-end (preferred — measures real behavior), OR export the prompt-builder strings from the services and assemble them here. If exporting is needed, add a minimal named export; do NOT fork the prompt text into the eval dir (that would create a second source of truth that silently drifts — the exact anti-pattern the review flags).
  - [ ] 4.2 `derivedMetrics`: `extraction_f1`, `dedup_accuracy`, `classification_accuracy`. Implement scorers as promptfoo JS assertions comparing parsed output to ground truth.

- [ ] **Task 5 — Baseline capture + README** (AC: 4, 8)
  - [ ] 5.1 Run `npm run eval:prompts`, capture the metrics, write `eval/prompts/baselines/baseline.json` (`{ model, git_sha, generated_at, metrics: { extraction_f1, dedup_accuracy, classification_accuracy }, tolerance }`). Commit it.
  - [ ] 5.2 `eval/prompts/README.md` — how to run, where the baseline lives, what "neutral location" means (Epic 52 reuse), the determinism caveat (AC8), and the explicit note that this harness is nightly-only (never on PR path).

## Dev Notes

### Source-of-truth map (read before touching prompts)

Per `_bmad-output/project-context.md` and the architecture review, the **live** local-AI prompts are inline strings in these files — the eval harness must exercise THESE, never a copy:

- `src/services/kg/transformers/extraction/EntityExtractionService.ts` — entity extraction prompt (`<system_instructions>`/`<user_content>` tags, `max_new_tokens: 300`, `return_json: true`).
- `src/services/kg/transformers/extraction/DuplicationAnalysisService.ts` — dedup YES/NO substring vote (`max_new_tokens: 50`). (Story 51.4 replaces this; 51.1 baselines it AS-IS.)
- `src/services/kg/transformers/extraction/SenderClassificationService.ts` — sender classification (four classes, JSON, `max_new_tokens: 120`).
- All three call `TextGenerationService.generateText` (`src/services/kg/transformers/text/TextGenerationService.ts`), which wraps the Gemma instruct pipeline via `TransformersPipelineManager`.
- `src/prompts/*.yaml` + `src/utils/promptLoader.ts` are **DEAD code (zero importers)** — do NOT wire the harness to them.

### What "current, unmodified prompts" means

51.1 must measure the prompts EXACTLY as they ship today, warts included:

- The dedup path is a YES/NO substring vote bucketed into confidence — score its accuracy as-is. The number will look mediocre; that is the point (51.4 improves it, and its PR must show the delta).
- The English-only prompts against accented fixtures will likely underperform — capture that gap now so §4.2's "add few-shot for accented names" changes are measurable.

### Provider strategy — the key architectural decision

The epic gives two provider options (AC1). Recommendation: **`file://` custom provider calling the real `TextGenerationService`**, because:

1. It measures the shipped prompt-construction code, so 51.2–51.5 changes are captured automatically.
2. It avoids a second copy of the prompts (the review's UU-9 "dead prompt library" is exactly this drift hazard).

Risk: `TransformersPipelineManager` may assume an Electron/main-process context. Verify early (Task 2.2). If it can't run headless in plain Node, fall back to promptfoo's Transformers.js provider with the prompt strings exported from the services (still one source of truth — export, don't fork). Flag the chosen route in the PR.

### Testing standards

- This story adds NO vitest unit tests to the blocking suite — the harness IS the test artifact. Do add a tiny smoke check that the config parses and the scorers run on a 1-fixture stub if it can be made fast and network-free; otherwise skip (do not add a flaky model-dependent test to the PR path).
- Hermetic is mandatory (AC6). CI never downloads the model on the PR path. The nightly job (51.7) is where the cached model lives.

### Naming conventions

- Fixture JSON fields are snake_case where they mirror DB/extraction shapes (`first_name`, `is_current`), matching `LINKEDIN_RICH_PROFILE_KEYS` and the extraction output contract.
- JS/TS in the eval dir uses camelCase.

### Project Structure Notes

Files to CREATE (all under the neutral `eval/prompts/` root — NOT under `src/`):

- `eval/prompts/promptfooconfig.yaml`
- `eval/prompts/providers/localModelProvider.mjs`
- `eval/prompts/fixtures/extraction/*.json`, `.../dedup/*.json`, `.../classification/*.json`, `.../linkedin-text/*.json`
- `eval/prompts/baselines/baseline.json` (committed)
- `eval/prompts/README.md`

Files to UPDATE:

- `package.json` — add `promptfoo` devDep + `eval:prompts` script (NOT in blocking paths).
- `.gitignore` — ignore run outputs, keep the committed baseline.
- Possibly ONE of the three extraction services — add a named export of its prompt-builder IF the `file://` end-to-end route can't be used (Task 4.1). Prefer end-to-end; avoid forking prompt text.

NO change to `src/` runtime behavior in this story. No `src/electron/`, no IPC, no migrations.

### References

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 51.1" (L393-406) and FR-AR32 (L93), NFR-AR8 (L130).
- Authoritative remediation source: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` §4.3 "The missing safety net: a prompt eval harness" (L189-193), §4.1 (L110-115).
- Live prompt locations: `src/services/kg/transformers/extraction/{EntityExtractionService,DuplicationAnalysisService,SenderClassificationService}.ts`; `src/services/kg/transformers/text/TextGenerationService.ts`.
- Nightly-job pattern to mirror in 51.7: `.github/workflows/nightly-tests.yml` (schedule cron, `workflow_dispatch`, artifact upload).
- MEMORY.md → "Never run --coverage on the blocking renderer suite" / coverage-job isolation — the same isolation rationale applies to the eval job.
- Config truths: `_bmad-output/project-context.md` (model ids, `@huggingface/transformers ^4.1.0`, NOT legacy `@xenova/transformers`).

## Open Questions for Architect (resolve before merging the story PR)

1. **Provider route.** Can `TransformersPipelineManager` initialize headless in plain Node (for the `file://` provider), or must the harness use promptfoo's built-in Transformers.js provider with exported prompt strings? Verify in Task 2.2; both satisfy AC1 but the end-to-end route is strictly better for downstream deltas.
2. **Fixture ground truth for extraction F1.** F1 needs a defined entity-match granularity (exact string vs. normalized vs. field-level). Pick a scoring definition and document it in the README so 51.7's ratchet compares like-for-like.
3. **Eval dir vs. root-debris policy.** The review (§4.4) warns against root debris. `eval/` is a deliberate, documented top-level dir (not debris) — confirm placement vs. a `tests/eval/` alternative. Neutral-location (AC5) is the hard constraint; exact parent is a judgment call.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
