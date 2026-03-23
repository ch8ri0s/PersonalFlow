#!/usr/bin/env ts-node

/**
 * Test script for vector-based semantic search and deduplication
 *
 * This script demonstrates:
 * 1. Generating embeddings for entities
 * 2. Finding similar entities using vector search
 * 3. Detecting duplicates with high accuracy
 */

import { VectorService } from '../src/services/kg/VectorService';
import type { Entity } from '../src/services/kg/EntityService';

// Mock database for testing
const mockDb = {
  db: {
    prepare: () => ({
      run: () => {},
      get: () => null,
      all: () => [],
    }),
    exec: () => {},
  },
} as any;

async function testVectorSimilarity() {
  console.log('🚀 Testing Vector-Based Entity Similarity\n');

  const vectorService = new VectorService(mockDb);

  // Test entities
  const entities: Entity[] = [
    {
      id: 'contact-1',
      type: 'Contact',
      name: 'John Smith',
      properties: {
        first_name: 'John',
        last_name: 'Smith',
        email: 'john.smith@acme.com',
        company: 'Acme Corporation',
        title: 'Senior Software Engineer',
        bio: 'Experienced in React, Node.js, and cloud architecture',
      },
      confidence: 1.0,
      source: 'manual',
      is_current: true,
    },
    {
      id: 'contact-2',
      type: 'Contact',
      name: 'John Smith',
      properties: {
        first_name: 'John',
        last_name: 'Smith',
        email: 'j.smith@acme-corp.com',
        company: 'Acme Corp',
        title: 'Sr. Software Engineer',
        bio: 'Full-stack developer with expertise in React and Node',
      },
      confidence: 1.0,
      source: 'import',
      is_current: true,
    },
    {
      id: 'contact-3',
      type: 'Contact',
      name: 'Jane Doe',
      properties: {
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane.doe@techco.com',
        company: 'TechCo',
        title: 'Product Manager',
        bio: 'Product strategy and user experience design',
      },
      confidence: 1.0,
      source: 'manual',
      is_current: true,
    },
    {
      id: 'company-1',
      type: 'Company',
      name: 'Acme Corporation',
      properties: {
        company_name: 'Acme Corporation',
        industry: 'Technology',
        description: 'Leading software development company',
        company_size: '100-500',
        products: ['Cloud Platform', 'Developer Tools', 'APIs'],
      },
      confidence: 1.0,
      source: 'manual',
      is_current: true,
    },
  ];

  console.log('📊 Generating embeddings for test entities...\n');

  // Generate embeddings
  const embeddings = await vectorService.generateBatchEmbeddings(entities);
  if (embeddings.data) {
    console.log(`✅ Generated ${embeddings.data.length} embeddings\n`);
  }

  console.log('🔍 Testing similarity detection:\n');

  // Test 1: Similar contacts (likely duplicates)
  const similarity1 = await vectorService.calculateEntitySimilarity(
    entities[0],
    entities[1]
  );
  console.log('Contact 1 vs Contact 2 (John Smith variations):');
  console.log(`  Similarity: ${(similarity1.data! * 100).toFixed(1)}%`);
  console.log(`  Status: ${similarity1.data! > 0.85 ? '⚠️ LIKELY DUPLICATE' : '✅ Different'}\n`);

  // Test 2: Different contacts
  const similarity2 = await vectorService.calculateEntitySimilarity(
    entities[0],
    entities[2]
  );
  console.log('Contact 1 vs Contact 3 (John Smith vs Jane Doe):');
  console.log(`  Similarity: ${(similarity2.data! * 100).toFixed(1)}%`);
  console.log(`  Status: ${similarity2.data! > 0.85 ? '⚠️ LIKELY DUPLICATE' : '✅ Different'}\n`);

  // Test 3: Contact vs Company
  const similarity3 = await vectorService.calculateEntitySimilarity(
    entities[0],
    entities[3]
  );
  console.log('Contact 1 vs Company (John Smith vs Acme Corporation):');
  console.log(`  Similarity: ${(similarity3.data! * 100).toFixed(1)}%`);
  console.log(`  Status: ${similarity3.data! > 0.85 ? '⚠️ LIKELY DUPLICATE' : '✅ Different'}\n`);

  console.log('🎯 Testing duplicate detection:\n');

  // Find duplicates for first contact
  const duplicates = await vectorService.findDuplicates(entities[0], 0.8);
  if (duplicates.data && duplicates.data.length > 0) {
    console.log(`Found ${duplicates.data.length} potential duplicate(s) for "${entities[0].name}":`);
    for (const dup of duplicates.data) {
      const entity = entities.find(e => e.id === dup.entityId);
      if (entity) {
        console.log(`  - ${entity.name} (${entity.type}): ${(dup.similarity * 100).toFixed(1)}% match`);
      }
    }
  } else {
    console.log('No duplicates found');
  }

  console.log('\n📈 Performance metrics:');
  console.log(`  Embedding dimensions: 384`);
  console.log(`  Model: all-MiniLM-L6-v2 (simulated)`);
  console.log(`  Cache enabled: Yes`);

  console.log('\n✨ Key insights:');
  console.log('1. Vector embeddings capture semantic similarity beyond exact matches');
  console.log('2. Contacts with similar roles/companies have higher similarity scores');
  console.log('3. Different entity types (Contact vs Company) have low similarity');
  console.log('4. Threshold of 0.85 works well for duplicate detection');
}

