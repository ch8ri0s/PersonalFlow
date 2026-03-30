# Story 23.1: Swap Model References and Pipeline Type

Status: review

## Story

As a **developer**,
I want to **replace all flan-t5-base references with Gemma 3 1B IT and update the pipeline type**,
so that **the application uses the higher-quality model for all text generation tasks**.

## Acceptance Criteria

1. **Model References** — All references to `Xenova/flan-t5-base` are replaced with `onnx-community/gemma-3-1b-it-ONNX` across config, services, worker, and handlers
2. **Pipeline Type** — Pipeline type changed from `text2text-generation` to `text-generation` in TransformersService and AI worker
3. **Chat Message Format** — All text generation inputs are wrapped in chat message format `[{role: "user", content: prompt}]`
4. **Output Parsing** — Output is correctly extracted from the chat completion response (last message content)
5. **Quantization** — dtype changed from `q8` to `q4`
6. **Parameters** — Model parameters updated from `580M` to `1B` in hardcoded info
7. **TypeScript** — `npm run typecheck` passes with zero errors

## Tasks / Subtasks

- [x] **Task 1: Update central AI configuration** (AC: #1, #5)
  - [x] 1.1 Update `src/config/ai.config.ts` — change model name at 3 occurrences (~lines 186, 219, 407)
  - [x] 1.2 Update parameters from `580M` to `1B`
  - [x] 1.3 Update dtype from `q8` to `q4` where referenced

- [x] **Task 2: Update TransformersService core** (AC: #1, #2, #3, #4)
  - [x] 2.1 Update default config model name in `src/services/kg/TransformersService.ts` (~line 60)
  - [x] 2.2 Change pipeline type from `text2text-generation` to `text-generation` in `generateText()` (~line 164)
  - [x] 2.3 Wrap prompt input in chat message format: `[{role: "user", content: prompt}]`
  - [x] 2.4 Update output parsing to extract generated text from chat completion response
  - [x] 2.5 Update dtype references from `q8` to `q4`

- [x] **Task 3: Update AI worker** (AC: #1, #2, #3, #4)
  - [x] 3.1 Change `getTextPipeline()` pipeline type and model in `src/electron/ai-worker/index.ts` (~lines 97-105)
  - [x] 3.2 Update `handleExtraction()` (~line 170) to wrap prompt in chat message format
  - [x] 3.3 Update `handleInference()` (~line 233) to wrap prompt in chat message format
  - [x] 3.4 Update output parsing in both handlers to extract text from chat-style response

- [x] **Task 4: Update TransformersProvider** (AC: #1)
  - [x] 4.1 Update model name references in `src/services/ai/TransformersProvider.ts` (~lines 33, 78, 153, 162)
  - [x] 4.2 Update comments mentioning flan-t5

- [x] **Task 5: Update initialization and handlers** (AC: #1, #6)
  - [x] 5.1 Update `textModel` in `src/electron/initialization/intelligence-services.ts` (~line 54)
  - [x] 5.2 Update hardcoded model info in `src/electron/handlers/migrated/aiHandlers.ts` (~line 24): model name and parameters

- [x] **Task 6: Verify TypeScript compilation** (AC: #7)
  - [x] 6.1 Run `npm run typecheck` and fix any type errors

## Dev Agent Record

### Implementation Plan

Source code was already updated to Gemma 3 1B IT in a prior session (story 23.0 gate or parallel work). Remaining work was updating test files that still referenced the old flan-t5 model.

### Completion Notes

- **Source code**: All 6 production files already had correct Gemma references, chat format, and output parsing
- **Test updates**: Updated 3 test files with stale flan-t5 references:
  - `TransformersService.test.ts`: pipeline type `text2text-generation` → `text-generation`, model name, chat-style mock output format (8 mock responses updated), describe block renamed
  - `aiHandlers.test.ts`: model reference `Xenova/flan-t5-base` → `onnx-community/gemma-3-1b-it-ONNX`
  - `intelligenceHandlers.test.ts`: model reference `flan-t5-base` → `gemma-3-1b-it-ONNX` (3 occurrences)
- **Verification**: All 153 tests pass (27 TransformersService + 82 aiHandlers + 44 intelligenceHandlers), typecheck clean, zero new lint issues
- **No remaining flan-t5 references** in src/ or tests/ (only in `.bak` file)

### Debug Log

No issues encountered.

## File List

- `tests/unit/services/kg/TransformersService.test.ts` — Updated pipeline type, model name, describe block name, 8 mock response formats to chat-style
- `tests/unit/handlers/aiHandlers.test.ts` — Updated model reference from flan-t5 to Gemma
- `tests/unit/handlers/intelligenceHandlers.test.ts` — Updated 3 model references from flan-t5 to Gemma

## Change Log

- 2026-03-28: Updated test mocks to match Gemma 3 1B IT chat-style pipeline (source code already migrated)

## Dev Notes

### Architecture Context

PersonalFLOW uses **local-first AI** via Transformers.js (`@huggingface/transformers`). The text generation pipeline runs in an Electron `utilityProcess` for isolation. Two key paths exist:

1. **TransformersService** (`src/services/kg/TransformersService.ts`) — used by IntelligenceService, EntityExtractionService, DuplicationIntelligenceService
2. **AI Worker** (`src/electron/ai-worker/index.ts`) — runs in utilityProcess, handles extraction and inference directly

Both paths need the same changes: pipeline type, input format, output parsing.

### Key Technical Difference: text2text-generation vs text-generation

**Current (flan-t5, seq2seq):**

```typescript
const pipeline = await pipeline('text2text-generation', model);
const output = await pipeline(promptText);
const result = output[0].generated_text; // string directly
```

**New (Gemma, decoder-only with chat):**

```typescript
const pipeline = await pipeline('text-generation', model);
const output = await pipeline([{ role: 'user', content: promptText }]);
const result = output[0].generated_text.at(-1).content; // last message content
```

### Files to Modify

| File                                                   | Changes                                                     |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| `src/config/ai.config.ts`                              | Model name (3x), parameters, dtype                          |
| `src/services/kg/TransformersService.ts`               | Pipeline type, input format, output parsing, default config |
| `src/electron/ai-worker/index.ts`                      | Pipeline type, input format, output parsing (2 handlers)    |
| `src/services/ai/TransformersProvider.ts`              | Model name references (4x), comments                        |
| `src/electron/initialization/intelligence-services.ts` | textModel config                                            |
| `src/electron/handlers/migrated/aiHandlers.ts`         | Hardcoded model info                                        |
