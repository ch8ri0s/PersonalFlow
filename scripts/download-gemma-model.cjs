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
 * The model (weights + tokenizer + config assets) is typically ~1 GB on disk
 * and may take several minutes to download.
 * After download, `npm run dev` will load the model from the local cache
 * without requiring network access.
 */

const path = require('path');
const fs = require('fs');

const MODEL_ID = 'onnx-community/gemma-3-1b-it-ONNX';
const DTYPE = 'q4';
const CACHE_DIR = path.join(__dirname, '..', 'models');
const MODEL_SUBPATH = path.join('onnx-community', 'gemma-3-1b-it-ONNX');

// Files that must be present for the local cache to be considered complete.
// If any are missing we treat the cache as partial and force a redownload.
const REQUIRED_CACHE_FILES = ['tokenizer.json', 'config.json'];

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
  if (!Number.isFinite(bytes) || bytes < 0) return 'unknown';
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(k)),
    sizes.length - 1
  );
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getDirectorySize(dirPath, visitedInodes = new Set()) {
  let totalSize = 0;

  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch (error) {
    logError(`Could not read directory ${dirPath}`, error);
    return 0;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    try {
      // lstat so we see the symlink itself, not what it points at
      const stat = fs.lstatSync(fullPath);
      const inodeKey = `${stat.dev}:${stat.ino}`;

      // Guard against symlink loops and hard-link double counting
      if (visitedInodes.has(inodeKey)) continue;
      visitedInodes.add(inodeKey);

      if (stat.isSymbolicLink()) {
        // Skip symlink targets to avoid recursion loops; count the link itself.
        totalSize += stat.size;
      } else if (stat.isDirectory()) {
        totalSize += getDirectorySize(fullPath, visitedInodes);
      } else if (stat.isFile()) {
        totalSize += stat.size;
      }
    } catch (error) {
      logError(`Could not stat ${fullPath}`, error);
    }
  }

  return totalSize;
}

/**
 * Check for a complete cache: directory exists AND all REQUIRED_CACHE_FILES
 * are present somewhere inside. Returns true only if the cache looks usable.
 */
function checkExistingModel() {
  const modelPath = path.join(CACHE_DIR, MODEL_SUBPATH);
  if (!fs.existsSync(modelPath)) return false;

  // Collect all file names (any depth) in the model dir
  const filesPresent = new Set();
  const walk = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) walk(path.join(dir, entry.name));
      else if (entry.isFile()) filesPresent.add(entry.name);
    }
  };
  walk(modelPath);

  const missing = REQUIRED_CACHE_FILES.filter((f) => !filesPresent.has(f));
  if (missing.length > 0) {
    log(
      `Found cache at ${modelPath} but required files are missing: ${missing.join(
        ', '
      )}`
    );
    log('Treating cache as incomplete — will redownload.');
    return false;
  }

  // Also require at least one .onnx weight file
  const hasWeights = Array.from(filesPresent).some((f) => f.endsWith('.onnx'));
  if (!hasWeights) {
    log(`Found cache at ${modelPath} but no .onnx weight files present.`);
    log('Treating cache as incomplete — will redownload.');
    return false;
  }

  const size = getDirectorySize(modelPath);
  log(`Model already cached at: ${modelPath}`);
  log(`Cache size: ${formatBytes(size)}`);
  return true;
}

function checkEmbeddingModel() {
  const embeddingPath = path.join(CACHE_DIR, 'Xenova', 'all-MiniLM-L6-v2');
  if (fs.existsSync(embeddingPath)) {
    const size = getDirectorySize(embeddingPath);
    log(`Embedding model present: ${embeddingPath} (${formatBytes(size)})`);
    return true;
  }
  logError(
    `Embedding model not found at ${embeddingPath}. Semantic search will not work until it is downloaded.`
  );
  return false;
}

/**
 * Remove a partial/corrupt model cache directory. Best-effort; safe to call
 * when the path does not exist.
 */