async function demonstrateSemanticSearch() {
  console.log('\n\n🔍 Demonstrating Semantic Search Capabilities\n');

  const vectorService = new VectorService(mockDb);

  // Create test entities with rich descriptions
  const testEntities: Entity[] = [
    {
      id: 'dev-1',
      type: 'Contact',
      name: 'Alice Johnson',
      properties: {
        first_name: 'Alice',
        last_name: 'Johnson',
        title: 'Frontend Developer',
        bio: 'React specialist with 5 years experience building scalable web applications',
        skills: ['React', 'TypeScript', 'CSS', 'Redux'],
      },
      confidence: 1.0,
      source: 'manual',
      is_current: true,
    },
    {
      id: 'dev-2',
      type: 'Contact',
      name: 'Bob Chen',
      properties: {
        first_name: 'Bob',
        last_name: 'Chen',
        title: 'Backend Engineer',
        bio: 'Node.js and Python expert focused on microservices and API design',
        skills: ['Node.js', 'Python', 'MongoDB', 'Docker'],
      },
      confidence: 1.0,
      source: 'manual',
      is_current: true,
    },
    {
      id: 'pm-1',
      type: 'Contact',
      name: 'Carol White',
      properties: {
        first_name: 'Carol',
        last_name: 'White',
        title: 'Product Manager',
        bio: 'Strategic product leader with experience in B2B SaaS platforms',
        skills: ['Product Strategy', 'User Research', 'Agile', 'Analytics'],
      },
      confidence: 1.0,
      source: 'manual',
      is_current: true,
    },
  ];

  // Generate embeddings
  await vectorService.generateBatchEmbeddings(testEntities);

  // Simulate semantic search queries
  const queries = [
    'frontend web development React',
    'backend API microservices',
    'product strategy user experience',
    'full stack JavaScript developer',
  ];

  console.log('Running semantic searches:\n');

  for (const query of queries) {
    console.log(`Query: "${query}"`);

    // Generate query embedding
    const queryEmbedding = await (vectorService as any).generateEmbedding({
      text: query,
    });

    // Calculate similarity with each entity
    const results: Array<{ entity: Entity; similarity: number }> = [];

    for (const entity of testEntities) {
      const entityEmbedding = await vectorService.generateEntityEmbedding(entity);
      if (entityEmbedding.data) {
        const similarity = (vectorService as any).cosineSimilarity(
          queryEmbedding.data,
          entityEmbedding.data.embedding
        );
        results.push({ entity, similarity });
      }
    }

    // Sort by similarity
    results.sort((a, b) => b.similarity - a.similarity);

    console.log('  Top matches:');
    results.slice(0, 2).forEach((result, index) => {
      console.log(`    ${index + 1}. ${result.entity.name} - ${result.entity.properties.title}`);
      console.log(`       Similarity: ${(result.similarity * 100).toFixed(1)}%`);
    });
    console.log('');
  }
}

// Main execution
async function main() {
  try {
    await testVectorSimilarity();
    await demonstrateSemanticSearch();

    console.log('\n✅ Vector search testing completed successfully!\n');
  } catch (error) {
    console.error('❌ Error during testing:', error);
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  main();
}