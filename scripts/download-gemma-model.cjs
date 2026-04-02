#!/usr/bin/env node

/**
 * Download Gemma 3 1B IT ONNX model to local dev cache
 *
 * Downloads the quantized (q4) ONNX model from HuggingFace into
 * the ./models/ directory for offline development use.
 *
 * Usage:
 *   node scripts/download-gemma-model.cjs
 *
 * The model is ~600-800MB and may take several minutes to download.
 * After download, `npm run dev` will load the model from the local cache
 * without requiring network access.
 */

const path = require('path');
const fs = require('fs');

const MODEL_ID = 'onnx-community/gemma-3-1b-it-ONNX';
const DTYPE = 'q4';
const CACHE_DIR = path.join(__dirname, '..', 'models');

function log(message) {
  // eslint-disable-next-line no-console
  console.log(`[download-gemma] ${message}`);
}

function logError(message, error) {
  // eslint-disable-next-line no-console
  console.error(`[download-gemma] ERROR: ${message}`);
  if (error) {
    // eslint-disable-next-line no-console
    console.error(error);
  }
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getDirectorySize(dirPath) {
  let totalSize = 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        totalSize += getDirectorySize(fullPath);
      } else {
        totalSize += fs.statSync(fullPath).size;
      }
    }
  } catch {
    // Ignore errors
  }
  return totalSize;
}

function checkExistingModel() {
  const modelPath = path.join(CACHE_DIR, 'onnx-community', 'gemma-3-1b-it-ONNX');
  if (fs.existsSync(modelPath)) {
    const size = getDirectorySize(modelPath);
    log(`Model already cached at: ${modelPath}`);
    log(`Cache size: ${formatBytes(size)}`);
    return true;
  }
  return false;
}

function checkEmbeddingModel() {
  const embeddingPath = path.join(CACHE_DIR, 'Xenova', 'all-MiniLM-L6-v2');
  if (fs.existsSync(embeddingPath)) {
    const size = getDirectorySize(embeddingPath);
    log(`Embedding model present: ${embeddingPath} (${formatBytes(size)})`);
    return true;
  }
  log('WARNING: Embedding model not found at expected path');
  return false;
}

async function downloadModel() {
  log(`Downloading ${MODEL_ID} (dtype: ${DTYPE})...`);
  log(`Cache directory: ${CACHE_DIR}`);
  log('This may take several minutes depending on your connection speed.');
  log('');

  // Ensure cache directory exists
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }

  try {
    // Dynamic import of transformers (ESM module)
    const { pipeline, env } = await import('@huggingface/transformers');

    // Configure cache
    env.cacheDir = CACHE_DIR;
    env.allowLocalModels = true;

    const startTime = Date.now();

    // Creating the pipeline triggers the model download
    log('Initializing text-generation pipeline...');
    const generator = await pipeline('text-generation', MODEL_ID, {
      dtype: DTYPE,
      progress_callback: (progress) => {
        if (progress.status === 'downloading' && progress.total) {
          const percent = Math.round((progress.loaded / progress.total) * 100);
          const loaded = formatBytes(progress.loaded);
          const total = formatBytes(progress.total);
          process.stdout.write(
            `\r  Downloading ${progress.file || ''}: ${loaded}/${total} (${percent}%)`
          );
        } else if (progress.status === 'ready') {
          process.stdout.write('\n');
        }
      },
    });

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    log(`Download completed in ${elapsed}s`);

    // Verify by running a simple test
    log('Verifying model loads correctly...');
    const testOutput = await generator(
      [{ role: 'user', content: 'Say hello.' }],
      { max_new_tokens: 10 }
    );

    if (testOutput && testOutput[0]) {
      log('Model verification passed');
    }

    // Clean up pipeline
    generator.dispose?.();

    return true;
  } catch (error) {
    logError('Failed to download model', error);
    return false;
  }
}

async function main() {
  log('PersonalFLOW — Gemma 3 1B IT Model Setup');
  log('==========================================');
  log('');

  // Check embedding model first
  checkEmbeddingModel();
  log('');

  // Check if model already exists
  if (checkExistingModel()) {
    log('');
    log('Model is already cached. To force re-download, delete the cache:');
    log(`  rm -rf ${path.join(CACHE_DIR, 'onnx-community', 'gemma-3-1b-it-ONNX')}`);
    log('');
    return;
  }

  // Download the model
  const success = await downloadModel();
  log('');

  if (success) {
    const modelPath = path.join(CACHE_DIR, 'onnx-community', 'gemma-3-1b-it-ONNX');
    const size = getDirectorySize(modelPath);
    log('Setup complete:');
    log(`  Model: ${MODEL_ID} (${DTYPE})`);
    log(`  Path: ${modelPath}`);
    log(`  Size: ${formatBytes(size)}`);
    log('');
    log('Development mode will now load the model from local cache.');
  } else {
    log('Setup failed. Check the error messages above.');
    log('You can retry with: node scripts/download-gemma-model.cjs');
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch((error) => {
    logError('Unexpected error', error);
    process.exit(1);
  });
}

module.exports = { downloadModel, checkExistingModel, checkEmbeddingModel };
