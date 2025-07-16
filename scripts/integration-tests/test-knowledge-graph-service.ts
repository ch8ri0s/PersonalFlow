/**
 * Test script for KnowledgeGraphService
 * 
 * This script demonstrates the KnowledgeGraphService functionality
 * Note: This test requires the app to be running to use the database connection
 */

async function testKnowledgeGraphService() {
  console.log('🧠 Testing KnowledgeGraphService via IPC...\n');
  
  try {
    console.log('⚠️ This test requires the PersonalFlow app to be running');
    console.log('Please start the app first, then the IPC handlers will be available.');
    console.log('');
    console.log('To test the KnowledgeGraphService:');
    console.log('1. Start the PersonalFlow app');
    console.log('2. Open the DevTools console in the app');
    console.log('3. Run the following JavaScript code:');
    console.log('');
    console.log('```javascript');
    console.log('// Test Knowledge Graph Service via IPC');
    console.log('async function testKG() {');
    console.log('  try {');
    console.log('    // Test 1: Create entities');
    console.log('    console.log("📝 Creating entities...");');
    console.log('    ');
    console.log('    const johnResult = await window.electronAPI.knowledgeGraph.createEntity({');
    console.log('      name: "John Doe",');
    console.log('      type: "person",');
    console.log('      metadata: { department: "Engineering" }');
    console.log('    });');
    console.log('    ');
    console.log('    const acmeResult = await window.electronAPI.knowledgeGraph.createEntity({');
    console.log('      name: "Acme Corp",');
    console.log('      type: "company",');
    console.log('      metadata: { industry: "Technology" }');
    console.log('    });');
    console.log('    ');
    console.log('    if (johnResult.success && acmeResult.success) {');
    console.log('      console.log(`✅ Created entities: ${johnResult.data.name}, ${acmeResult.data.name}`);');
    console.log('    }');
    console.log('    ');
    console.log('    // Test 2: Add observations');
    console.log('    console.log("📊 Adding observations...");');
    console.log('    ');
    console.log('    const obsResult = await window.electronAPI.knowledgeGraph.addObservation({');
    console.log('      entity_id: johnResult.data.id,');
    console.log('      content: "john.doe@acme.com",');
    console.log('      observation_type: "identity",');
    console.log('      category: "email",');
    console.log('      confidence_score: 1.0');
    console.log('    });');
    console.log('    ');
    console.log('    // Test 3: Create relationship');
    console.log('    console.log("🔗 Creating relationship...");');
    console.log('    ');
    console.log('    const relationResult = await window.electronAPI.knowledgeGraph.createRelation({');
    console.log('      from_entity_id: johnResult.data.id,');
    console.log('      to_entity_id: acmeResult.data.id,');
    console.log('      relation_type: "employee_of",');
    console.log('      strength: 0.9,');
    console.log('      confidence_score: 1.0,');
    console.log('      metadata: { role: "Software Engineer" }');
    console.log('    });');
    console.log('    ');
    console.log('    // Test 4: Get statistics');
    console.log('    console.log("📈 Getting statistics...");');
    console.log('    ');
    console.log('    const statsResult = await window.electronAPI.knowledgeGraph.getEntityStats();');
    console.log('    ');
    console.log('    if (statsResult.success) {');
    console.log('      console.log("✅ Knowledge Graph Statistics:", statsResult.data);');
    console.log('    }');
    console.log('    ');
    console.log('    console.log("🎉 All tests completed successfully!");');
    console.log('    ');
    console.log('  } catch (error) {');
    console.log('    console.error("❌ Test failed:", error);');
    console.log('  }');
    console.log('}');
    console.log('');
    console.log('// Run the test');
    console.log('testKG();');
    console.log('```');
    console.log('');
    console.log('This will test the KnowledgeGraphService through the IPC layer,');
    console.log('which is how it will actually be used in the application.');

  } catch (error) {
    console.error('❌ Test setup failed:', error);
  }
}

// Add this to package.json scripts: "test:knowledge-graph": "npx tsx test-knowledge-graph-service.ts"
console.log('💡 Alternative: Add this to your package.json scripts:');
console.log('"test:knowledge-graph": "npx tsx test-knowledge-graph-service.ts"');
console.log('');

// Use a simpler check for running as main module
if (process.argv[1]?.includes('test-knowledge-graph-service')) {
  testKnowledgeGraphService();
}
