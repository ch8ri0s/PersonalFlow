#!/usr/bin/env node

/**
 * Standalone test script for validating deduplication backend
 * Can be run directly without the UI to test vector-based duplicate detection
 */

const path = require('path');
const fs = require('fs').promises;
const { spawn } = require('child_process');

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
};

class DeduplicationTester {
  constructor() {
    this.testResults = [];
    this.stats = {
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
    };
  }

  log(message, color = colors.reset) {
    console.log(`${color}${message}${colors.reset}`);
  }

  logSection(title) {
    console.log('\n' + '='.repeat(60));
    this.log(title, colors.bright + colors.cyan);
    console.log('='.repeat(60));
  }

  async loadTestCases() {
    try {
      const testFilePath = path.join(__dirname, '../tests/fixtures/deduplication-test-cases.json');
      const content = await fs.readFile(testFilePath, 'utf-8');
      return JSON.parse(content);
    } catch (error) {
      this.log(`Error loading test cases: ${error.message}`, colors.red);
      throw error;
    }
  }

  async initializeDatabase() {
    this.logSection('Initializing Test Database');
    
    // Create a temporary test database
    const testDbPath = path.join(__dirname, '../test-dedup.db');
    
    try {
      // Remove existing test database if it exists
      await fs.unlink(testDbPath).catch(() => {});
      
      this.log('✓ Test database prepared', colors.green);
      return testDbPath;
    } catch (error) {
      this.log(`✗ Failed to initialize database: ${error.message}`, colors.red);
      throw error;
    }
  }

  async setupServices() {
    this.logSection('Setting Up Services');
    
    try {
      // Dynamic import for ES modules
      const { DatabaseService } = await import('../src/services/DatabaseService.js');
      const { SettingsService } = await import('../src/services/SettingsService.js');
      const { ContactService } = await import('../src/services/ContactService.js');
      const { ContactDeduplicationService } = await import('../src/services/contact/ContactDeduplicationService.js');
      const { ContactVectorDeduplicationService } = await import('../src/services/contact/ContactVectorDeduplicationService.js');
      const { VectorStoreService } = await import('../src/services/VectorStoreService.js');
      const { EmbeddingsService } = await import('../src/services/EmbeddingsService.js');
      
      // Initialize services
      const databaseService = new DatabaseService();
      await databaseService.initialize();
      
      const settingsService = new SettingsService(databaseService);
      await settingsService.initialize();
      
      const contactService = new ContactService(databaseService, settingsService);
      
      const embeddingsService = new EmbeddingsService();
      await embeddingsService.initialize();
      
      const vectorStoreService = new VectorStoreService();
      await vectorStoreService.initialize();
      
      const deduplicationService = new ContactDeduplicationService(
        databaseService,
        settingsService
      );
      
      const vectorDeduplicationService = new ContactVectorDeduplicationService(
        vectorStoreService,
        embeddingsService,
        deduplicationService
      );
      
      this.services = {
        database: databaseService,
        settings: settingsService,
        contact: contactService,
        deduplication: deduplicationService,
        vectorDeduplication: vectorDeduplicationService,
        embeddings: embeddingsService,
        vectorStore: vectorStoreService,
      };
      
      this.log('✓ All services initialized', colors.green);
      return this.services;
    } catch (error) {
      this.log(`✗ Failed to setup services: ${error.message}`, colors.red);
      throw error;
    }
  }

