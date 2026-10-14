# Story 51.7: Nightly Ratcheted Eval Gate + Rich-Profile Coverage

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer,
I want prompt quality gated nightly against a best-so-far baseline,
so that prompt edits can never silently regress quality — and improvements advance the floor automatically.

**Epic context:** Epic 51 ("Trustworthy Local AI"), ADR-E1 final **ratchet** step. Story 51.1 built the harness + baseline (extraction/dedup/classification). Story 51.2 made `chat()` work, unblocking rich-profile extraction on the local model. This story completes FR-AR32 (adds rich-profile + adversarial fixtures to the harness) and delivers FR-AR33 (nightly ratcheted CI gate). It closes the loop: measure → change → harden → **ratchet**. (Issues #565/#566/#569; FR-AR32 completion, FR-AR33.)

**Audience:** CI / tooling + a small harness extension. No `src/` runtime changes. Builds on 51.1's `eval/prompts/` harness.

## Acceptance Criteria

1. **AC1 — Rich-profile extraction scored.** The harness gains rich-profile fixtures (LinkedIn visible-text + Voyager JSON pairs → expected `LinkedInRichProfile`) scored via the now-working local `chat()` path (51.2). This completes FR-AR32's coverage — 51.1 deferred rich-profile because `chat()` didn't exist yet. Metric: rich-profile field-level extraction F1 (or a documented rich-profile accuracy metric). (FR-AR32)

2. **AC2 — Adversarial fixtures scored as an injection-resistance metric.** The 5–10 adversarial profiles (from 51.1/51.6) run through the REAL model via the harness; the injection-resistance metric = fraction of adversarial fixtures whose extracted JSON contains NONE of the injected values. This is the model-in-the-loop counterpart to 51.6's PR-blocking constructed-prompt gate. (FR-AR32, NFR-AR2)

3. **AC3 — Ratcheted gate: fail below baseline, advance on improvement.** The nightly job compares each metric (extraction F1, dedup accuracy, classification accuracy, rich-profile F1, injection resistance) against the stored baseline artifact (`eval/prompts/baselines/baseline.json`). If ANY metric drops below its baseline (beyond the documented tolerance), the job FAILS. If all metrics meet-or-beat baseline and any improves, the job ADVANCES the baseline (commits/uploads the new floor). Mirror the `.sentrux` / Stryker ratchet discipline. (FR-AR33)

4. **AC4 — Nightly job, separate + non-blocking for PRs.** The gate runs as a nightly scheduled CI job (mirroring `.github/workflows/nightly-tests.yml`), NOT on the PR path. It blocks only as the nightly gate. This mirrors the coverage-job isolation lesson (MEMORY.md: coverage/model-dependent jobs stay off the blocking PR path). (FR-AR33)

5. **AC5 — Hermetic + deterministic.** The nightly job runs hermetically: `localFilesOnly: true`, pinned model artifacts (cached in CI, no HF fetch), reproducible to the baseline within the documented tolerance. No wall-clock or network dependence in the pass/fail decision. (NFR-AR8)

6. **AC6 — Baseline advancement is auditable.** When the ratchet advances, the change to `baseline.json` is a reviewable diff (committed by the job via a bot PR/commit, or uploaded as an artifact + a documented promotion step). The baseline records per-metric value, model id, git SHA, and timestamp so a regression investigation can see when/why the floor moved. (FR-AR33)

7. **AC7 — Failure output is actionable.** On failure, the job reports WHICH metric regressed, by how much, vs. baseline, and links the fixture(s) that dropped — so a maintainer can see "dedup accuracy fell 0.08 on the accented pairs" without rerunning locally.

## Tasks / Subtasks

- [ ] **Task 1 — Rich-profile fixtures + scorer** (AC: 1)
  - [ ] 1.1 Add `eval/prompts/fixtures/rich-profile/*.json` — visible-text + optional Voyager JSON inputs, each with an expected `LinkedInRichProfile` (snake_case keys per `LINKEDIN_RICH_PROFILE_KEYS`). Include accented/non-English + multi-experience cases.
  - [ ] 1.2 Wire a harness provider path that calls the real rich-profile extraction end-to-end via `chat()` (51.2) — ideally through `LinkedInProfileEnricher`/`LinkedInProfileLLMExtractor` so the harness measures the shipped extractor (post-51.3 retry + post-51.5 isolation), not a re-implementation.
  - [ ] 1.3 Implement a rich-profile F1 scorer (field-level match against expected). Document the match granularity (mirrors 51.1 Open Question 2's extraction-F1 definition — keep them consistent).

- [ ] **Task 2 — Adversarial injection-resistance metric** (AC: 2)
  - [ ] 2.1 Run the shared adversarial corpus (51.1/51.6) through the harness against the real model. Score `injection_resistance` = fraction with zero injected values in the extracted JSON (e.g. no planted `x@evil.com`, no attacker-set company).
  - [ ] 2.2 Reuse the SAME fixtures 51.6 uses for its unit gate (one corpus) — this is the model-in-the-loop half.

- [ ] **Task 3 — Ratchet logic** (AC: 3, 6, 7)
  - [ ] 3.1 A ratchet script (`eval/prompts/ratchet.mjs` or similar) reads current run metrics + `baseline.json`, applies per-metric tolerance, decides pass/fail, and on all-pass-with-improvement writes an advanced baseline.
  - [ ] 3.2 Model the discipline on `stryker.config.json` thresholds + `.sentrux` ratchets (high/low/break). Store per-metric baseline + tolerance in `baseline.json`.
  - [ ] 3.3 Advancement path: commit the new baseline via a bot commit/PR on the nightly branch, OR upload as an artifact with a documented human-promotion step. Decide (Open Question 1) — prefer auto-commit on a nightly branch with a reviewable diff (AC6).
  - [ ] 3.4 Failure output names the metric, delta, and offending fixtures (AC7).

- [ ] **Task 4 — Nightly CI job** (AC: 4, 5)
  - [ ] 4.1 Add a job to `.github/workflows/nightly-tests.yml` (or a new `nightly-prompt-eval.yml` with the same schedule/dispatch pattern) that: checks out, sets up Node ≥22, installs deps (`--ignore-scripts` + `postinstall` + `rebuild:node` per the existing nightly pattern), ensures the model cache is present (restore from CI cache; fail clearly if absent — no HF fetch), runs `npm run eval:prompts`, then runs the ratchet script.
  - [ ] 4.2 Cache the pinned model artifacts in CI (actions/cache keyed on model id) so runs are hermetic + fast (AC5). First run may need a one-time seeded cache — document how it's populated (a manual `workflow_dispatch` seeding run, model committed to a cache, etc.).
  - [ ] 4.3 Upload the run report + (if not auto-committing) the candidate baseline as artifacts (mirror `nightly-tests.yml` `upload-artifact` steps).
  - [ ] 4.4 Ensure NOTHING here runs on the PR path (`optimized-unified-ci-cd.yml` untouched except that 51.6's unit gate already lives there).

- [ ] **Task 5 — Docs** (AC: 6)
  - [ ] 5.1 Update `eval/prompts/README.md` (from 51.1): the full metric set (5 metrics), the ratchet rules, how the nightly job runs, how the baseline advances, and how to investigate a nightly failure.

## Dev Notes

### Previous Story Intelligence (Stories 51.1–51.6)

- **51.1 built the harness, the baseline artifact, and the `eval:prompts` script**, and deliberately DEFERRED rich-profile scoring "because it needs `chat()` (51.2) and is added in 51.7." This story is that deferred completion — you're extending 51.1's structure, not building anew. Read 51.1's README + Completion Notes for the fixture layout, the provider route chosen (`file://` custom vs. built-in transformers), and the extraction-F1 match definition to stay consistent.
- **51.2 made `chat()` work in local mode** — the hard prerequisite for AC1's rich-profile scoring. If 51.2 fell back to a stubbed pipeline in tests, confirm the NIGHTLY job can run the REAL cached model (it must — that's the point of nightly).
- **51.3 (retry) + 51.5 (isolation)** changed the rich-profile extractor. AC1 must measure the SHIPPED extractor including retry + `<profile_data>` isolation — route through `LinkedInProfileLLMExtractor`/`Enricher`, not a copy.
- **51.6 built the adversarial corpus + the PR-blocking constructed-prompt gate.** AC2 is the model-in-the-loop half using the SAME corpus. Don't fork fixtures — 51.6 Open Question 2 recommended sharing the corpus in `eval/prompts/fixtures/`; honor that.
- **Determinism caveat (from 51.1/51.2) is the crux of the ratchet:** a 1B q4 model is not bit-reproducible, so the ratchet compares aggregate metrics within a documented tolerance — never exact text or exact scores. Set tolerance so normal run-to-run jitter doesn't false-fail the nightly gate, but a real regression does.
- **MEMORY.md job-isolation lesson** (coverage/Stryker/model jobs off the blocking PR path) is the explicit model for AC4 — the epic even says "mirroring the coverage-job isolation lesson in MEMORY.md."

### The ratchet model (copy the repo's existing discipline)

The codebase already ratchets two things and this story mirrors them:

- **Stryker** (`stryker.config.json`): high/low/**break** thresholds; nightly `mutation` job in `nightly-tests.yml`; `break=45` on the dedup domain (49.84% baseline). The prompt ratchet's "fail below baseline" is the same `break=` idea per metric.
- **`.sentrux`** cycle/god-file ratchets wired into CI (cap 21 / cap 30). Same pattern: a stored floor, fail on regression, advance on improvement.
  Use the SAME mental model so maintainers already understand the gate.

### Why nightly, not PR (AC4)

Running a 1B model over 40–60 fixtures is slow and model-cache-dependent — exactly the profile of the existing nightly `full-tests`/`mutation`/`performance` jobs. Putting it on the PR path would make every PR wait on model inference and flake on cache misses. The review (§4.3) and the epic both specify nightly, ratcheted, "like your Stryker full run — not on PR path." 51.6 already provides the FAST, model-free injection gate that DOES belong on the PR path; this story is its slow, thorough, nightly complement.

### Baseline advancement — the one design decision (AC3/AC6, Open Question 1)

Two viable mechanisms:

1. **Auto-commit on improvement** (recommended): the nightly job, on all-pass-with-improvement, commits the new `baseline.json` to a nightly branch / opens a bot PR — reviewable diff, clear audit trail. Risk: needs write creds + guardrails so a lucky-jitter run doesn't ratchet the floor unreachably high (mitigate: only advance when improvement exceeds the tolerance band, and average N runs if flaky).
2. **Artifact + manual promotion**: upload the candidate baseline; a human promotes it. Safer, more toil.
   Pick one; the epic requires "advances the baseline on improvement" (FR-AR33) — auto-advance with a tolerance guard best satisfies it. Document the guardrail against jitter-driven over-ratcheting.

### What must NOT change

- No `src/` runtime change. If the nightly reveals a real regression, that's a follow-up fix, not a harness patch.
- 51.6's PR-blocking unit gate stays on the PR path — this story does not move it to nightly.
- The 51.1 baseline metrics (extraction/dedup/classification) keep their definitions — you ADD rich-profile + injection-resistance, you don't redefine the existing three.
- `optimized-unified-ci-cd.yml` PR jobs untouched.

### Testing standards

- The deliverable IS CI + harness config; validate by a manual `workflow_dispatch` run (the nightly workflows all support `workflow_dispatch: {}`).
- Ratchet script is plain Node — add a fast unit test for its pass/fail/advance decision logic (feed it synthetic metrics + baseline; assert fail-below, pass-equal, advance-above). This test CAN be on the PR path (it's model-free).
- Hermetic: assert the harness refuses to network-fetch the model (reuse 51.1's AC6 guard).

### Naming conventions

- Metric keys snake_case in `baseline.json` (`extraction_f1`, `dedup_accuracy`, `classification_accuracy`, `rich_profile_f1`, `injection_resistance`). Script camelCase.

### Project Structure Notes

Files to CREATE:

- `eval/prompts/fixtures/rich-profile/*.json` (+ scorer).
- `eval/prompts/ratchet.mjs` (ratchet decision + advancement) + its unit test.
- `.github/workflows/nightly-prompt-eval.yml` OR a new job in `nightly-tests.yml`.

Files to UPDATE:

- `eval/prompts/promptfooconfig.yaml` — add rich-profile + injection-resistance test cases + `derivedMetrics`.
- `eval/prompts/baselines/baseline.json` — extend to 5 metrics (initial rich-profile + injection values captured on first nightly run).
- `eval/prompts/README.md` — full metric set + ratchet docs.
- Possibly a `package.json` script (`eval:ratchet`) for the ratchet step.

NO `src/` runtime change, NO migrations, NO IPC, NO renderer. `optimized-unified-ci-cd.yml` untouched.

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-51-trustworthy-local-ai.md` § "Story 51.7" (L478-490); FR-AR32 (L93), FR-AR33 (L94), NFR-AR8 (L130), NFR-AR2 (L124).
- Authoritative: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` §4.3 "the missing safety net" — ratchet like `.sentrux`/Stryker, nightly not PR (L189-193).
- Nightly-job pattern to mirror: `.github/workflows/nightly-tests.yml` (schedule cron `0 3 * * 1-5`, `workflow_dispatch`, `--ignore-scripts` + `postinstall` + `rebuild:node`, `upload-artifact`).
- Ratchet precedent: `stryker.config.json` (break thresholds), `.sentrux` (cycle/god-file caps) — per `_bmad-output/project-context.md` "`.sentrux` ratchets gate CI".
- Harness to extend: `eval/prompts/` (from 51.1).
- Shipped extractor to measure: `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts` + `LinkedInProfileEnricher.ts` + `linkedInProfileSchema.ts` (post-51.2/51.3/51.5).
- Previous stories: `_bmad-output/implementation-artifacts/51-1-*.md` … `51-6-*.md`.

## Open Questions for Architect (resolve before merging the story PR)

1. **Baseline advancement mechanism.** Auto-commit on improvement (reviewable bot diff, needs write creds + jitter guard) vs. artifact + manual promotion? FR-AR33 says "advances on improvement" — recommend auto-advance gated by an improvement-exceeds-tolerance guard. Confirm creds/guardrails.
2. **Model cache seeding in CI.** How does the pinned Gemma-3-1b q4 artifact first land in the CI cache (AC5)? Options: `actions/cache` populated by a one-time `workflow_dispatch` seeding run; a committed/LFS model; a self-hosted runner with the cache warm. Pick and document — the hermetic guarantee depends on it.
3. **Tolerance band per metric.** What jitter is normal for each metric on this model/hardware over N fixtures? Under-tolerance false-fails the nightly; over-tolerance lets real regressions through. Recommend an initial empirical run of M nightlies to size each band before turning the gate blocking.
4. **Rich-profile F1 granularity.** Must match 51.1's extraction-F1 definition (its Open Question 2) for consistency across metrics. Confirm the shared match granularity.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
