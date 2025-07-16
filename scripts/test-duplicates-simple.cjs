#!/usr/bin/env node

/**
 * Simple duplicate detection test against existing database
 * This script directly tests the ContactIntelligenceService without Jest
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

console.log('🔍 Simple Duplicate Detection Test\n');

// Check if database exists
const dbPath = path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'database.db');
if (!fs.existsSync(dbPath)) {
  console.error('❌ Database not found at:', dbPath);
  console.log('💡 Run the PersonalFlow app first to create the database');
  process.exit(1);
}

const stats = fs.statSync(dbPath);
console.log('✅ Database found at:', dbPath);
console.log(`📊 Database size: ${Math.round(stats.size / 1024)} KB`);
console.log(`📅 Last modified: ${stats.mtime.toISOString()}\n`);

// Ensure we have the right Node.js modules
console.log('🔧 Ensuring correct native modules...');
try {
  execSync('npm run rebuild-node', { stdio: 'pipe' });
  console.log('✅ Native modules ready\n');
} catch (error) {
  console.warn('⚠️  Warning: Could not rebuild native modules, proceeding anyway...\n');
}

// Test script
const testScript = `
const path = require('path');
const os = require('os');

// Mock electron since we're running in Node.js
const electronMock = {
  app: {
    getPath: (name) => {
      if (name === 'userData') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'personalflow');
      }
      return '';
    }
  }
};

// Set up the mock before importing services
require.cache[require.resolve('electron')] = {
  exports: electronMock
};

async function testDuplicateDetection() {
  try {
    console.log('🚀 Starting duplicate detection test...');
    
    // Import services
    const DatabaseService = require('../dist-electron/main/index.cjs').DatabaseService || 
                          require('../src/services/DatabaseService.ts').default;
    const ContactService = require('../dist-electron/main/index.cjs').ContactService || 
                         require('../src/services/ContactService.ts').default;
    const ContactIntelligenceService = require('../dist-electron/main/index.cjs').ContactIntelligenceService || 
                                     require('../src/services/ContactIntelligenceService.ts').default;
    
    console.log('✅ Services imported');
    
    // Initialize services
    console.log('🔧 Initializing database service...');
    const databaseService = await DatabaseService.getInstance();
    console.log('✅ Database service initialized');
    
    console.log('🔧 Initializing contact service...');
    const contactService = new ContactService(databaseService);
    await contactService.initialize();
    console.log('✅ Contact service initialized');
    
    console.log('🔧 Initializing intelligence service...');
    const intelligenceService = new ContactIntelligenceService(databaseService, contactService);
    console.log('✅ Intelligence service initialized\\n');
    
    // Get contacts
    console.log('📋 Fetching contacts from database...');
    const contactsResult = await contactService.getAll();
    
    if (!contactsResult.success || !contactsResult.data) {
      console.log('ℹ️ No contacts found or error occurred');
      return;
    }
    
    const contacts = contactsResult.data;
    console.log(\`📊 Found \${contacts.length} contacts in database\`);
    
    if (contacts.length === 0) {
      console.log('ℹ️ Database is empty - add some contacts first');
      return;
    }
    
    // Show sample contacts
    console.log('\\n📝 Sample contacts:');
    contacts.slice(0, 5).forEach((contact, index) => {
      console.log(\`  \${index + 1}. \${contact.first_name} \${contact.last_name} (\${contact.email || 'no email'})\`);
    });
    
    // Run duplicate detection
    console.log('\\n🔍 Running duplicate detection...');
    const startTime = Date.now();
    const duplicates = await intelligenceService.findDuplicates();
    const endTime = Date.now();
    
    console.log(\`⏱️ Duplicate detection completed in \${endTime - startTime}ms\`);
    console.log(\`🔍 Found \${duplicates.length} potential duplicate pairs\\n\`);
    
    // Show results
    if (duplicates.length > 0) {
      console.log('📋 Duplicate pairs found:');
      duplicates.forEach((duplicate, index) => {
        console.log(\`\\n  Duplicate \${index + 1}:\`);
        console.log(\`    ID: \${duplicate.id}\`);
        console.log(\`    Name: \${duplicate.name}\`);
        console.log(\`    Confidence: \${duplicate.confidence}%\`);
        console.log(\`    Conflicts: \${duplicate.conflictFields.join(', ') || 'None'}\`);
        
        if (duplicate.mergePreview) {
          const { primaryContact, duplicateContact } = duplicate.mergePreview;
          console.log(\`    Primary: \${primaryContact.first_name} \${primaryContact.last_name} (\${primaryContact.email || 'no email'})\`);
          console.log(\`    Duplicate: \${duplicateContact.first_name} \${duplicateContact.last_name} (\${duplicateContact.email || 'no email'})\`);
        }
      });
    } else {
      console.log('ℹ️ No duplicates found - your contacts are well-maintained! 🎉');
    }
    
    // Performance analysis
    const contactPairs = (contacts.length * (contacts.length - 1)) / 2;
    console.log(\`\\n📈 Performance Results:\`);
    console.log(\`  Total contacts: \${contacts.length}\`);
    console.log(\`  Potential pairs: \${contactPairs}\`);
    console.log(\`  Duration: \${endTime - startTime}ms\`);
    if (contactPairs > 0 && (endTime - startTime) > 0) {
      console.log(\`  Rate: \${Math.round(contactPairs / ((endTime - startTime) / 1000))} pairs/second\`);
    }
    
    console.log('\\n✅ Duplicate detection test completed successfully!');
    
  } catch (error) {
    console.error('❌ Error during test:', error.message);
    console.error('Stack:', error.stack);
    process.exit(1);
  }
}

testDuplicateDetection();
`;

console.log('🧪 Running duplicate detection test...\n');

// Write and execute the test
const testFile = path.join(__dirname, 'temp-duplicate-test.cjs');
fs.writeFileSync(testFile, testScript);

try {
  execSync(`node "${testFile}"`, { 
    stdio: 'inherit',
    cwd: path.join(__dirname, '..')
  });
} finally {
  // Cleanup
  if (fs.existsSync(testFile)) {
    fs.unlinkSync(testFile);
  }
}

console.log('\n🎉 Simple duplicate detection test completed!');