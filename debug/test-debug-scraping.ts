// scripts/test-debug-scraping.ts
import { app } from 'electron';
import LinkedInScraperService from '../src/services/linkedin/LinkedInScraperService';
import SettingsService from '../src/services/SettingsService';
import { Database } from 'better-sqlite3';
import path from 'path';
import { logger } from '../src/utils/logger';

async function testDebugScraping() {
  try {
    // Ensure the app is ready
    if (!app.isReady()) {
      await new Promise<void>((resolve) => {
        app.on('ready', () => resolve());
      });
    }

    console.log('🔍 Testing LinkedIn scraping with debug mode...');

    // Initialize services
    const settingsService = new SettingsService();
    await settingsService.initialize();

    // Initialize database (you might need to adjust the path)
    const Database = require('better-sqlite3');
    const dbPath = path.join(app.getPath('userData'), 'PersonalFlow.db');
    const db = new Database(dbPath);

    const scraperService = new LinkedInScraperService(settingsService, db);
    
    // Test initialization
    const initialized = await scraperService.initialize();
    console.log(`Service initialized: ${initialized ? '✅' : '❌'}`);

    if (!initialized) {
      console.log('⚠️  LinkedIn credentials not set. Setting up...');
      
      // You can set test credentials here or via environment variables
      const email = process.env.LINKEDIN_EMAIL;
      const password = process.env.LINKEDIN_PASSWORD;
      
      if (!email || !password) {
        console.log('❌ Please set LINKEDIN_EMAIL and LINKEDIN_PASSWORD environment variables');
        process.exit(1);
      }
      
      const credentialsSet = await scraperService.setCredentials(email, password);
      if (!credentialsSet) {
        console.log('❌ Failed to set LinkedIn credentials');
        process.exit(1);
      }
    }

    // Test 1: Search and scrape with debug mode (browser visible)
    console.log('\n🔍 Test 1: Debug mode scraping (browser will be visible)');
    console.log('Press Enter to continue...');
    
    // Wait for user input
    process.stdin.once('data', async () => {
      try {
        const testQuery = 'John Smith Software Engineer Microsoft';
        console.log(`Searching for: "${testQuery}"`);
        
        // This would call your enhanced scraper with debug mode
        const result = await scraperService.scrapeProfile(testQuery);
        
        if (result) {
          console.log('✅ Profile found:');
          console.log(`   Name: ${result.firstName} ${result.lastName}`);
          console.log(`   Title: ${result.headline || 'N/A'}`);
          console.log(`   Company: ${result.company?.name || 'N/A'}`);
          console.log(`   Profile URL: ${result.profileUrl || 'N/A'}`);
        } else {
          console.log('❌ No profile found');
        }

        // Test 2: Rate limit status
        console.log('\n📊 Rate limit status:');
        // This would require implementing the getRateLimitStatus method
        // const rateLimitStatus = scraperService.getRateLimitStatus();
        // console.log(`   Remaining requests: ${rateLimitStatus.remaining}/${rateLimitStatus.total}`);
        // console.log(`   Reset time: ${rateLimitStatus.resetTime}`);

        console.log('\n✅ Debug test completed successfully!');
        process.exit(0);
      } catch (error) {
        console.error('❌ Test failed:', error);
        process.exit(1);
      }
    });
  } catch (error) {
    console.error('❌ Setup failed:', error);
    process.exit(1);
  }
}

// Handle cleanup on exit
process.on('SIGINT', () => {
  console.log('\n🛑 Test interrupted by user');
  process.exit(0);
});

// Run the test
testDebugScraping();
