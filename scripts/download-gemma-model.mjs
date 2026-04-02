#!/usr/bin/env node
/**
 * Download Gemma 3 1B IT ONNX model for local development
 *
 * Usage: node scripts/download-gemma-model.mjs
 *
 * Downloads the q4-quantized Gemma 3 1B IT model into the models/ directory
 * for offline development use. Production uses lazy download via userData/models.
 */

import { env, pipeline } from '@huggingface/transformers';

const MODEL_ID = 'onnx-community/gemma-3-1b-it-ONNX';
const CACHE_DIR = './models';

async function downloadModel() {
  console.log(`Downloading ${MODEL_ID} (q4) to ${CACHE_DIR}...`);
  console.log('This may take several minutes (~600-800MB).\n');

  env.cacheDir = CACHE_DIR;
  env.allowLocalModels = true;

  try {
    const pipe = await pipeline('text-generation', MODEL_ID, {
      dtype: 'q4',
    });

    // Quick sanity check
    const result = await pipe(
      [{ role: 'user', content: 'Hello' }],
      { max_new_tokens: 10 }
    );
    console.log('\nModel loaded and verified successfully.');
    console.log('Test output:', result[0]?.generated_text?.at(-1)?.content || '(empty)');

    // Cleanup
    await pipe.dispose?.();
  } catch (error) {
    console.error('Failed to download model:', error.message);
    process.exit(1);
  }
}

downloadModel();
