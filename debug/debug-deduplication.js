#!/usr/bin/env node

/**
 * Debug script to test contact deduplication functionality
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
    console.log('🧪 Testing Contact Deduplication System...\n');

    // Import required modules
    const { PromptManager } = require('../src/services/PromptManager');
    const AIService = require('../src/services/AIService').default;
    const { ContactDeduplicationService } = require('../src/services/contact/ContactDeduplicationService');
    const { ContactService } = require('../src/services/ContactService');
    const { DatabaseService } = require('../src/services/database');
    const { SettingsService } = require('../src/services/SettingsService');

    console.log('📦 Initializing services...');

    // Initialize database
    const db = new DatabaseService();
    await db.initialize();

    // Initialize settings
    const settings = new SettingsService(db);
    await settings.initialize();

    // Initialize prompt manager
    const promptManager = new PromptManager();
    await promptManager.initialize();

    // Initialize AI service
    const aiService = new AIService(settings, null);
    await aiService.initialize();

    // Initialize contact service
    const contactService = new ContactService(db);
    await contactService.initialize();

    // Initialize deduplication service
    const deduplicationService = new ContactDeduplicationService(
      promptManager,
      aiService,
      contactService
    );
    await deduplicationService.initialize();

    console.log('✅ Services initialized successfully\n');

    // Test data
    const testContact = {
      firstName: 'Roger',
      lastName: 'Federer',
      emails: [{ value: 'theboss@aol.com', label: 'Personal' }],
      phones: [{ value: '', label: 'Mobile' }],
      company: 'A',
      jobTitle: ''
    };

    console.log('🔍 Testing deduplication with contact:', testContact);

    // Test deduplication
    const result = await deduplicationService.checkForDuplicates(testContact);

    console.log('\n📊 Deduplication Result:');
    console.log('Has Duplicates:', result.hasDuplicates);
    console.log('Confidence:', result.confidence);
    console.log('Possible Duplicates:', result.possibleDuplicates.length);
    console.log('Reasoning:', result.reasoning);

    if (result.possibleDuplicates.length > 0) {
      console.log('\n🎯 Found Duplicates:');
      result.possibleDuplicates.forEach((dup, index) => {
        console.log(`${index + 1}. ${dup.name} (${dup.confidence}% confidence)`);
        console.log(`   Email: ${dup.email}`);
        console.log(`   Company: ${dup.company}`);
        console.log(`   Matching Fields: ${dup.matchingFields.join(', ')}`);
        console.log(`   Reasoning: ${dup.reasoning}\n`);
      });
    }

    console.log('✅ Deduplication test completed successfully!');

  } catch (error) {
    console.error('❌ Deduplication test failed:', error);
    console.error('Stack trace:', error.stack);
  }
}

// Run the test
testDeduplication().catch(console.error); 