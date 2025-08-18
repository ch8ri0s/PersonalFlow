/**
 * Debug script to test deduplication in the actual application
 * Run this to verify if Roger Fedrer detection works in the real app
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

// Mock the application setup
async function testDeduplication() {
  console.log('🧪 Testing real application deduplication...');
  
  try {
    // Import the service manager
    const serviceManager = require('./src/electron/serviceManager');
    
    console.log('📦 Initializing services...');
    await serviceManager.initializeServices();
    
    const services = serviceManager.getServices();
    console.log('🔍 Available services:', {
      contactDeduplicationService: !!services.contactDeduplicationService,
      vectorStoreService: !!services.vectorStoreService,
      embeddingsService: !!services.embeddingsService,
      contactService: !!services.contactService
    });
    
    // Check if deduplication service has vector services
    if (services.contactDeduplicationService) {
      const strategies = services.contactDeduplicationService.getAvailableStrategies();
      console.log('🎯 Available deduplication strategies:', strategies);
    }
    
    // Test the actual deduplication workflow
    if (services.contactWorkflowOrchestrator) {
      console.log('🧪 Testing Roger Fedrer vs Roger Federer...');
      
      // First, create a test contact "Roger Federer"
      const existingContact = await services.contactService.createContact({
        first_name: 'Roger',
        last_name: 'Federer',
        email: 'roger.federer@tennis.com'
      });
      
      if (existingContact.success) {
        console.log('✅ Created test contact:', existingContact.data);
        
        // Now test deduplication with "Roger Fedrer" (typo)
        const deduplicationResult = await services.contactWorkflowOrchestrator.checkDuplicates({
          firstName: 'Roger',
          lastName: 'Fedrer', // Missing 'e'
          emails: ['roger.fedrer@example.com'],
          phones: ['+1-555-9999']
        });
        
        console.log('📊 Deduplication Result:', {
          success: deduplicationResult.success,
          hasDuplicates: deduplicationResult.data?.hasDuplicates,
          confidence: deduplicationResult.data?.confidence,
          duplicateCount: deduplicationResult.data?.possibleDuplicates?.length,
          error: deduplicationResult.error
        });
        
        if (deduplicationResult.success && deduplicationResult.data?.hasDuplicates) {
          console.log('🎉 SUCCESS: Roger Fedrer correctly detected as duplicate!');
          console.log('📈 Confidence:', deduplicationResult.data.confidence + '%');
        } else {
          console.log('❌ ISSUE: Roger Fedrer not detected as duplicate');
          if (deduplicationResult.error) {
            console.log('❗ Error:', deduplicationResult.error);
          }
        }
        
        // Clean up
        console.log('🧹 Cleaning up test contact...');
        await services.contactService.deleteContact(existingContact.data.id);
      } else {
        console.log('❌ Failed to create test contact:', existingContact.error);
      }
    } else {
      console.log('❌ ContactWorkflowOrchestrator not available');
    }
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('Stack:', error.stack);
  }
  
  console.log('✅ Test completed');
  process.exit(0);
}

// Run without Electron if possible
if (require.main === module) {
  // Set up minimal environment
  process.env.NODE_ENV = 'development';
  
  testDeduplication().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}