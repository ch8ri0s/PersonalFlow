#!/usr/bin/env node

/**
 * Manual test script for company extraction functionality
 * Tests the complete flow from database to service execution
 */

const path = require('path');
const os = require('os');
const fs = require('fs');

// Setup paths - try multiple possible locations
const possiblePaths = [
  // Dev database in Application Support
  path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'database-dev.db'),
  // Production database
  path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'database.db'),
  // Production path with different name
  path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'personalflow.db'),
  // Dev path (local project)
  path.join(__dirname, '..', 'dev.db'),
  path.join(__dirname, '..', 'personalflow.db'),
  path.join(__dirname, '..', 'data', 'personalflow.db'),
  // Test data path
  path.join(__dirname, '..', 'test-data', 'personalflow.db')
];

// Find the first existing database
let dbPath = null;
for (const testPath of possiblePaths) {
  if (fs.existsSync(testPath)) {
    dbPath = testPath;
    break;
  }
}

if (!dbPath) {
  // If no database found, use the production path by default
  dbPath = possiblePaths[0];
}

console.log('🔍 Testing Company Extraction Functionality');
console.log('==========================================');
console.log(`📁 Database path: ${dbPath}`);

// Check if database exists
if (!fs.existsSync(dbPath)) {
  console.error('❌ Database file not found!');
  process.exit(1);
}

// Import required services
const DatabaseService = require('../src/services/database').default;
const { CompanyIntelligenceCoordinator } = require('../src/services/company/CompanyIntelligenceCoordinator');
const { CompanyEnrichmentQueue } = require('../src/services/company/CompanyEnrichmentQueue');
const { ContactService } = require('../src/services/ContactService');

async function testCompanyExtraction() {
  let db;
  let coordinator;
  let enrichmentQueue;
  let contactService;

  try {
    // 1. Initialize database
    console.log('\n1️⃣ Initializing database connection...');
    db = new DatabaseService({ filePath: dbPath });
    await db.initialize();
    console.log('✅ Database connected successfully');

    // 2. Initialize services
    console.log('\n2️⃣ Initializing services...');

    contactService = new ContactService(db);
    console.log('✅ ContactService initialized');

    coordinator = new CompanyIntelligenceCoordinator(db);
    await coordinator.initialize();
    console.log('✅ CompanyIntelligenceCoordinator initialized');

    enrichmentQueue = new CompanyEnrichmentQueue(db);
    await enrichmentQueue.initialize();
    console.log('✅ CompanyEnrichmentQueue initialized');

    // 3. Get some contacts with email addresses
    console.log('\n3️⃣ Fetching contacts from database...');
    const contactsResult = await db.dbAll(`
      SELECT id, first_name, last_name, email
      FROM contacts
      WHERE email IS NOT NULL AND email != ''
      LIMIT 5
    `);

    if (!contactsResult || contactsResult.length === 0) {
      console.log('⚠️ No contacts with email addresses found in database');

      // Try to get any contacts
      const allContacts = await db.dbAll('SELECT COUNT(*) as count FROM contacts');
      console.log(`📊 Total contacts in database: ${allContacts[0].count}`);
      return;
    }

    console.log(`✅ Found ${contactsResult.length} contacts with email addresses:`);
    contactsResult.forEach(contact => {
      console.log(`   - ${contact.first_name} ${contact.last_name}: ${contact.email}`);
    });

    // 4. Extract contact IDs
    const contactIds = contactsResult.map(c => c.id);
    console.log(`\n4️⃣ Contact IDs to process: ${contactIds.join(', ')}`);

    // 5. Test company extraction
    console.log('\n5️⃣ Testing company extraction from contacts...');

    // Try direct extraction service method
    const extractionResult = await enrichmentQueue.enqueueCompanyExtraction(contactIds, {
      priority: 5,
      batchSize: 10,
      callbackChannel: 'test-extraction'
    });

    if (extractionResult.success) {
      console.log(`✅ Company extraction job enqueued successfully!`);
      console.log(`   Job ID: ${extractionResult.data}`);

      // Monitor job progress
      console.log('\n6️⃣ Monitoring job progress...');
      let attempts = 0;
      const maxAttempts = 10;

      const checkProgress = async () => {
        const statusResult = await enrichmentQueue.getJobStatus(extractionResult.data);
        if (statusResult.success && statusResult.data) {
          const status = statusResult.data;
          console.log(`   Status: ${status.status} | Progress: ${status.progress?.percentage || 0}%`);

          if (status.status === 'completed' || status.status === 'failed') {
            console.log(`\n✅ Job ${status.status}!`);
            if (status.summary) {
              console.log(`   Summary: ${JSON.stringify(status.summary, null, 2)}`);
            }
            return true;
          }
        }
        return false;
      };

      while (attempts < maxAttempts) {
        const isComplete = await checkProgress();
        if (isComplete) break;

        // Wait 2 seconds before checking again
        await new Promise(resolve => setTimeout(resolve, 2000));
        attempts++;
      }

      if (attempts === maxAttempts) {
        console.log('⚠️ Job did not complete within timeout period');
      }
    } else {
      console.error(`❌ Failed to enqueue extraction: ${extractionResult.error}`);
    }

    // 7. Check for extracted companies
    console.log('\n7️⃣ Checking for companies in database...');
    const companies = await db.dbAll(`
      SELECT e.id, e.name, ep.property_value as domain
      FROM entities e
      LEFT JOIN entity_properties ep ON e.id = ep.entity_id AND ep.property_key = 'domain'
      WHERE e.type = 'company'
      LIMIT 10
    `);

    if (companies && companies.length > 0) {
      console.log(`✅ Found ${companies.length} companies:`);
      companies.forEach(company => {
        console.log(`   - ${company.name} (${company.domain || 'no domain'})`);
      });
    } else {
      console.log('⚠️ No companies found in database');
    }

    // 8. Test the coordinator's extraction method
    console.log('\n8️⃣ Testing coordinator extraction for individual contact...');
    if (contactsResult.length > 0) {
      const testContact = contactsResult[0];
      const coordinatorResult = await coordinator.processContactForCompanyExtraction(
        testContact.id,
        testContact.email
      );

      if (coordinatorResult.success) {
        console.log('✅ Coordinator extraction successful!');
        if (coordinatorResult.data) {
          console.log(`   Company ID: ${coordinatorResult.data.companyId}`);
          console.log(`   Is new company: ${coordinatorResult.data.isNewCompany}`);
        }
      } else {
        console.log(`⚠️ Coordinator extraction returned: ${coordinatorResult.error}`);
      }
    }

  } catch (error) {
    console.error('❌ Test failed:', error);
    console.error('Stack trace:', error.stack);
  } finally {
    // Cleanup
    console.log('\n🧹 Cleaning up...');

    if (coordinator) {
      await coordinator.shutdown();
      console.log('✅ Coordinator shutdown');
    }

    if (enrichmentQueue) {
      await enrichmentQueue.shutdown();
      console.log('✅ EnrichmentQueue shutdown');
    }

    if (db) {
      await db.shutdown();
      console.log('✅ Database connection closed');
    }

    console.log('\n✨ Test complete!');
  }
}

// Run the test
testCompanyExtraction().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});