function removeModelCache() {
  const modelPath = path.join(CACHE_DIR, MODEL_SUBPATH);
  try {
    fs.rmSync(modelPath, { recursive: true, force: true });
  } catch (error) {
    logError(`Failed to clean up partial cache at ${modelPath}`, error);
  }
}

async function downloadModel() {
  log(`Downloading ${MODEL_ID} (dtype: ${DTYPE})...`);
  log(`Cache directory: ${CACHE_DIR}`);
  log('This may take several minutes depending on your connection speed.');
  log('');

  // Ensure cache directory exists AND is a directory (not a file).
  if (fs.existsSync(CACHE_DIR)) {
    const stat = fs.statSync(CACHE_DIR);
    if (!stat.isDirectory()) {
      logError(
        `CACHE_DIR exists but is not a directory: ${CACHE_DIR}. Remove it and retry.`
      );
      return false;
    }
  } else {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }

  let generator = null;
  try {
    // Dynamic import of transformers (ESM module)
    const { pipeline, env } = await import('@huggingface/transformers');

    // Configure cache
    env.cacheDir = CACHE_DIR;
    env.allowLocalModels = true;

    const startTime = Date.now();

    // Creating the pipeline triggers the model download
    log('Initializing text-generation pipeline...');
    generator = await pipeline('text-generation', MODEL_ID, {
      dtype: DTYPE,
      progress_callback: (progress) => {
        if (
          progress.status === 'downloading' &&
          Number.isFinite(progress.total) &&
          progress.total > 0
        ) {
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

    // Verify by running a simple test inference
    log('Verifying model loads correctly...');
    const testOutput = await generator(
      [{ role: 'user', content: 'Say hello.' }],
      { max_new_tokens: 10 }
    );

    if (!testOutput || !testOutput[0]) {
      logError('Model verification failed: empty output from test inference.');
      removeModelCache();
      return false;
    }
    log('Model verification passed');

    return true;
  } catch (error) {
    logError('Failed to download model', error);
    // Scrub any partial cache so the next run does not accept it as "done".
    removeModelCache();
    return false;
  } finally {
    // Best-effort release. @huggingface/transformers pipelines do not currently
    // expose a dispose() method, so this is a no-op on current versions and
    // exists only to pick up a future release without code churn.
    if (generator && typeof generator.dispose === 'function') {
      try {
        generator.dispose();
      } catch (error) {
        logError('Pipeline dispose() threw', error);
      }
    }
  }
}

async function main() {
  log('PersonalFLOW — Gemma 3 1B IT Model Setup');
  log('==========================================');
  log('');

  // Check embedding model first — fail fast if missing so developers know
  // semantic search will not work until they run the embedding setup script.
  const embeddingOk = checkEmbeddingModel();
  log('');

  // Check if model already exists
  if (checkExistingModel()) {
    log('');
    log('Model is already cached. To force re-download, delete the cache:');
    log(`  rm -rf ${path.join(CACHE_DIR, MODEL_SUBPATH)}`);
    log('');
    if (!embeddingOk) {
      log('WARNING: Text model ready, but embedding model is missing.');
      process.exit(2);
    }
    return;
  }

  // Download the model
  const success = await downloadModel();
  log('');

  if (success) {
    const modelPath = path.join(CACHE_DIR, MODEL_SUBPATH);
    const size = getDirectorySize(modelPath);
    log('Setup complete:');
    log(`  Model: ${MODEL_ID} (${DTYPE})`);
    log(`  Path: ${modelPath}`);
    log(`  Size: ${formatBytes(size)}`);
    log('');
    log('Development mode will now load the model from local cache.');
    if (!embeddingOk) {
      log('');
      log('WARNING: Text model ready, but embedding model is missing.');
      process.exit(2);
    }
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

module.exports = {
  downloadModel,
  checkExistingModel,
  checkEmbeddingModel,
  formatBytes,
  getDirectorySize,
};
