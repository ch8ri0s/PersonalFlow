---
epicNumber: 23
title: 'Upgrade Local LLM — Gemma 3 1B IT'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 23: Upgrade Local LLM — Gemma 3 1B IT

Replace the underperforming Xenova/flan-t5-base text generation model with onnx-community/gemma-3-1b-it-ONNX to meet PRD accuracy targets for entity extraction and duplicate detection while maintaining full local-first privacy.

**FRs covered:** FR29, FR30, FR32, FR33 (improves Epic 2 capabilities)

### Story 23.1: Swap Model References and Pipeline Type

As a developer,
I want to replace all flan-t5-base references with Gemma 3 1B IT and update the pipeline type,
So that the application uses the higher-quality model for all text generation tasks.

**Acceptance Criteria:**

**Given** the AI configuration files reference flan-t5-base
**When** the model swap is applied
**Then** all references point to `onnx-community/gemma-3-1b-it-ONNX`
**And** the pipeline type is `text-generation` (not `text2text-generation`)
**And** the dtype is `q4` (not `q8`)
**And** `npm run typecheck` passes with zero errors

**Given** the TransformersService generates text
**When** `generateText()` is called
**Then** the input is wrapped in chat message format `[{role: "user", content: prompt}]`
**And** the output is correctly extracted from the chat completion response
**And** the response content is returned as a string

**Given** the AI worker handles extraction and inference requests
**When** `handleExtraction()` or `handleInference()` is called
**Then** prompts are wrapped in chat message format before pipeline invocation
**And** output parsing extracts text from the chat-style response

**Tasks:**

- [ ] 1.1: Update `src/config/ai.config.ts` — change model name (3 occurrences), parameters, dtype
- [ ] 1.2: Update `src/services/kg/TransformersService.ts` — change pipeline type in `generateText()`, wrap input in chat format, update output parsing, update default config
- [ ] 1.3: Update `src/electron/ai-worker/index.ts` — change `getTextPipeline()` type and model, update `handleExtraction()` and `handleInference()` to use chat format
- [ ] 1.4: Update `src/services/ai/TransformersProvider.ts` — update model references and comments
- [ ] 1.5: Update `src/electron/initialization/intelligence-services.ts` — change textModel config
- [ ] 1.6: Update `src/electron/handlers/migrated/aiHandlers.ts` — update hardcoded model info

---

### Story 23.2: Optimize Prompts for Gemma Chat Format

As a developer,
I want to optimize the extraction and dedup prompt templates for Gemma's instruction-following capabilities,
So that the model produces consistently correct JSON output and accurate reasoning.

**Acceptance Criteria:**

**Given** the prompt templates reference Flan-T5 capabilities
**When** the prompts are updated for Gemma
**Then** the header comments reference Gemma 3 1B IT
**And** the `truncateText()` max length is increased from 1500 to 8000 characters (leveraging Gemma's 32K context window)
**And** the prompts produce valid JSON entity extraction output when tested

**Given** the entity extraction prompt is used with Gemma
**When** processing email signature text like "Sarah Chen, VP Engineering at TechCorp, sarah@techcorp.com"
**Then** the model returns a valid JSON array with at least one Contact entity including name, title, company, and email
**And** the model also identifies the Company entity (TechCorp)

**Given** the dedup analysis prompt is used with Gemma
**When** comparing "John Smith, CEO at Acme Corp" vs "J. Smith, Chief Executive at Acme Corporation"
**Then** the model correctly identifies them as likely duplicates
**And** provides reasoning for the match

**Tasks:**

- [ ] 2.1: Update `src/services/kg/intelligence/extraction/prompts.ts` — update comments, increase truncation limit
- [ ] 2.2: Test entity extraction prompt with Gemma against benchmark cases (email signatures, LinkedIn bios, general text)
- [ ] 2.3: Test dedup prompt with Gemma against known duplicate/non-duplicate pairs
- [ ] 2.4: Adjust prompt wording if needed based on test results

---

### Story 23.3: Update Model Cache for Development and Production

As a developer,
I want the Gemma 3 1B IT model cached locally for development and the production download path updated,
So that development works offline and production users get the new model on first AI use.

**Acceptance Criteria:**

**Given** a developer clones the repository
**When** they run the application in development mode
**Then** the Gemma 3 1B IT model loads from the local `models/` cache
**And** no network download is required for text generation

**Given** a production user launches PersonalFLOW for the first time
**When** they trigger an AI feature (entity extraction, dedup)
**Then** the model is downloaded to `userData/models` on first use
**And** subsequent uses load from cache without download
**And** the old flan-t5-base model files are not downloaded

**Given** the development model cache is updated
**When** checking the `models/` directory
**Then** flan-t5-base files are removed
**And** Gemma 3 1B IT (q4) files are present
**And** all-MiniLM-L6-v2 files are unchanged

**Tasks:**

- [ ] 3.1: Download `onnx-community/gemma-3-1b-it-ONNX` with q4 dtype into `models/` directory
- [ ] 3.2: Remove old flan-t5-base files from `models/` cache
- [ ] 3.3: Verify `all-MiniLM-L6-v2` embedding model files are untouched
- [ ] 3.4: Test development mode loads model from local cache without network
- [ ] 3.5: Verify production path (`userData/models`) works with lazy download

---

### Story 23.4: Update Tests and Verify End-to-End

As a developer,
I want all unit tests updated for the new model and pipeline type, and end-to-end AI quality verified,
So that the test suite passes and the AI accuracy targets from the PRD are met.

**Acceptance Criteria:**

**Given** the TransformersService tests mock the pipeline
**When** tests run
**Then** mocks use `text-generation` pipeline type (not `text2text-generation`)
**And** mock output format matches chat completion response structure
**And** all TransformersService tests pass

**Given** the AI worker tests mock the pipeline
**When** tests run
**Then** mocks use `text-generation` pipeline type
**And** all AI worker tests pass

**Given** the full test suite runs
**When** `npm run test:unit` executes
**Then** all tests pass (zero failures)
**And** `npm run typecheck` passes
**And** `npm run lint` passes

**Given** a manual benchmark is run with the new model
**When** entity extraction is tested with representative CRM text
**Then** extraction accuracy meets >90% target (NFR-D8)
**And** duplicate detection precision meets >85% target (NFR-D9)
**And** inference time is <5s per batch on development hardware (NFR-P8)

**Tasks:**

- [ ] 4.1: Update `tests/unit/services/kg/TransformersService.test.ts` — change mock pipeline type, model name, output format
- [ ] 4.2: Update `tests/unit/services/ai/ai-worker.test.ts` — change mock pipeline type, output format
- [ ] 4.3: Run `npm run typecheck` and fix any type errors
- [ ] 4.4: Run `npm run lint` and fix any lint errors
- [ ] 4.5: Run `npm run test:unit` and fix any test failures
- [ ] 4.6: Run manual benchmark script to verify entity extraction quality
- [ ] 4.7: Run manual benchmark script to verify dedup reasoning quality

---
