/**
 * Service initialization test script
 * Run this script to verify that all required services initialize properly.
 */
const path = require('path');
const fs = require('fs');
const logger = require('./utils/logger');

// Mock Electron's app for running outside of Electron
const mockElectron = {
  app: {
    getPath: (name) => {
      if (name === 'userData') {
        return path.join(
          process.env.HOME || process.env.USERPROFILE,
          '.personalflow-test'
        );
      }
      return path.join(
        process.env.HOME || process.env.USERPROFILE,
        '.personalflow-test'
      );
    },
  },
};

// Override the electron require to use our mock
require.cache[require.resolve('electron')] = {
  exports: mockElectron,
};

// Now we can import services that depend on electron
const DatabaseService = require('./services/DatabaseService');
const SettingsService = require('./services/SettingsService');
const ContactService = require('./services/ContactService');
const SchemaValidator = require('./utils/schemaValidator');

// Define paths for testing
const userDataPath = path.join(
  process.env.HOME || process.env.USERPROFILE,
  '.personalflow-test'
);
const dbPath = path.join(userDataPath, 'test-database.db');
const encryptionKeyPath = path.join(userDataPath, 'test-encryption.key');

// Ensure the test directory exists
if (!fs.existsSync(userDataPath)) {
  fs.mkdirSync(userDataPath, { recursive: true });
  console.log(`Created test directory: ${userDataPath}`);
}

// Remove existing test database if it exists
if (fs.existsSync(dbPath)) {
  fs.unlinkSync(dbPath);
  console.log(`Removed existing test database: ${dbPath}`);
}

async function runTest() {
  console.log('Starting service initialization test...');

  try {
    // Initialize database service
    console.log('Initializing DatabaseService...');
    const db = new DatabaseService(dbPath, encryptionKeyPath);
    await db.initialize();
    console.log('✅ DatabaseService initialized successfully');

    // Initialize settings service
    console.log('Initializing SettingsService...');
    const settingsService = new SettingsService(db);
    await settingsService.initialize();
    console.log('✅ SettingsService initialized successfully');

    // Initialize contact service
    console.log('Initializing ContactService...');
    const contactService = new ContactService(db);
    await contactService.initialize();
    console.log('✅ ContactService initialized successfully');

    // Validate the database schema
    console.log('Validating database schema...');
    const schemaValidator = new SchemaValidator(db);
    await schemaValidator.validate(false);
    console.log('✅ Schema validation checked (non-strict mode)');

    // Test creating a contact
    console.log('Testing contact creation...');
    const testContact = {
      first_name: 'Test',
      last_name: 'User',
      email: 'test@example.com',
      phone: '555-1234',
      company: 'Test Company',
      job_title: 'Tester',
      notes: 'This is a test contact',
      linkedin: 'https://linkedin.com/in/testuser',
      twitter: 'https://twitter.com/testuser',
      website: 'https://example.com',
    };

    try {
      const createdContact = await contactService.createContact(testContact);
      if (createdContact && createdContact.id) {
        console.log('✅ Contact created successfully:', createdContact.id);
      } else {
        console.log('⚠️ Contact created but no ID returned');
      }
    } catch (error) {
      console.error('Error creating contact:', error);
      throw error;
    }

    // Clean up
    await db.close();
    console.log('All tests completed successfully!');

    return true;
  } catch (error) {
    console.error('❌ Test failed:', error);
    return false;
  } finally {
    // Optionally remove test database when done
    try {
      if (fs.existsSync(dbPath)) {
        fs.unlinkSync(dbPath);
      }
      console.log(`Cleaned up test database: ${dbPath}`);
    } catch (cleanupError) {
      console.error('Error cleaning up:', cleanupError);
    }
  }
}

// Run the test
runTest()
  .then((success) => {
    if (success) {
      console.log('👍 All service initialization tests passed!');
      process.exit(0);
    } else {
      console.error('👎 Some tests failed');
      process.exit(1);
    }
  })
  .catch((error) => {
    console.error('Fatal error during test:', error);
    process.exit(1);
  });
