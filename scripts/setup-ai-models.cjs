#!/usr/bin/env node

const path = require('path');
const fs = require('fs');

function log(message) {
  console.log(`[setup-ai] ${message}`);
}

function logError(message, error) {
  console.error(`[setup-ai] ERROR: ${message}`);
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

function setupCacheDirectory() {
  const cacheDir = path.join(__dirname, '..', 'ai-models-cache');
  
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
    log(`✓ Created cache directory: ${cacheDir}`);
  }
  
  // Create .gitkeep to preserve directory
  const gitkeepPath = path.join(cacheDir, '.gitkeep');
  if (!fs.existsSync(gitkeepPath)) {
    fs.writeFileSync(gitkeepPath, '');
    log('✓ Added .gitkeep to preserve cache directory');
  }
  
  return cacheDir;
}

function createOptimizedEnvFile() {
  const envPath = path.join(__dirname, '..', '.env.ai');
  const envContent = `# AI Model Configuration
# These settings optimize model loading and caching

# Model Cache Directory (local storage for downloaded models)
TRANSFORMERS_CACHE=./ai-models-cache
HF_HUB_CACHE=./ai-models-cache

# Performance Optimizations
HF_HUB_DISABLE_TELEMETRY=1
HF_HUB_OFFLINE=0

# Default Models
DEFAULT_LOCAL_MODEL=Xenova/Llama-3.2-3B-Instruct-q4f16
FALLBACK_MODEL=Xenova/distilgpt2

# Model Loading Options
USE_LOCAL_MODELS=true
MODEL_QUANTIZATION=q4f16
`;

  fs.writeFileSync(envPath, envContent);
  log('✓ Created optimized .env.ai configuration');
}

function getCacheStatus() {
  const cacheDir = path.join(__dirname, '..', 'ai-models-cache');
  
  const models = {
    'Llama 3.2 3B': {
      path: path.join(cacheDir, 'Xenova', 'Llama-3.2-3B-Instruct-q4f16'),
      expected: '~2.8GB',
      status: 'not_cached'
    },
    'DistilGPT-2': {
      path: path.join(cacheDir, 'Xenova', 'distilgpt2'),
      expected: '~250MB',
      status: 'not_cached'
    }
  };
  
  for (const [name, model] of Object.entries(models)) {
    if (fs.existsSync(model.path)) {
      const size = getCacheSize(model.path);
      model.status = 'cached';
      model.actualSize = formatBytes(size);
    }
  }
  
  return models;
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
  
  if (fs.existsSync(dir)) {
    calculateSize(dir);
  }
  return totalSize;
}

function displayCacheStatus(models) {
  log('\n📊 AI Model Cache Status:');
  log('========================');
  
  for (const [name, model] of Object.entries(models)) {
    const statusIcon = model.status === 'cached' ? '✅' : '⏳';
    const sizeInfo = model.status === 'cached' 
      ? `${model.actualSize}` 
      : `Expected: ${model.expected}`;
    
    console.log(`${statusIcon} ${name}`);
    console.log(`   Status: ${model.status === 'cached' ? 'Ready' : 'Not downloaded'}`);
    console.log(`   Size: ${sizeInfo}`);
    console.log('');
  }
}

function generateUsageInstructions() {
  const instructions = `
🚀 AI Model Setup Complete!

## Next Steps:

### 1. Download Llama 3.2 Model (One-time setup):
   npm run download-llama

### 2. Start Development:
   npm run dev

### 3. Model Usage in Code:
   - Llama 3.2: Better reasoning, instruction following
   - DistilGPT-2: Faster, lighter, basic text generation

## Benefits of This Setup:

✅ **No Compilation**: ONNX models load instantly
✅ **Download Once**: Models cached permanently 
✅ **Fast Startup**: No rebuild or recompilation
✅ **Offline Ready**: Works without internet after download
✅ **Version Locked**: Consistent model versions

## File Locations:

- Models: ./ai-models-cache/
- Config: ./.env.ai
- Scripts: ./scripts/download-llama-model.cjs

## Troubleshooting:

- Re-download: npm run download-llama:force
- Check status: npm run debug-rebuilds
- Clear cache: rm -rf ai-models-cache && npm run download-llama
`;

  console.log(instructions);
}

async function main() {
  log('🤖 AI Models Setup & Optimization');
  log('=================================\n');
  
  // 1. Setup cache directory
  const cacheDir = setupCacheDirectory();
  
  // 2. Create optimized environment configuration
  createOptimizedEnvFile();
  
  // 3. Check current cache status
  const models = getCacheStatus();
  displayCacheStatus(models);
  
  // 4. Provide instructions
  generateUsageInstructions();
  
  log('✨ Setup complete! Run `npm run download-llama` to cache Llama 3.2');
}

if (require.main === module) {
  main();
}

module.exports = { setupCacheDirectory, getCacheStatus }; 