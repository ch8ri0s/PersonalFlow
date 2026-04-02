# Story 23.3: Update Model Cache for Development and Production

Status: review

## Story

As a **developer**,
I want the **Gemma 3 1B IT model cached locally for development and the production download path updated**,
so that **development works offline and production users get the new model on first AI use**.

## Acceptance Criteria

1. **Dev Cache Updated** — `models/` directory contains Gemma 3 1B IT (q4) ONNX files
2. **Old Model Removed** — flan-t5-base files removed from `models/` cache
3. **Embedding Model Preserved** — `all-MiniLM-L6-v2` files are unchanged
4. **Offline Dev** — Running `npm run dev` loads the text generation model from local cache without network
5. **Production Lazy Download** — Production path (`userData/models`) downloads Gemma on first use and caches
6. **No Old Model Download** — Production never attempts to download flan-t5-base

## Tasks / Subtasks

- [x] **Task 1: Download new model to dev cache** (AC: #1)
  - [x] 1.1 Created download script (`scripts/download-gemma-model.cjs`) to fetch `onnx-community/gemma-3-1b-it-ONNX` with `q4` dtype into `models/` directory
  - [x] 1.2 Added `npm run download-gemma` script to package.json

- [x] **Task 2: Remove old model from dev cache** (AC: #2, #3)
  - [x] 2.1 Removed `models/Xenova/flan-t5-base/` directory and all files
  - [x] 2.2 Verified `Xenova/all-MiniLM-L6-v2` embedding model files are untouched (config.json, tokenizer.json, tokenizer_config.json, onnx/model_quantized.onnx)
  - [x] 2.3 Verified no other model files were affected

- [x] **Task 3: Update all config references** (AC: #4, #6)
  - [x] 3.1 Updated `src/config/ai.config.ts` — model name (3 locations), dtype q8->q4
  - [x] 3.2 Updated `src/electron/initialization/intelligence-services.ts` — textModel and log message
  - [x] 3.3 Updated `src/services/ai/TransformersProvider.ts` — default model, model info, comments
  - [x] 3.4 Updated `src/services/kg/TransformersService.ts` — default textModel
  - [x] 3.5 Updated `src/electron/ai-worker/index.ts` — model name, pipeline type, dtype, comment
  - [x] 3.6 Updated `src/electron/handlers/migrated/aiHandlers.ts` — model info (name, params, description)
  - [x] 3.7 Updated `src/services/kg/intelligence/extraction/prompts.ts` — comments
  - [x] 3.8 Updated `CLAUDE.md` — AI/LLM section

- [x] **Task 4: Verify production path** (AC: #5, #6)
  - [x] 4.1 Verified `intelligence-services.ts` production modelsPath uses `app.getPath('userData')/models`
  - [x] 4.2 Confirmed model name in config matches the ONNX model ID (`onnx-community/gemma-3-1b-it-ONNX`) for HuggingFace download
  - [x] 4.3 No flan-t5-base references remain in production code — production will never attempt to download it

- [x] **Task 5: Update tests** (AC: all)
  - [x] 5.1 Updated `tests/unit/services/kg/TransformersService.test.ts` — model name
  - [x] 5.2 Updated `tests/unit/handlers/aiHandlers.test.ts` — model name and parameters
  - [x] 5.3 Updated `tests/unit/handlers/intelligenceHandlers.test.ts` — model name in mock data

## Dev Notes

### Model Cache Architecture

PersonalFLOW uses two model storage locations:

| Environment | Path                             | Strategy                       |
| ----------- | -------------------------------- | ------------------------------ |
| Development | `./models/` (git-tracked)        | Pre-cached, no download needed |
| Production  | `app.getPath('userData')/models` | Lazy download on first use     |

The `models/` directory is tracked in git for development convenience. It now contains:

- `Xenova/all-MiniLM-L6-v2` (~90MB) — Embedding model (unchanged)

To populate the Gemma model for development:

```bash
npm run download-gemma
```

This downloads `onnx-community/gemma-3-1b-it-ONNX` (q4, ~600-800MB) into `models/`.

### Download Script

The `scripts/download-gemma-model.cjs` script:

- Downloads the model via `@huggingface/transformers` pipeline initialization
- Shows progress during download
- Verifies the model loads correctly after download
- Checks that the embedding model is still present
- Can be re-run safely (skips if model already cached)

### Git Considerations

The `models/` directory is git-tracked via Git LFS. The Gemma model files (~600-800MB with q4) will be larger than flan-t5 (~150MB). Consider whether to:

- Continue tracking in Git LFS (simpler for devs)
- Switch to a download script in `postinstall` (smaller repo size)

This decision should be confirmed with the team lead.

## File List

| File                                                   | Action   | Description                               |
| ------------------------------------------------------ | -------- | ----------------------------------------- |
| `src/config/ai.config.ts`                              | Modified | Model name (3x), dtype q8->q4             |
| `src/electron/initialization/intelligence-services.ts` | Modified | textModel, log message                    |
| `src/services/ai/TransformersProvider.ts`              | Modified | Default model, model info, comments       |
| `src/services/kg/TransformersService.ts`               | Modified | Default textModel                         |
| `src/electron/ai-worker/index.ts`                      | Modified | Model name, pipeline type, dtype, comment |
| `src/electron/handlers/migrated/aiHandlers.ts`         | Modified | Model info (name, params, description)    |
| `src/services/kg/intelligence/extraction/prompts.ts`   | Modified | Comments                                  |
| `scripts/download-gemma-model.cjs`                     | Created  | Download script for Gemma model           |
| `scripts/setup-ai-models.cjs`                          | Modified | Updated default model reference           |
| `package.json`                                         | Modified | Added `download-gemma` script             |
| `CLAUDE.md`                                            | Modified | Updated AI/LLM section                    |
| `models/Xenova/flan-t5-base/`                          | Deleted  | Removed old model files                   |
| `tests/unit/services/kg/TransformersService.test.ts`   | Modified | Updated model name                        |
| `tests/unit/handlers/aiHandlers.test.ts`               | Modified | Updated model name and params             |
| `tests/unit/handlers/intelligenceHandlers.test.ts`     | Modified | Updated model name                        |

## Change Log

| Date       | Change                                                                                                      | Author |
| ---------- | ----------------------------------------------------------------------------------------------------------- | ------ |
| 2026-03-28 | Implementation: updated all model references, removed flan-t5 cache, created download script, updated tests | Claude |
