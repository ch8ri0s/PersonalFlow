// SPDX-License-Identifier: EUPL-1.2
/**
 * Single source of truth for the eval harness's model-cache preflight
 * (Story 51.1 review follow-up — was duplicated with divergent logic between
 * the provider and the runner). Mirrors the presence checks in
 * `scripts/download-gemma-model.cjs`.
 *
 * Kept as `.mjs` deliberately: the plain-Node runner cannot import TS, while
 * promptfoo's tsx-loaded provider can import `.mjs`.
 */
import fs from 'node:fs';
import path from 'node:path';

export const MODEL_ID = 'onnx-community/gemma-3-1b-it-ONNX';

/**
 * @param {string} dir
 * @returns {string[]} directory entries, [] when unreadable (missing, EACCES)
 */
function safeReaddir(dir) {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

/**
 * @param {string} file
 * @returns {boolean}
 */
function safeExists(file) {
  try {
    return fs.existsSync(file);
  } catch {
    return false;
  }
}

/**
 * AC6: fail fast with an actionable message when the model is not cached —
 * never fall through to a network pull.
 *
 * @param {string} modelsPath absolute path to the Transformers.js cache root
 * @throws {Error} actionable "run the download" error when the cache is incomplete
 */
export function assertModelCached(modelsPath) {
  const modelDir = path.join(modelsPath, MODEL_ID);
  const missing = ['config.json', 'tokenizer.json'].filter(
    (f) => !safeExists(path.join(modelDir, f))
  );
  const hasWeights = safeReaddir(path.join(modelDir, 'onnx')).some((f) =>
    f.endsWith('.onnx')
  );
  if (missing.length > 0 || !hasWeights) {
    throw new Error(
      `Local model cache incomplete for ${MODEL_ID} at ${modelDir} ` +
        `(missing: ${[...missing, ...(hasWeights ? [] : ['onnx weights'])].join(', ')}). ` +
        `The eval harness never downloads models. Run the model download first:\n` +
        `  npm run download-gemma`
    );
  }
}
