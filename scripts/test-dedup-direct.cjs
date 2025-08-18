#!/usr/bin/env electron

/**
 * Direct test script for deduplication using Electron environment
 * This runs in the Electron main process to access all services directly
 */

const path = require('path');
const fs = require('fs').promises;

// Set up environment
process.env.NODE_ENV = 'test';
process.env.ELECTRON_RUN_AS_NODE = '1';

// Register TypeScript support
require('ts-node').register({
  transpileOnly: true,
  compilerOptions: {
    module: 'commonjs',
    target: 'es2020',
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    moduleResolution: 'node',
    resolveJsonModule: true,
    skipLibCheck: true,
  },
});

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(message, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

function logSection(title) {
  console.log('\n' + '='.repeat(60));
  log(title, colors.bright + colors.cyan);
  console.log('='.repeat(60));
}

async function runTest() {
  try {
    logSection('Initializing Deduplication Test');
    
    // Load services (now they can be TypeScript files)
    const { DatabaseService } = require('../src/services/database/index.ts');
    const { SettingsService } = require('../src/services/SettingsService.ts');
    const { ContactService } = require('../src/services/ContactService.ts');
    const { ContactDeduplicationService } = require('../src/services/contact/ContactDeduplicationService.ts');
    const { VectorStoreService } = require('../src/services/VectorStoreService.ts');
    const { EmbeddingsService } = require('../src/services/EmbeddingsService.ts');
    const { ContactVectorDeduplicationService } = require('../src/services/contact/ContactVectorDeduplicationService.ts');
    
    // Initialize database
    log('Initializing database...', colors.cyan);
    const databaseService = new DatabaseService();
    await databaseService.initialize();
    
    // Initialize settings
    log('Initializing settings...', colors.cyan);
    const settingsService = new SettingsService(databaseService);
    await settingsService.initialize();
    
    // Initialize contact service
    log('Initializing contact service...', colors.cyan);
    const contactService = new ContactService(databaseService, settingsService);
    
    // Initialize embeddings service
    log('Initializing embeddings service...', colors.cyan);
    const embeddingsService = new EmbeddingsService();
    await embeddingsService.initialize();
    
    // Initialize vector store
    log('Initializing vector store...', colors.cyan);
    const vectorStoreService = new VectorStoreService();
    await vectorStoreService.initialize();
    
    // Initialize deduplication services
    log('Initializing deduplication services...', colors.cyan);
    const deduplicationService = new ContactDeduplicationService(
      databaseService,
      settingsService
    );
    
    const vectorDeduplicationService = new ContactVectorDeduplicationService(
      vectorStoreService,
      embeddingsService,
      deduplicationService
    );
    
    log('✓ All services initialized', colors.green);
    
    // Load test data
    logSection('Loading Test Data');
    const testDataPath = path.join(__dirname, '../tests/fixtures/deduplication-test-cases.json');
    const testData = JSON.parse(await fs.readFile(testDataPath, 'utf-8'));
    log(`✓ Loaded ${testData.testCases.length} test cases`, colors.green);
    
    // Create test contacts in database
    logSection('Creating Test Contacts');
    const createdContacts = [];
    
    for (const contact of testData.existingContacts) {
      try {
        const result = await contactService.create({
          first_name: contact.first_name,
          last_name: contact.last_name,
          email: contact.email,
          phone: contact.phone,
          company: contact.company,
          job_title: contact.job_title,
          linkedin: contact.linkedin,
        });
        
        if (result.success) {
          createdContacts.push(result.data);
          log(`  ✓ Created: ${contact.first_name} ${contact.last_name}`, colors.green);
          
          // Generate and store embedding
          const text = `${contact.first_name} ${contact.last_name} ${contact.email || ''} ${contact.company || ''}`.trim();
          const embedding = await embeddingsService.generateEmbedding(text);
          
          await vectorStoreService.addVector('contacts', {
            id: result.data.id,
            vector: embedding,
            metadata: {
              first_name: contact.first_name,
              last_name: contact.last_name,
              email: contact.email,
              company: contact.company,
            },
          });
        } else {
          log(`  ✗ Failed: ${contact.first_name} ${contact.last_name}: ${result.error}`, colors.red);
        }
      } catch (error) {
        log(`  ✗ Error creating contact: ${error.message}`, colors.red);
      }
    }
    
    log(`\n✓ Created ${createdContacts.length} contacts`, colors.green);
    
    // Run test cases
    logSection('Running Deduplication Tests');
    
    let passed = 0;
    let failed = 0;
    
    for (const testCase of testData.testCases.slice(0, 5)) { // Test first 5 cases
      log(`\nTest: ${testCase.name}`, colors.bright);
      log(`  Contact: ${testCase.contact.first_name} ${testCase.contact.last_name}`, colors.cyan);
      
      try {
        // Test vector-based deduplication
        const duplicates = await vectorDeduplicationService.findDuplicates(
          testCase.contact,
          70 // threshold
        );
        
        if (duplicates && duplicates.length > 0) {
          log(`  ✓ Found ${duplicates.length} duplicate(s):`, colors.green);
          duplicates.forEach(dup => {
            const confidence = dup.confidence || dup.similarity || 'N/A';
            log(`    - ${dup.first_name} ${dup.last_name} (${dup.email || 'no email'}): ${confidence}%`, colors.cyan);
          });
          passed++;
        } else if (testCase.expectedDuplicates.length === 0) {
          log(`  ✓ No duplicates found (as expected)`, colors.green);
          passed++;
        } else {
          log(`  ✗ No duplicates found (expected ${testCase.expectedDuplicates.length})`, colors.yellow);
          failed++;
        }
        
      } catch (error) {
        log(`  ✗ Error: ${error.message}`, colors.red);
        failed++;
      }
    }
    
    // Summary
    logSection('Test Summary');
    log(`Total: ${passed + failed}`, colors.bright);
    log(`Passed: ${passed}`, colors.green);
    log(`Failed: ${failed}`, failed > 0 ? colors.red : colors.green);
    
    // Clean up
    log('\nCleaning up...', colors.cyan);
    await databaseService.close();
    
    process.exit(failed > 0 ? 1 : 0);
    
  } catch (error) {
    log(`\nFatal error: ${error.message}`, colors.red);
    console.error(error.stack);
    process.exit(1);
  }
}

// Run the test
runTest();