# Story 23.3: Update Model Cache for Development and Production

Status: ready-for-dev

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

- [ ] **Task 1: Download new model to dev cache** (AC: #1)
  - [ ] 1.1 Run download script to fetch `onnx-community/gemma-3-1b-it-ONNX` with `q4` dtype into `models/` directory
  - [ ] 1.2 Verify model files are present and correctly structured

- [ ] **Task 2: Remove old model from dev cache** (AC: #2, #3)
  - [ ] 2.1 Identify and remove flan-t5-base files from `models/` directory
  - [ ] 2.2 Verify `all-MiniLM-L6-v2` embedding model files are untouched
  - [ ] 2.3 Verify no other model files were affected

- [ ] **Task 3: Test development offline loading** (AC: #4)
  - [ ] 3.1 Set `env.allowRemoteModels = false` and verify model loads from `models/` cache
  - [ ] 3.2 Verify text generation works with cached model

- [ ] **Task 4: Verify production path** (AC: #5, #6)
  - [ ] 4.1 Verify `intelligence-services.ts` production modelsPath uses `app.getPath('userData')/models`
  - [ ] 4.2 Confirm model name in config matches the ONNX model ID for HuggingFace download
  - [ ] 4.3 Test lazy download by clearing userData cache and triggering AI feature

## Dev Notes

### Model Cache Architecture

PersonalFLOW uses two model storage locations:

| Environment | Path                             | Strategy                       |
| ----------- | -------------------------------- | ------------------------------ |
| Development | `./models/` (git-tracked)        | Pre-cached, no download needed |
| Production  | `app.getPath('userData')/models` | Lazy download on first use     |

The `models/` directory is tracked in git for development convenience. It currently contains:

- `Xenova/flan-t5-base` (~150MB) — **TO REMOVE**
- `Xenova/all-MiniLM-L6-v2` (~90MB) — **KEEP**

After this story:

- `onnx-community/gemma-3-1b-it-ONNX` (q4, ~600-800MB estimated) — **ADD**
- `Xenova/all-MiniLM-L6-v2` (~90MB) — **KEEP**

### Download Script

Use a Node.js script with `@huggingface/transformers`:

```javascript
import { env, pipeline } from '@huggingface/transformers';
env.cacheDir = './models';
// This triggers download + cache
await pipeline('text-generation', 'onnx-community/gemma-3-1b-it-ONNX', {
  dtype: 'q4',
});
```

### Git Considerations

The `models/` directory is git-tracked via Git LFS. The Gemma model files (~600-800MB with q4) will be larger than flan-t5 (~150MB). Consider whether to:

- Continue tracking in Git LFS (simpler for devs)
- Switch to a download script in `postinstall` (smaller repo size)

This decision should be confirmed with the team lead.
