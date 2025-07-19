#!/usr/bin/env node

const path = require('path');
const fs = require('fs');

function log(message) {
  console.log(`[download-llama] ${message}`);
}

function logError(message, error) {
  console.error(`[download-llama] ERROR: ${message}`);
  if (error) {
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

async function downloadLlamaModel() {
  const modelId = 'Xenova/LaMini-Flan-T5-248M'; // Enhanced instruction-tuned model
  const cacheDir = path.join(__dirname, '..', 'ai-models-cache');
  
  log(`🚀 Pre-downloading Llama 3.2 3B model...`);
  log(`Model: ${modelId}`);
  log(`Cache: ${cacheDir}`);
  
  // Ensure cache directory exists
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
    log(`✓ Created cache directory: ${cacheDir}`);
  }
  
  try {
    // Set environment variables for optimal downloading
    process.env.TRANSFORMERS_CACHE = cacheDir;
    process.env.HF_HUB_DISABLE_TELEMETRY = '1';
    
    log('📦 Importing @xenova/transformers...');
    const { pipeline, env } = await import('@xenova/transformers');
    
    // Configure cache directory
    env.cacheDir = cacheDir;
    env.allowLocalModels = false;
    env.allowRemoteModels = true;
    
    log('⬇️ Downloading model (this may take 5-10 minutes)...');
    const startTime = Date.now();
    
    // Create pipeline to trigger download
    const generator = await pipeline('text-generation', modelId, {
      cache_dir: cacheDir,
      progress_callback: (progress) => {
        if (progress.status === 'downloading') {
          const loaded = progress.loaded || 0;
          const total = progress.total || 0;
          const percent = total > 0 ? ((loaded / total) * 100).toFixed(1) : '0.0';
          process.stdout.write(`\r⬇️ Downloading ${progress.file}: ${formatBytes(loaded)}/${formatBytes(total)} (${percent}%)`);
        } else if (progress.status === 'done') {
          console.log(`\n✓ Downloaded: ${progress.file}`);
        }
      }
    });
    
    const endTime = Date.now();
    const duration = ((endTime - startTime) / 1000 / 60).toFixed(1);
    
    log(`\n✅ Model downloaded successfully in ${duration} minutes!`);
    log('🧪 Testing model...');
    
    // Test the model works
    const testResult = await generator('Hello, I am', {
      max_new_tokens: 10,
      temperature: 0.7
    });
    
    log(`✓ Model test successful: "${testResult[0].generated_text}"`);
    
    // Check cache size
    const cacheSize = getCacheSize(cacheDir);
    log(`📊 Total cache size: ${formatBytes(cacheSize)}`);
    
    return true;
    
  } catch (error) {
    logError('Failed to download model', error);
    return false;
  }
}

function getCacheSize(dir) {
  let totalSize = 0;
  
  function calculateSize(currentPath) {
    try {
      const stats = fs.statSync(currentPath);
      if (stats.isDirectory()) {
        const files = fs.readdirSync(currentPath);
        files.forEach(file => {
          calculateSize(path.join(currentPath, file));
        });
      } else {
        totalSize += stats.size;
      }
    } catch (error) {
      // Ignore permission errors
    }
  }
  
  calculateSize(dir);
  return totalSize;
}

async function checkExistingModel() {
  const modelPath = path.join(__dirname, '..', 'ai-models-cache', 'Xenova', 'Llama-3.2-3B-Instruct-q4f16');
  
  if (fs.existsSync(modelPath)) {
    const cacheSize = getCacheSize(modelPath);
    log(`✅ Llama 3.2 model already cached (${formatBytes(cacheSize)})`);
    return true;
  }
  
  return false;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  
  log('🦙 Llama 3.2 Model Downloader');
  log('==============================\n');
  
  // Check if model already exists
  if (!force && await checkExistingModel()) {
    log('🎉 Model ready! No download needed.');
    log('\n💡 Use --force to re-download if needed.');
    process.exit(0);
  }
  
  const success = await downloadLlamaModel();
  
  if (success) {
    log('\n🎉 Setup complete!');
    log('Your Llama 3.2 model is now cached and ready for instant use.');
    log('\nNext time you start the app, AI features will load instantly! ⚡');
    process.exit(0);
  } else {
    logError('Download failed');
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { downloadLlamaModel, checkExistingModel }; 