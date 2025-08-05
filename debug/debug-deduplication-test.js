#!/usr/bin/env node

/**
 * Debug script to test contact deduplication logic
 */

const path = require('path');
const { app } = require('electron');

// Mock Electron app for testing
if (!app) {
  global.app = {
    getPath: (name) => {
      if (name === 'userData') return path.join(__dirname, '../temp');
      return path.join(__dirname, '../temp');
    }
  };
}

async function testDeduplication() {
  try {
    console.log('🧪 Testing Contact Deduplication Logic...\n');

    // Import required modules
    const { DatabaseService } = require('../src/services/database');
    const { ContactService } = require('../src/services/ContactService');
    const { ContactSearchService } = require('../src/services/contact/ContactSearchService');
    const { ContactDeduplicationService } = require('../src/services/contact/ContactDeduplicationService');
    const { PromptManager } = require('../src/services/PromptManager');
    const AIService = require('../src/services/AIService').default;

    // Initialize services
    const db = new DatabaseService();
    await db.initialize();

    const contactService = new ContactService(db);
    await contactService.initialize();

    const searchService = new ContactSearchService(db);
    const promptManager = new PromptManager();
    const aiService = new AIService();
    
    const deduplicationService = new ContactDeduplicationService(
      promptManager,
      aiService,
      contactService
    );

    console.log('✅ Services initialized\n');

    // Test data - similar to what's being submitted
    const testContactData = {
      firstName: 'Roger',
      lastName: 'Fedrer',
      emails: [{ id: 'email-0', value: '', isPrimary: true }],
      phones: [{ id: 'phone-0', value: '', isPrimary: true }],
      company: '',
      jobTitle: ''
    };

    console.log('📝 Test contact data:', JSON.stringify(testContactData, null, 2));

    // Test 1: Check what contacts exist in the database
    console.log('\n🔍 Step 1: Checking existing contacts...');
    const allContacts = await contactService.getAll();
    console.log(`Found ${allContacts.length} total contacts in database`);
    
    allContacts.forEach((contact, index) => {
      console.log(`  ${index + 1}. ${contact.first_name} ${contact.last_name} (ID: ${contact.id})`);
    });

    // Test 2: Test search functionality
    console.log('\n🔍 Step 2: Testing search functionality...');
    
    const searchTerms = ['Roger', 'Fedrer', 'Federer'];
    
    for (const term of searchTerms) {
      console.log(`\nSearching for: "${term}"`);
      const searchResults = await searchService.search(term);
      console.log(`  Found ${searchResults.length} results:`);
      
      searchResults.forEach((contact, index) => {
        console.log(`    ${index + 1}. ${contact.first_name} ${contact.last_name} (ID: ${contact.id})`);
      });
    }

    // Test 3: Test the getRelevantExistingContacts method directly
    console.log('\n🔍 Step 3: Testing getRelevantExistingContacts method...');
    
    // Access the private method for testing
    const getRelevantExistingContacts = deduplicationService.getRelevantExistingContacts.bind(deduplicationService);
    const existingContacts = await getRelevantExistingContacts(testContactData);
    
    console.log(`Found ${existingContacts.length} relevant existing contacts:`);
    existingContacts.forEach((contact, index) => {
      console.log(`  ${index + 1}. ${contact.first_name} ${contact.last_name} (ID: ${contact.id})`);
    });

    // Test 4: Test full deduplication check
    console.log('\n🔍 Step 4: Testing full deduplication check...');
    
    const duplicateCheck = await deduplicationService.checkForDuplicates(testContactData);
    
    console.log('Deduplication result:', JSON.stringify(duplicateCheck, null, 2));

    console.log('\n✅ Deduplication test completed');

  } catch (error) {
    console.error('❌ Error during deduplication test:', error);
  }
}

testDeduplication(); 