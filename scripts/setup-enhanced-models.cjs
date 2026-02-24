#!/usr/bin/env node

/**
 * Enhanced Models Setup Script for PersonalFlow
 * Sets up and tests LaMini-Flan-T5 model
 */

const path = require('path');
const fs = require('fs');

function log(message) {
  console.log(`[enhanced-models] ${message}`);
}

function logError(message, error) {
  console.error(`[enhanced-models] ERROR: ${message}`);
  if (error) {
    console.error(error);
  }
}

async function testLaMiniModel() {
  const modelId = 'Xenova/LaMini-Flan-T5-248M';
  const cacheDir = path.join(__dirname, '..', 'ai-models-cache');
  
  log(`🤖 Testing Enhanced Model: ${modelId}`);
  log(`Cache directory: ${cacheDir}`);
  
  try {
    // Dynamic import of transformers
    const { pipeline, env } = await import('@huggingface/transformers');
    
    // Set cache directory
    env.cacheDir = cacheDir;
    
    log('📥 Loading LaMini-Flan-T5 model...');
    const startTime = Date.now();
    
    // Create text generation pipeline
    const generator = await pipeline('text2text-generation', modelId, {
      quantized: true,
      progress_callback: (progress) => {
        if (progress.status === 'downloading') {
          const percent = Math.round((progress.loaded / progress.total) * 100);
          process.stdout.write(`\r📥 Downloading: ${percent}%`);
        } else if (progress.status === 'ready') {
          process.stdout.write('\r✅ Model loaded successfully!\n');
        }
      }
    });
    
    const loadTime = ((Date.now() - startTime) / 1000).toFixed(2);
    log(`⚡ Model loaded in ${loadTime} seconds`);
    
    // Test the model with a simple instruction
    log('🧪 Testing model generation...');
    const testPrompt = 'Summarize the following contact information: John Doe, Software Engineer at TechCorp, email john@techcorp.com';
    
    const result = await generator(testPrompt, {
      max_new_tokens: 100,
      temperature: 0.7,
      do_sample: true
    });
    
    log('✅ Test completed successfully!');
    log(`📝 Input: ${testPrompt}`);
    log(`🤖 Output: ${result[0].generated_text}`);
    
    // Get model size
    const modelPath = path.join(cacheDir, 'Xenova', 'LaMini-Flan-T5-248M');
    if (fs.existsSync(modelPath)) {
      const stats = fs.statSync(modelPath);
      const size = (stats.size / (1024 * 1024)).toFixed(2);
      log(`💾 Model size: ${size} MB`);
    }
    
    return true;
    
  } catch (error) {
    logError('Failed to test LaMini model', error);
    return false;
  }
}

function showModelComparison() {
  log('📊 Model Comparison:');
  console.log(`
┌─────────────────────┬──────────┬──────────┬─────────────────┬──────────────────┐
│ Model               │ Size     │ Speed    │ Quality         │ Use Case         │
├─────────────────────┼──────────┼──────────┼─────────────────┼──────────────────┤
│ DistilGPT-2         │ 83MB     │ Very Fast│ Basic           │ Simple tasks     │
│ LaMini-Flan-T5-248M │ ~250MB   │ Fast     │ Good ⭐         │ Instructions     │
│ LaMini-Flan-T5-783M │ ~800MB   │ Medium   │ Excellent       │ Complex tasks    │
│ Flan-T5-Base        │ ~990MB   │ Medium   │ Very Good       │ Research tasks   │
└─────────────────────┴──────────┴──────────┴─────────────────┴──────────────────┘

✅ Currently configured: LaMini-Flan-T5-248M
   - Instruction-tuned for better AI assistance
   - 3x larger than DistilGPT-2 but much smarter
   - Excellent for contact analysis, email templates, summarization
   - Fast inference, good quality/speed balance
`);
}

async function main() {
  log('🚀 PersonalFlow Enhanced Models Setup\n');
  
  showModelComparison();
  
  const success = await testLaMiniModel();
  
  if (success) {
    log('\n🎉 LaMini-Flan-T5 is ready to use!');
    log('   Your AI assistant will now provide much better responses.');
    log('   Try asking it to analyze contacts or generate email templates.');
  } else {
    log('\n❌ Setup failed. Please check the error messages above.');
  }
}

if (require.main === module) {
  main().catch(console.error);
} 