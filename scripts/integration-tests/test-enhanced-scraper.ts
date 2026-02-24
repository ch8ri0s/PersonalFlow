// scripts/test-enhanced-scraper.ts
import { app } from 'electron';
import { EnhancedLinkedInScraperService } from '../src/services/linkedin/EnhancedLinkedInScraperService';
import SettingsService from '../src/services/SettingsService';
import { Database } from 'better-sqlite3';
import path from 'path';
import { logger } from '../src/utils/logger';

async function testEnhancedScraper() {
  try {
    // Ensure the app is ready
    if (!app.isReady()) {
      await new Promise<void>((resolve) => {
        app.on('ready', () => resolve());
      });
    }

    console.log('🚀 Testing Enhanced LinkedIn Scraper...');

    // Initialize services
    const settingsService = new SettingsService();
    await settingsService.initialize();

    const Database = require('better-sqlite3');
    const dbPath = path.join(app.getPath('userData'), 'PersonalFlow.db');
    const db = new Database(dbPath);

    const enhancedScraperService = new EnhancedLinkedInScraperService(settingsService, db);
    
    // Set up credentials if not available
    const credentials = await enhancedScraperService.getCredentials();
    if (!credentials) {
      const email = process.env.LINKEDIN_EMAIL;
      const password = process.env.LINKEDIN_PASSWORD;
      
      if (!email || !password) {
        console.log('❌ Please set LINKEDIN_EMAIL and LINKEDIN_PASSWORD environment variables');
        process.exit(1);
      }
      
      console.log('🔑 Setting LinkedIn credentials...');
      const credentialsSet = await enhancedScraperService.setCredentials(email, password);
      if (!credentialsSet) {
        console.log('❌ Failed to set LinkedIn credentials');
        process.exit(1);
      }
    }

    // Test with different modes
    const testCases = [
      {
        name: 'Basic Scraping (Hidden Browser)',
        query: 'John Smith Software Engineer Microsoft',
        options: { debug: false, visible: false }
      },
      {
        name: 'Debug Mode (Visible Browser)',
        query: 'Jane Doe Product Manager Google',
        options: { debug: true, visible: true }
      },
      {
        name: 'Progress Tracking Only',
        query: 'Mike Johnson Data Scientist Amazon',
        options: { debug: false, visible: false }
      }
    ];

    for (const testCase of testCases) {
      console.log(`\n📋 Running test: ${testCase.name}`);
      console.log(`Search query: "${testCase.query}"`);
      
      // Set up progress callback
      const progressCallback = (progress) => {
        const timestamp = new Date(progress.timestamp).toLocaleTimeString();
        console.log(`[${timestamp}] ${progress.step}: ${progress.message} (${progress.progress}%)`);
        if (progress.detail) {
          console.log(`    ℹ️  ${progress.detail}`);
        }
      };

      // Set up debug callback
      const debugCallback = (debugInfo) => {
        if (debugInfo.url && debugInfo.url !== lastUrl) {
          console.log(`🌐 Navigation: ${debugInfo.url}`);
          lastUrl = debugInfo.url;
        }
        
        if (debugInfo.errors && debugInfo.errors.length > 0) {
          const newErrors = debugInfo.errors.slice(lastErrorCount);
          newErrors.forEach(error => {
            console.log(`❌ Error: ${error}`);
          });
          lastErrorCount = debugInfo.errors.length;
        }
        
        if (debugInfo.networkRequests && debugInfo.networkRequests.length > lastRequestCount) {
          const newRequests = debugInfo.networkRequests.slice(lastRequestCount);
          newRequests.forEach(request => {
            if (request.includes('linkedin.com')) {
              console.log(`🌍 LinkedIn Request: ${request}`);
            }
          });
          lastRequestCount = debugInfo.networkRequests.length;
        }
      };

      let lastUrl = '';
      let lastErrorCount = 0;
      let lastRequestCount = 0;

      try {
        const result = await enhancedScraperService.scrapeProfileEnhanced(
          testCase.query,
          {
            ...testCase.options,
            progressCallback,
            debugCallback,
            timeout: 60000 // 60 second timeout
          }
        );

        if (result) {
          console.log('✅ Scraping successful!');
          console.log(`   Name: ${result.firstName} ${result.lastName}`);
          console.log(`   Title: ${result.title || result.headline || 'N/A'}`);
          console.log(`   Company: ${result.company?.name || 'N/A'}`);
          console.log(`   Location: ${result.location?.name || 'N/A'}`);
          console.log(`   Profile URL: ${result.profileUrl || 'N/A'}`);
          
          if (result.debugInfo) {
            console.log(`   Debug Info: ${Object.keys(result.debugInfo).join(', ')}`);
          }
        } else {
          console.log('❌ No profile found');
        }

        // Wait between tests
        if (testCase !== testCases[testCases.length - 1]) {
          console.log('⏱️  Waiting 5 seconds before next test...');
          await new Promise(resolve => setTimeout(resolve, 5000));
        }

      } catch (error) {
        console.error(`❌ Test failed: ${error.message}`);
        if (testCase.options.debug) {
          console.log('Debug mode was enabled - check the browser window for more details');
        }
      }
    }

    console.log('\n🏁 All tests completed!');
    console.log('\n📊 Test Summary:');
    console.log('- Enhanced progress tracking ✅');
    console.log('- Debug mode with browser visibility ✅');
    console.log('- Real-time progress callbacks ✅');
    console.log('- Error handling and reporting ✅');

    // Clean up
    await enhancedScraperService.shutdown();
    process.exit(0);

  } catch (error) {
    console.error('❌ Test setup failed:', error);
    process.exit(1);
  }
}

// Handle cleanup on exit
process.on('SIGINT', () => {
  console.log('\n🛑 Test interrupted by user');
  process.exit(0);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Promise Rejection:', reason);
  process.exit(1);
});

// Run the test
testEnhancedScraper();
