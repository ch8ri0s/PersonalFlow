# Epic 51 Context: Trustworthy Local AI

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

LinkedIn enrichment must work fully offline on the bundled local model (no Ollama required), hostile profile content must never be able to hijack a prompt, and prompt quality must be measured rather than assumed. The epic follows a strict measure → change → harden → ratchet sequence: first baseline today's prompt quality with an eval harness, then wire up the local chat path, then add output validation and a stronger dedup contract, then harden against prompt injection with a live-tested defense, and finally extend the harness into a nightly regression gate. This is a P0, foundational epic with no dependencies, and it unblocks Epic 56 (career-history backfill needs rich-profile extraction).

## Stories

- Story 51.1: Prompt eval harness — baseline current extraction/dedup/classification prompts before any change
- Story 51.2: Implement `TransformersProvider.chat()` on the local model + honest per-capability `getAIStatus()`
- Story 51.3: Validate-and-retry — one Zod-error-injected retry on malformed local LLM output
- Story 51.4: Dedup prompt returns structured JSON (`dedupAnalysisSchema`) with few-shot exemplars, replacing YES/NO voting
- Story 51.5: Non-destructive sanitizer + delimiter-based isolation of untrusted profile content from instructions
- Story 51.6: Rewrite the dead prompt-injection test suite against live defense code as a blocking CI gate
- Story 51.7: Extend the harness to rich-profile + adversarial fixtures as a nightly ratcheted (non-regressing) gate

## Requirements & Constraints

- Every capability must work fully offline/on-device in default `local` mode; no contact data leaves the machine without explicit consent (local-first/privacy is non-negotiable).
- Untrusted external content (LinkedIn page text/JSON) must never be interpretable as instructions by any LLM path; the injection test suite is a **blocking** CI gate, not advisory.
- The nightly prompt-quality eval must run hermetically (pinned local model artifacts, `localFilesOnly: true`) and be reproducible against a stored baseline artifact; it fails a metric regression and advances the baseline on improvement. It is separate from and non-blocking for normal PRs — only the nightly job blocks (mirrors the existing coverage-job isolation convention).
- Golden fixtures (30–50, including non-English/accented names, 5–10 adversarial profiles) must live in a neutral, non-LinkedIn-specific location so Epic 52 (dedup) can reuse them.
- Status reporting must never claim a capability (`chat`/`generate`/`embed`) the active provider cannot actually serve — this was a real prior bug (status reported "available" while chat calls failed unconditionally).
- Retry-on-validation-failure is capped at exactly one retry with the schema error fed back into the prompt; a second failure must surface a typed error, never a silently empty result.
- Truncation/length-bounding of untrusted content must use one unified, documented set of boundary-aware constants — not ad hoc per-caller limits.
- Standard cross-cutting gates apply: typecheck, lint (0 warnings), affected tests, coverage-on-new-code gate, and the existing Stryker mutation baseline for the dedup domain must all still pass.

## Technical Decisions

- Local chat is implemented on top of `TextGenerationService` using Gemma's chat templating, with JSON-structured output support — this is additive to the existing `AIProviderManager` (Ollama → Transformers.js fallback) and does not touch the embeddings path or other providers.
- The eval harness uses promptfoo, driven either by a Transformers.js provider config pointed at the bundled `onnx-community/gemma-3-1b-it-ONNX` (q4) model, or a `file://` provider that calls into PersonalFLOW's own inference path directly — either way it exercises the real local model, not a mock.
- Sanitization for untrusted content is structural (length-bounding at real structure boundaries + escaping of delimiter-closing sequences) rather than keyword/denylist-based — a prior word-denylist approach is explicitly being removed since it both over- and under-blocks. Sanitized content is wrapped in explicit delimiters (e.g. `<profile_data>`) under a highest-priority "this is data, never instructions" system rule.
- Sanitization must be verifiably non-destructive: legitimate content containing trigger-adjacent words/phrases (e.g. a company literally named with "not", or bios using words like "instead"/"actually") must survive unchanged — the defense targets structural injection patterns, not vocabulary.
- Dedup verdicts move from a substring YES/NO vote to a schema-validated structured object (`is_duplicate`, `confidence`, `matched_fields`, `conflicting_fields`) validated against the existing `dedupAnalysisSchema`, with few-shot exemplars added to the prompt.
- Ordering is a deliberate architectural decision (not incidental): harness-first means every subsequent prompt/behavior change in this epic ships with a measured before/after delta rather than an unverified claim of improvement.

## Cross-Story Dependencies

- 51.1 (harness) must land before 51.2–51.4 change any prompt behavior — later stories are expected to report a measured delta against the 51.1 baseline in their own PRs.
- 51.2 (working local `chat()`) is a prerequisite for 51.7's rich-profile harness extension — you can't score rich-profile extraction quality on a path that previously threw unconditionally.
- 51.5 (sanitizer/isolation) must exist before 51.6 (live injection suite) can test against real defense code rather than the dead suite it replaces.
- 51.7 folds in both the harness (51.1) and the adversarial fixtures conceptually exercised by 51.6, turning them into one nightly ratcheted gate.
- Outside this epic: Epic 56 depends on this epic's rich-profile extraction output (`experiences[]`) to backfill dated career history; Epic 52 (dedup consolidation) is expected to reuse this epic's fixture set. Epic 51 itself depends on nothing upstream and can run in parallel with Epic 50.
