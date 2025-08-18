#!/usr/bin/env node

/**
 * E2E Test Server - Exposes PersonalFlow services via HTTP API
 * This allows you to test the deduplication system exactly as the UI does
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs').promises;

// Mock Electron environment
process.env.NODE_ENV = 'test';
process.env.DISABLE_ENCRYPTION = 'true';  // Disable encryption for testing

// Mock electron app paths
const mockApp = {
  getPath: (name) => {
    const paths = {
      userData: path.join(__dirname, '../test-data'),
      documents: path.join(__dirname, '../test-data/documents'),
      downloads: path.join(__dirname, '../test-data/downloads'),
      home: process.env.HOME || process.env.USERPROFILE || '/tmp',
      temp: require('os').tmpdir(),
    };
    return paths[name] || path.join(__dirname, '../test-data');
  },
  getName: () => 'PersonalFlow CRM',
  getVersion: () => '1.0.0',
  quit: () => process.exit(0),
  whenReady: () => Promise.resolve(),
  isReady: () => true,
};

// Mock electron module
const electronMock = {
  app: mockApp,
  ipcMain: {
    handle: () => {},
    on: () => {},
  },
  BrowserWindow: class MockBrowserWindow {},
  dialog: {
    showErrorBox: () => {},
    showMessageBox: () => Promise.resolve({ response: 0 }),
  },
};

// Set up global references BEFORE requiring any services
global.electron = electronMock;
global.app = mockApp;

// Mock the electron module for require() calls
try {
  const electronPath = require.resolve('electron');
  require.cache[electronPath] = {
    exports: electronMock,
    loaded: true,
    id: electronPath
  };
} catch (e) {
  // Electron not installed, that's fine for testing
}

const app = express();
app.use(cors());
app.use(express.json());

// Colors for logging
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
  console.log(`${color}[${new Date().toISOString()}] ${message}${colors.reset}`);
}

// Service container
let services = {};

// Initialize services
async function initializeServices() {
  try {
    log('Initializing PersonalFlow services...', colors.cyan);
    
    // Ensure test data directory exists
    const testDataDir = path.join(__dirname, '../test-data');
    await fs.mkdir(testDataDir, { recursive: true });
    
    // Mock process.electronBinding for native modules
    if (!process.electronBinding) {
      process.electronBinding = () => ({});
    }
    
    // Mock SecureStorageService for testing
    const mockSecureStorage = {
      isEncryptionAvailable: () => false,
      store: () => Promise.resolve(),
      retrieve: () => Promise.resolve(null),
      delete: () => Promise.resolve(),
      listStoredKeys: () => Promise.resolve([]),
    };
    
    // Set global mock before requiring services
    global.mockSecureStorage = mockSecureStorage;
    
    // Register TypeScript for imports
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
    
    // Import services directly (bypass ServiceManager due to Electron dependencies)
    const { default: DatabaseService } = require('../src/services/database/index.ts');
    const { default: SettingsService } = require('../src/services/SettingsService.ts');
    const { default: ContactService } = require('../src/services/ContactService.ts');
    
    // Initialize core services
    const databaseService = await DatabaseService.getInstance();
    const settingsService = new SettingsService(databaseService);
    await settingsService.initialize();
    
    const contactService = new ContactService(databaseService, settingsService);
    
    services = {
      database: databaseService,
      settings: settingsService,
      contact: contactService,
    };
    
    log('✓ All services initialized', colors.green);
    return true;
    
  } catch (error) {
    log(`✗ Failed to initialize services: ${error.message}`, colors.red);
    
    // Fallback: try to initialize individual services
    try {
      log('Attempting fallback service initialization...', colors.yellow);
      
      const { DatabaseService } = require('../src/services/database/index.ts');
      const { SettingsService } = require('../src/services/SettingsService.ts');
      const { ContactService } = require('../src/services/ContactService.ts');
      const { ContactDeduplicationService } = require('../src/services/contact/ContactDeduplicationService.ts');
      
      const databaseService = new DatabaseService();
      await databaseService.initialize();
      
      const settingsService = new SettingsService(databaseService);
      await settingsService.initialize();
      
      const contactService = new ContactService(databaseService, settingsService);
      
      const deduplicationService = new ContactDeduplicationService(
        databaseService,
        settingsService
      );
      
      services = {
        database: databaseService,
        settings: settingsService,
        contact: contactService,
        deduplication: deduplicationService,
      };
      
      log('✓ Fallback services initialized', colors.green);
      return true;
      
    } catch (fallbackError) {
      log(`✗ Fallback initialization failed: ${fallbackError.message}`, colors.red);
      return false;
    }
  }
}

// API Routes

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    services: Object.keys(services)
  });
});

// List all contacts
app.get('/api/contacts', async (req, res) => {
  try {
    if (!services.contact) {
      return res.status(500).json({ 
        error: 'Contact service not initialized',
        availableServices: Object.keys(services)
      });
    }
    
    const limit = parseInt(req.query.limit) || 50;
    const contacts = await services.contact.getAll();
    
    res.json({
      success: true,
      data: contacts.slice(0, limit),
      count: contacts.length
    });
  } catch (error) {
    log(`Error listing contacts: ${error.message}`, colors.red);
    res.status(500).json({ 
      error: error.message,
      availableServices: Object.keys(services)
    });
  }
});

// Create a new contact
app.post('/api/contacts', async (req, res) => {
  try {
    const contactData = req.body;
    const result = await services.contact.create(contactData);
    
    if (result.success) {
      log(`✓ Created contact: ${contactData.first_name} ${contactData.last_name}`, colors.green);
    }
    
    res.json(result);
  } catch (error) {
    log(`Error creating contact: ${error.message}`, colors.red);
    res.status(500).json({ error: error.message });
  }
});

// Find duplicates for a contact
app.post('/api/contacts/find-duplicates', async (req, res) => {
  try {
    const { contact, threshold = 70, method = 'vector' } = req.body;
    
    log(`Finding duplicates for: ${contact.first_name} ${contact.last_name} (method: ${method})`, colors.cyan);
    
    let duplicates = [];
    
    if (method === 'vector' && services.vectorDeduplication) {
      duplicates = await services.vectorDeduplication.findDuplicates(contact, threshold);
    } else if (services.deduplication) {
      const result = await services.deduplication.findDuplicates(contact, {
        confidenceThreshold: threshold
      });
      duplicates = result || [];
    }
    
    log(`✓ Found ${duplicates.length} duplicates`, colors.green);
    
    res.json({
      success: true,
      contact,
      duplicates,
      count: duplicates.length,
      method,
      threshold
    });
    
  } catch (error) {
    log(`Error finding duplicates: ${error.message}`, colors.red);
    res.status(500).json({ 
      success: false, 
      error: error.message,
      contact: req.body.contact 
    });
  }
});

// Test deduplication with JSON test cases
app.post('/api/test/deduplication', async (req, res) => {
  try {
    const { testFile = 'deduplication-test-cases.json', method = 'vector', threshold = 70 } = req.body;
    
    // Load test file
    const testFilePath = path.join(__dirname, '../tests/fixtures', testFile);
    const testData = JSON.parse(await fs.readFile(testFilePath, 'utf-8'));
    
    log(`Running deduplication tests with ${testData.testCases.length} test cases`, colors.cyan);
    
    // First, populate database with existing contacts
    const populateResults = [];
    for (const contact of testData.existingContacts) {
      try {
        const result = await services.contact.create(contact);
        populateResults.push({
          contact: `${contact.first_name} ${contact.last_name}`,
          success: result.success,
          id: result.data?.id
        });
      } catch (error) {
        populateResults.push({
          contact: `${contact.first_name} ${contact.last_name}`,
          success: false,
          error: error.message
        });
      }
    }
    
    // Run test cases
    const testResults = [];
    let passed = 0;
    let failed = 0;
    
    for (const testCase of testData.testCases) {
      try {
        let duplicates = [];
        
        if (method === 'vector' && services.vectorDeduplication) {
          duplicates = await services.vectorDeduplication.findDuplicates(
            testCase.contact, 
            threshold
          );
        } else if (services.deduplication) {
          const result = await services.deduplication.findDuplicates(
            testCase.contact,
            { confidenceThreshold: threshold }
          );
          duplicates = result || [];
        }
        
        const expectedCount = testCase.expectedDuplicates.length;
        const foundCount = duplicates.length;
        const success = (expectedCount === 0 && foundCount === 0) || foundCount > 0;
        
        if (success) passed++;
        else failed++;
        
        testResults.push({
          name: testCase.name,
          contact: testCase.contact,
          success,
          expected: expectedCount,
          found: foundCount,
          duplicates: duplicates.map(d => ({
            id: d.id,
            name: `${d.first_name} ${d.last_name}`,
            email: d.email,
            confidence: d.confidence || d.similarity
          }))
        });
        
      } catch (error) {
        failed++;
        testResults.push({
          name: testCase.name,
          contact: testCase.contact,
          success: false,
          error: error.message
        });
      }
    }
    
    const passRate = ((passed / (passed + failed)) * 100).toFixed(1);
    
    log(`Test completed: ${passed} passed, ${failed} failed (${passRate}%)`, 
        passed > failed ? colors.green : colors.yellow);
    
    res.json({
      success: true,
      method,
      threshold,
      summary: {
        total: passed + failed,
        passed,
        failed,
        passRate: parseFloat(passRate)
      },
      populate: populateResults,
      results: testResults
    });
    
  } catch (error) {
    log(`Error running tests: ${error.message}`, colors.red);
    res.status(500).json({ error: error.message });
  }
});

// Clear database (for testing)
app.delete('/api/test/clear-database', async (req, res) => {
  try {
    if (services.database && services.database.execute) {
      await services.database.execute('DELETE FROM contacts');
      log('✓ Database cleared', colors.yellow);
    }
    
    res.json({ success: true, message: 'Database cleared' });
  } catch (error) {
    log(`Error clearing database: ${error.message}`, colors.red);
    res.status(500).json({ error: error.message });
  }
});

// Generate embedding for text
app.post('/api/embeddings/generate', async (req, res) => {
  try {
    const { text } = req.body;
    
    if (services.embeddings) {
      const embedding = await services.embeddings.generateEmbedding(text);
      res.json({
        success: true,
        text,
        embedding: {
          dimensions: embedding.length,
          vector: embedding.slice(0, 10), // First 10 dimensions
          norm: Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0))
        }
      });
    } else {
      res.status(501).json({ error: 'Embeddings service not available' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Start server
async function startServer() {
  const PORT = process.env.PORT || 3001;
  
  // Initialize services first
  const initialized = await initializeServices();
  
  if (!initialized) {
    log('Failed to initialize services, starting server anyway for basic testing', colors.yellow);
  }
  
  app.listen(PORT, () => {
    log(`🚀 PersonalFlow Test Server running on http://localhost:${PORT}`, colors.bright + colors.green);
    log(`Available endpoints:`, colors.cyan);
    log(`  GET  /health                     - Server health check`, colors.cyan);
    log(`  GET  /api/contacts               - List contacts`, colors.cyan);
    log(`  POST /api/contacts               - Create contact`, colors.cyan);
    log(`  POST /api/contacts/find-duplicates - Find duplicates`, colors.cyan);
    log(`  POST /api/test/deduplication     - Run test suite`, colors.cyan);
    log(`  POST /api/embeddings/generate    - Generate embedding`, colors.cyan);
    log(`  DELETE /api/test/clear-database  - Clear test database`, colors.cyan);
  });
}

// Handle graceful shutdown
process.on('SIGINT', () => {
  log('\nShutting down test server...', colors.yellow);
  process.exit(0);
});

process.on('uncaughtException', (error) => {
  log(`Uncaught exception: ${error.message}`, colors.red);
  console.error(error);
});

process.on('unhandledRejection', (reason, promise) => {
  log(`Unhandled rejection at: ${promise}, reason: ${reason}`, colors.red);
});

// Start the server
startServer();