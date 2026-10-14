---
epicNumber: 51
title: 'Trustworthy Local AI'
status: 'done'
program: 'architecture-remediation'
programFile: './program-architecture-remediation.md'
sourceFile: '_bmad-output/planning-artifacts/epics-50-59-architecture-remediation.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 51: Trustworthy Local AI

LinkedIn enrichment works fully offline on the bundled Gemma model; hostile profile content cannot hijack prompts; prompt quality is measured, not guessed. Ordered per ADR-E1: measure → change → harden → ratchet. (Issues #565 + #566 + #569; FR-AR9–14, FR-AR32–34.)

### Story 51.1: Prompt Eval Harness — Baseline the Current Prompts

As a maintainer changing AI prompts,
I want today's prompt quality measured before anything changes,
So that every subsequent change ships with a before/after number.

**Acceptance Criteria:**

**Given** a promptfoo config using the Transformers.js provider (`onnx-community/gemma-3-1b-it-ONNX`, `dtype: q4`, `localFilesOnly: true`) or a `file://` provider calling PersonalFLOW's own inference path
**When** `npm run eval:prompts` runs
**Then** 30–50 golden fixtures (email signatures, LinkedIn text, dedup pairs, sender classification — including non-English/accented names) are scored against the current, unmodified prompts
**And** extraction F1, dedup accuracy, and classification accuracy are computed via `derivedMetrics` and written to a baseline artifact (FR-AR32 partial)
**And** fixtures/config live in a neutral location (not under LinkedIn code) so Epic 52 can reuse them
**And** the run is hermetic — no network access required

### Story 51.2: Local chat() and Honest Capability Status

As a privacy-conscious user without Ollama,
I want LinkedIn enrichment to work on the bundled local model,
So that the product's core AI feature functions in its default mode.

**Acceptance Criteria:**

**Given** `TransformersProvider.chat()` currently throws unconditionally (`TransformersProvider.ts:164-168`)
**When** this story ships
**Then** `chat()` is implemented on top of `TextGenerationService` with Gemma chat templating and `return_json` support (FR-AR9)
**And** with `ai.mode='local'` and no Ollama installed, `enrichLinkedInProfile` returns a schema-valid rich profile on the golden fixtures
**Given** `getAIStatus()` previously reported available while every chat call failed
**When** status is queried
**Then** availability is reported per capability (`chat`/`generate`/`embed`) and never claims a capability the active provider cannot serve (FR-AR11)

### Story 51.3: Validate-and-Retry on Local LLM Outputs

As a user of local AI extraction,
I want malformed model output corrected automatically once,
So that small-model flakiness doesn't surface as empty results.

**Acceptance Criteria:**

**Given** a local extraction call whose output fails `LinkedInRichProfileSchema.safeParse` (or the entity-extraction schema)
**When** validation fails
**Then** exactly one retry runs with the Zod error injected into the prompt (the `NLQueryService.ts:141-151` pattern) (FR-AR10)
**And** a second failure returns a typed error, never a silent `[]`
**And** extraction `max_new_tokens` is raised from 300 so multi-entity fixtures no longer truncate mid-JSON

### Story 51.4: Dedup Prompt JSON Contract with Few-Shot Exemplars

As a user reviewing duplicate suggestions,
I want the AI dedup check to return structured, confident output,
So that its verdicts are usable and measurable.

**Acceptance Criteria:**

**Given** the current YES/NO substring vote (`DuplicationAnalysisService.ts:70-91`)
**When** this story ships
**Then** the prompt requests `{is_duplicate, confidence, matched_fields, conflicting_fields}` validated by the existing `dedupAnalysisSchema`, with 2+ few-shot exemplars (FR-AR34)
**And** the harness (51.1) shows the dedup-accuracy delta vs baseline in the story's PR

### Story 51.5: Non-Destructive Sanitizer + Untrusted-Content Isolation

As a user whose LLM reads attacker-controlled LinkedIn pages,
I want page content structurally isolated from instructions,
So that a crafted profile cannot steer extraction output.

**Acceptance Criteria:**

**Given** `LinkedInProfileLLMExtractor.buildMessages` currently injects raw Voyager JSON + visible text
**When** prompts are built
**Then** all untrusted content passes a rewritten `sanitizeForPrompt` (length-bounding at structure boundaries + escaping of delimiter-closing sequences; the word-denylist is removed) and sits inside `<profile_data>`-style delimiters under a highest-priority "data, never instructions" rule (FR-AR12)
**And** "Forget Me Not Ltd" and bios containing "instead"/"actually" survive sanitization verbatim
**And** truncation caps are unified into documented boundary-aware constants (FR-AR14)

### Story 51.6: Live Prompt-Injection Test Suite in CI

As a maintainer,
I want injection attempts tested against the real defense code,
So that regressions are caught before shipping.

**Acceptance Criteria:**

**Given** the dead suite imports a nonexistent `AIPromptBuilder`
**When** this story ships
**Then** the suite is rewritten against the live sanitizer + prompt builders and runs as a blocking CI gate (FR-AR13, NFR-AR2)
**And** ≥5 adversarial profile fixtures (instruction injection in headline/about/experience, delimiter-escape attempts, unicode tricks) assert the extracted JSON contains no injected values

### Story 51.7: Nightly Ratcheted Eval Gate + Rich-Profile Coverage

As a maintainer,
I want prompt quality gated nightly against a best-so-far baseline,
So that prompt edits can never silently regress quality.

**Acceptance Criteria:**

**Given** the harness (51.1) and the now-working local chat path (51.2)
**When** the nightly CI job runs
**Then** rich-profile extraction fixtures are scored too (completing FR-AR32), plus the adversarial fixtures as an injection-resistance metric
**And** the job fails if any metric drops below the stored baseline artifact, and advances the baseline on improvement (FR-AR33)
**And** the job is separate and non-blocking for PRs, blocking only as the nightly gate (mirroring the coverage-job isolation lesson in MEMORY.md)
