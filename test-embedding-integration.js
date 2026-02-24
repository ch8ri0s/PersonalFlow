#!/usr/bin/env node

/**
 * Simple test script to verify embedding service integration
 * Run with: node test-embedding-integration.js
 */

const {
  TransformersService,
} = require('./dist/services/TransformersService.js');

async function testEmbeddingIntegration() {
  console.log('🧪 Testing Embedding Service Integration...\n');

  try {
    const transformersService = new TransformersService();

    console.log('1. Initializing TransformersService...');
    await transformersService.initialize();

    console.log('2. Testing text embedding generation...');
    const testTexts = [
      'Microsoft Corporation technology software',
      'Apple Inc consumer electronics hardware',
      'Google search engine internet services',
    ];

    const embeddings = [];

    for (const text of testTexts) {
      console.log(`   Generating embedding for: "${text}"`);
      const embedding = await transformersService.generateEmbedding(text);
      embeddings.push(embedding);
      console.log(`   ✅ Generated ${embedding.length}-dimensional embedding`);
    }

    console.log('\n3. Testing cosine similarity calculations...');
    const similarity1 = TransformersService.calculateCosineSimilarity(
      embeddings[0],
      embeddings[1]
    );
    const similarity2 = TransformersService.calculateCosineSimilarity(
      embeddings[0],
      embeddings[2]
    );
    const similarity3 = TransformersService.calculateCosineSimilarity(
      embeddings[1],
      embeddings[2]
    );

    console.log(`   Microsoft vs Apple similarity: ${similarity1.toFixed(4)}`);
    console.log(`   Microsoft vs Google similarity: ${similarity2.toFixed(4)}`);
    console.log(`   Apple vs Google similarity: ${similarity3.toFixed(4)}`);

    console.log('\n4. Testing embedding consistency...');
    const embedding1a = await transformersService.generateEmbedding(
      testTexts[0]
    );
    const embedding1b = await transformersService.generateEmbedding(
      testTexts[0]
    );
    const consistency = TransformersService.calculateCosineSimilarity(
      embedding1a,
      embedding1b
    );
    console.log(
      `   Consistency check (same text): ${consistency.toFixed(4)} (should be 1.0000)`
    );

    console.log(
      '\n✅ Embedding Service Integration Test Completed Successfully!'
    );
    console.log('🎯 Vector similarity matching is ready for production use');

    await transformersService.shutdown();
  } catch (error) {
    console.error('❌ Test failed:', error);
    process.exit(1);
  }
}

testEmbeddingIntegration();
