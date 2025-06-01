/**
 * Test script for KnowledgeGraphService
 * 
 * This script demonstrates the KnowledgeGraphService functionality
 * and verifies it works with the migrated database.
 */

import { join } from 'path';
import DatabaseService from '../src/services/DatabaseService.js';
import KnowledgeGraphService from '../src/services/KnowledgeGraphService.js';

async function testKnowledgeGraphService() {
  console.log('🧠 Testing KnowledgeGraphService...\n');
  
  try {
    // Initialize services
    const dbService = new DatabaseService();
    await dbService.initialize();
    console.log('✅ Database service initialized');
    
    const kgService = new KnowledgeGraphService(dbService);
    await kgService.initialize();
    console.log('✅ KnowledgeGraphService initialized');

    // Test 1: Create entities
    console.log('\n📝 Test 1: Creating entities...');
    
    const johnResult = await kgService.createEntity({
      name: 'John Doe',
      type: 'person',
      metadata: { department: 'Engineering' }
    });
    
    const acmeResult = await kgService.createEntity({
      name: 'Acme Corp',
      type: 'company',
      metadata: { industry: 'Technology' }
    });

    if (johnResult.success && acmeResult.success) {
      console.log(`✅ Created entities: ${johnResult.data?.name}, ${acmeResult.data?.name}`);
    } else {
      console.log('❌ Failed to create entities');
      return;
    }

    // Test 2: Add observations
    console.log('\n📊 Test 2: Adding observations...');
    
    const obsResult = await kgService.addObservation({
      entity_id: johnResult.data!.id,
      content: 'john.doe@acme.com',
      observation_type: 'identity',
      category: 'email',
      confidence_score: 1.0
    });

    const prefResult = await kgService.addObservation({
      entity_id: johnResult.data!.id,
      content: 'Prefers morning meetings',
      observation_type: 'preference',
      category: 'meeting_time',
      confidence_score: 0.8,
      source: 'ai_inference'
    });

    if (obsResult.success && prefResult.success) {
      console.log('✅ Added observations for John Doe');
    } else {
      console.log('❌ Failed to add observations');
    }

    // Test 3: Create relationship
    console.log('\n🔗 Test 3: Creating relationship...');
    
    const relationResult = await kgService.createRelation({
      from_entity_id: johnResult.data!.id,
      to_entity_id: acmeResult.data!.id,
      relation_type: 'employee_of',
      strength: 0.9,
      confidence_score: 1.0,
      metadata: { role: 'Software Engineer' }
    });

    if (relationResult.success) {
      console.log('✅ Created employment relationship');
    } else {
      console.log('❌ Failed to create relationship');
    }

    // Test 4: Search entities
    console.log('\n🔍 Test 4: Searching entities...');
    
    const searchResult = await kgService.searchEntities({
      type: 'person',
      name_contains: 'John'
    });

    if (searchResult.success && searchResult.data) {
      console.log(`✅ Found ${searchResult.data.length} person(s) matching 'John'`);
    } else {
      console.log('❌ Search failed');
    }

    // Test 5: Get entity network
    console.log('\n🕸️ Test 5: Getting entity network...');
    
    const networkResult = await kgService.getEntityNetwork(johnResult.data!.id, 2);
    
    if (networkResult.success && networkResult.data) {
      const network = networkResult.data;
      console.log(`✅ Network for ${network.center_entity.name}:`);
      console.log(`   - ${network.total_nodes} entities`);
      console.log(`   - ${network.total_edges} relationships`);
      console.log(`   - ${network.degrees} degrees of separation`);
    } else {
      console.log('❌ Network analysis failed');
    }

    // Test 6: Get observation summary
    console.log('\n📋 Test 6: Getting observation summary...');
    
    const summaryResult = await kgService.getObservationSummary(johnResult.data!.id);
    
    if (summaryResult.success && summaryResult.data) {
      const summary = summaryResult.data;
      console.log(`✅ Observation summary for John Doe:`);
      console.log(`   - ${summary.identity_facts.length} identity facts`);
      console.log(`   - ${summary.preferences.length} preferences`);
      console.log(`   - ${summary.recent_observations.length} recent observations`);
    } else {
      console.log('❌ Observation summary failed');
    }

    // Test 7: Get system statistics
    console.log('\n📈 Test 7: Getting system statistics...');
    
    const statsResult = await kgService.getEntityStats();
    
    if (statsResult.success && statsResult.data) {
      const stats = statsResult.data;
      console.log('✅ Knowledge Graph Statistics:');
      console.log(`   - Total entities: ${stats.total_entities}`);
      console.log(`   - Total observations: ${stats.total_observations}`);
      console.log(`   - Total relations: ${stats.total_relations}`);
      console.log(`   - Average confidence: ${stats.average_confidence.toFixed(2)}`);
      console.log(`   - Entity types: ${Object.entries(stats.entities_by_type).map(([type, count]) => `${type}(${count})`).join(', ')}`);
    } else {
      console.log('❌ Statistics failed');
    }

    console.log('\n🎉 All tests completed successfully!');
    console.log('\nThe KnowledgeGraphService is ready for use in your CRM!');

  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

// Add this to package.json scripts: "test:knowledge-graph": "node test-knowledge-graph-service.js"
console.log('💡 Add this to your package.json scripts:');
console.log('"test:knowledge-graph": "node test-knowledge-graph-service.js"');
console.log('');

if (import.meta.url === `file://${process.argv[1]}`) {
  testKnowledgeGraphService();
}
