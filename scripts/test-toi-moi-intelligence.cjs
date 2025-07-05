#!/usr/bin/env node

/**
 * Test ContactIntelligenceService specifically on the "Toi Moi" contacts
 */

const path = require('path');
const os = require('os');

console.log('🔍 Testing ContactIntelligenceService on "Toi Moi" duplicates...\n');

// Mock electron
const electronMock = {
  app: {
    getPath: (name) => {
      if (name === 'userData') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'personalflow');
      }
      return '';
    },
    whenReady: () => Promise.resolve()
  }
};

// Quick and dirty module system mock
const Module = require('module');
const originalRequire = Module.prototype.require;

Module.prototype.require = function(id) {
  if (id === 'electron') {
    return electronMock;
  }
  return originalRequire.apply(this, arguments);
};

async function testToiMoiDuplicates() {
  try {
    // Import the services we need
    let DatabaseService, ContactService, ContactIntelligenceService;
    
    try {
      // Try to import from TypeScript source
      DatabaseService = require('../src/services/DatabaseService.ts').default;
      ContactService = require('../src/services/ContactService.ts').default;
      ContactIntelligenceService = require('../src/services/ContactIntelligenceService.ts').default;
    } catch (e) {
      console.log('Could not import TypeScript, trying compiled version...');
      // Fallback to compiled version
      const services = require('../dist-electron/main/index.cjs');
      DatabaseService = services.DatabaseService;
      ContactService = services.ContactService;
      ContactIntelligenceService = services.ContactIntelligenceService;
    }
    
    console.log('✅ Services imported successfully');
    
    // Initialize services
    console.log('🔧 Initializing services...');
    
    const databaseService = await DatabaseService.getInstance();
    console.log('✅ Database service initialized');
    
    const contactService = new ContactService(databaseService);
    await contactService.initialize();
    console.log('✅ Contact service initialized');
    
    const intelligenceService = new ContactIntelligenceService(databaseService, contactService);
    console.log('✅ Intelligence service initialized');
    
    // Get the specific "Toi Moi" contacts
    console.log('\n🔍 Searching for "Toi Moi" contacts...');
    const allContactsResult = await contactService.getAll();
    
    if (!allContactsResult.success) {
      throw new Error('Failed to get contacts: ' + allContactsResult.error);
    }
    
    const allContacts = allContactsResult.data;
    const toiMoiContacts = allContacts.filter(contact => 
      contact.first_name === 'Toi' && contact.last_name === 'Moi'
    );
    
    console.log(`📊 Found ${toiMoiContacts.length} "Toi Moi" contacts:`);
    toiMoiContacts.forEach((contact, index) => {
      console.log(`  ${index + 1}. ID: ${contact.id}`);
      console.log(`     Email: ${contact.email || 'N/A'}`);
      console.log(`     Created: ${contact.created_at}`);
    });
    
    if (toiMoiContacts.length < 2) {
      console.log('❌ Less than 2 "Toi Moi" contacts found, cannot test duplicates');
      return;
    }
    
    // Test duplicate detection on all contacts
    console.log('\n🔍 Running duplicate detection on all contacts...');
    const allDuplicates = await intelligenceService.findDuplicates();
    
    console.log(`📊 Found ${allDuplicates.length} total duplicate pairs`);
    
    // Filter for "Toi Moi" duplicates
    const toiMoiDuplicates = allDuplicates.filter(duplicate => 
      duplicate.name.includes('Toi Moi')
    );
    
    console.log(`🎯 Found ${toiMoiDuplicates.length} "Toi Moi" duplicate pairs:`);
    
    if (toiMoiDuplicates.length === 0) {
      console.log('❌ No "Toi Moi" duplicates detected by ContactIntelligenceService!');
      console.log('🔍 This suggests the duplicate detection algorithm may have issues or thresholds');
      
      // Let's test with a specific contact filter
      console.log('\n🔍 Testing filtered duplicate detection...');
      const firstToiMoi = toiMoiContacts[0];
      const filteredDuplicates = await intelligenceService.findDuplicates(firstToiMoi.id);
      
      console.log(`📊 Filtered duplicates for ${firstToiMoi.id}: ${filteredDuplicates.length}`);
      
      if (filteredDuplicates.length > 0) {
        console.log('✅ Filtered search found duplicates!');
        filteredDuplicates.forEach((duplicate, index) => {
          console.log(`\n  Filtered Duplicate ${index + 1}:`);
          console.log(`    ID: ${duplicate.id}`);
          console.log(`    Name: ${duplicate.name}`);
          console.log(`    Confidence: ${duplicate.confidence}%`);
          console.log(`    Conflicts: ${duplicate.conflictFields.join(', ')}`);
        });
      } else {
        console.log('❌ Even filtered search found no duplicates');
      }
    } else {
      console.log('✅ "Toi Moi" duplicates detected!');
      
      toiMoiDuplicates.forEach((duplicate, index) => {
        console.log(`\n  Duplicate ${index + 1}:`);
        console.log(`    ID: ${duplicate.id}`);
        console.log(`    Name: ${duplicate.name}`);
        console.log(`    Confidence: ${duplicate.confidence}%`);
        console.log(`    Conflicts: ${duplicate.conflictFields.join(', ') || 'None'}`);
        
        if (duplicate.mergePreview) {
          const { primaryContact, duplicateContact } = duplicate.mergePreview;
          console.log(`    Primary: ${primaryContact.first_name} ${primaryContact.last_name} (${primaryContact.email || 'no email'})`);
          console.log(`    Duplicate: ${duplicateContact.first_name} ${duplicateContact.last_name} (${duplicateContact.email || 'no email'})`);
        }
      });
      
      // Test merge preview
      console.log('\n🔍 Testing merge preview...');
      try {
        const mergePreview = await intelligenceService.getMergePreview(toiMoiDuplicates[0].id);
        
        console.log('📋 Merge Preview Results:');
        console.log(`  Primary Contact: ${mergePreview.primaryContact.first_name} ${mergePreview.primaryContact.last_name}`);
        console.log(`  Primary Email: ${mergePreview.primaryContact.email || 'N/A'}`);
        console.log(`  Duplicate Contact: ${mergePreview.duplicateContact.first_name} ${mergePreview.duplicateContact.last_name}`);
        console.log(`  Duplicate Email: ${mergePreview.duplicateContact.email || 'N/A'}`);
        console.log(`  Suggested Name: ${mergePreview.suggestedMerge.first_name} ${mergePreview.suggestedMerge.last_name}`);
        console.log(`  Suggested Email: ${mergePreview.suggestedMerge.email || 'N/A'}`);
        console.log(`  Confidence: ${mergePreview.confidence}%`);
        console.log(`  Conflicts: ${mergePreview.conflictFields.join(', ') || 'None'}`);
        
      } catch (error) {
        console.log('❌ Error generating merge preview:', error.message);
      }
    }
    
    console.log('\n✅ "Toi Moi" duplicate test completed!');
    
  } catch (error) {
    console.error('❌ Error during test:', error.message);
    console.error('Stack:', error.stack);
    process.exit(1);
  }
}

testToiMoiDuplicates();