  async populateDatabase(existingContacts) {
    this.logSection('Populating Database with Test Contacts');
    
    try {
      for (const contact of existingContacts) {
        const result = await this.services.contact.create(contact);
        if (result.success) {
          this.log(`  ✓ Added: ${contact.first_name} ${contact.last_name}`, colors.green);
          
          // Generate and store embedding
          const text = `${contact.first_name} ${contact.last_name} ${contact.email || ''} ${contact.company || ''}`.trim();
          const embedding = await this.services.embeddings.generateEmbedding(text);
          
          await this.services.vectorStore.addVector('contacts', {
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
          this.log(`  ✗ Failed to add: ${contact.first_name} ${contact.last_name}`, colors.red);
        }
      }
      
      this.log(`\n✓ Added ${existingContacts.length} contacts to database`, colors.green);
    } catch (error) {
      this.log(`✗ Failed to populate database: ${error.message}`, colors.red);
      throw error;
    }
  }

  async runTestCase(testCase, method = 'vector') {
    const { name, contact, expectedDuplicates } = testCase;
    
    this.log(`\nTest: ${name}`, colors.bright);
    this.log(`  Method: ${method}`, colors.cyan);
    this.log(`  Testing: ${contact.first_name} ${contact.last_name} (${contact.email || 'no email'})`, colors.cyan);
    
    try {
      let duplicates;
      
      if (method === 'vector') {
        duplicates = await this.services.vectorDeduplication.findDuplicates(contact, 70);
      } else {
        duplicates = await this.services.deduplication.findDuplicates(contact, {
          confidenceThreshold: 70,
        });
      }
      
      // Check if the expected duplicates were found
      const expectedIds = expectedDuplicates.map(d => d.id);
      const foundIds = duplicates.map(d => d.id);
      
      const success = this.compareResults(expectedIds, foundIds);
      
      if (success) {
        this.log(`  ✓ PASSED - Found ${duplicates.length} duplicate(s)`, colors.green);
        this.stats.passed++;
      } else {
        this.log(`  ✗ FAILED`, colors.red);
        this.log(`    Expected IDs: ${expectedIds.join(', ') || 'none'}`, colors.yellow);
        this.log(`    Found IDs: ${foundIds.join(', ') || 'none'}`, colors.yellow);
        this.stats.failed++;
      }
      
      // Show confidence scores
      if (duplicates.length > 0) {
        this.log('  Duplicates found:', colors.cyan);
        duplicates.forEach(dup => {
          const confidence = dup.confidence || dup.similarity || 'N/A';
          this.log(`    - ${dup.first_name} ${dup.last_name}: ${confidence}%`, colors.cyan);
        });
      }
      
      this.testResults.push({
        name,
        method,
        success,
        expected: expectedIds,
        found: foundIds,
        duplicates,
      });
      
      this.stats.total++;
      
    } catch (error) {
      this.log(`  ✗ ERROR: ${error.message}`, colors.red);
      this.stats.failed++;
      this.stats.total++;
      
      this.testResults.push({
        name,
        method,
        success: false,
        error: error.message,
      });
    }
  }

  compareResults(expected, found) {
    if (expected.length !== found.length) return false;
    return expected.every(id => found.includes(id));
  }

  async runAllTests() {
    try {
      // Load test cases
      const testData = await this.loadTestCases();
      
      // Initialize database
      await this.initializeDatabase();
      
      // Setup services
      await this.setupServices();
      
      // Populate database with existing contacts
      await this.populateDatabase(testData.existingContacts);
      
      // Run tests with vector method
      this.logSection('Running Vector-Based Deduplication Tests');
      for (const testCase of testData.testCases) {
        await this.runTestCase(testCase, 'vector');
      }
      
      // Run tests with LLM method (if available)
      if (process.env.ENABLE_LLM_TESTS === 'true') {
        this.logSection('Running LLM-Based Deduplication Tests');
        for (const testCase of testData.testCases) {
          await this.runTestCase(testCase, 'llm');
        }
      }
      
      // Print summary
      this.printSummary();
      
    } catch (error) {
      this.log(`\nFatal error: ${error.message}`, colors.red);
      console.error(error);
      process.exit(1);
    }
  }

  printSummary() {
    this.logSection('Test Summary');
    
    const passRate = ((this.stats.passed / this.stats.total) * 100).toFixed(1);
    const color = this.stats.failed === 0 ? colors.green : colors.yellow;
    
    this.log(`Total Tests: ${this.stats.total}`, colors.bright);
    this.log(`Passed: ${this.stats.passed}`, colors.green);
    this.log(`Failed: ${this.stats.failed}`, this.stats.failed > 0 ? colors.red : colors.green);
    this.log(`Pass Rate: ${passRate}%`, color);
    
    if (this.stats.failed > 0) {
      this.log('\nFailed Tests:', colors.red);
      this.testResults
        .filter(r => !r.success)
        .forEach(r => {
          this.log(`  - ${r.name}`, colors.red);
          if (r.error) {
            this.log(`    Error: ${r.error}`, colors.yellow);
          }
        });
    }
    
    // Save detailed results to file
    this.saveResults();
  }

  async saveResults() {
    const resultsPath = path.join(__dirname, '../test-results-deduplication.json');
    const results = {
      timestamp: new Date().toISOString(),
      stats: this.stats,
      results: this.testResults,
    };
    
    try {
      await fs.writeFile(resultsPath, JSON.stringify(results, null, 2));
      this.log(`\nDetailed results saved to: ${resultsPath}`, colors.cyan);
    } catch (error) {
      this.log(`Failed to save results: ${error.message}`, colors.red);
    }
  }

  async testSingleContact(contactJson) {
    try {
      const contact = JSON.parse(contactJson);
      
      await this.initializeDatabase();
      await this.setupServices();
      
      this.logSection('Testing Single Contact');
      this.log(`Contact: ${contact.first_name} ${contact.last_name}`, colors.cyan);
      
      // Load existing contacts and populate database
      const testData = await this.loadTestCases();
      await this.populateDatabase(testData.existingContacts);
      
      // Find duplicates using vector method
      const vectorDuplicates = await this.services.vectorDeduplication.findDuplicates(contact, 70);
      
      this.log('\nVector-based duplicates:', colors.bright);
      if (vectorDuplicates.length === 0) {
        this.log('  No duplicates found', colors.yellow);
      } else {
        vectorDuplicates.forEach(dup => {
          const confidence = dup.confidence || dup.similarity || 'N/A';
          this.log(`  - ${dup.first_name} ${dup.last_name} (${dup.email}): ${confidence}%`, colors.green);
        });
      }
      
    } catch (error) {
      this.log(`Error: ${error.message}`, colors.red);
      process.exit(1);
    }
  }
}

// Main execution
async function main() {
  const tester = new DeduplicationTester();
  
  const args = process.argv.slice(2);
  
  if (args[0] === '--contact') {
    // Test a single contact passed as JSON
    const contactJson = args[1];
    if (!contactJson) {
      tester.log('Usage: npm run test:dedup -- --contact \'{"first_name":"John","last_name":"Doe","email":"john@example.com"}\'', colors.yellow);
      process.exit(1);
    }
    await tester.testSingleContact(contactJson);
  } else {
    // Run all test cases
    await tester.runAllTests();
  }
}

// Run with proper error handling
main().catch(error => {
  console.error('Unhandled error:', error);
  process.exit(1);
});