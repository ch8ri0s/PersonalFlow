// scripts/test-enhanced-debug-scraper.ts
const { app } = require('electron');
const { EnhancedLinkedInScraperService } = require('../src/services/EnhancedLinkedInScraperService');
const SettingsService = require('../src/services/SettingsService').default;
const DatabaseService = require('../src/services/DatabaseService').default;
const { logger } = require('../src/utils/logger');

/**
 * Test script demonstrating enhanced LinkedIn scraping with debug capabilities
 */
async function testEnhancedDebugScraper() {
  console.log('🚀 Starting Enhanced LinkedIn Debug Scraper Test');
  
  try {
    // Ensure the app is ready
    if (!app.isReady()) {
      await new Promise((resolve) => {
        app.on('ready', () => resolve());
      });
    }

    // Initialize services
    console.log('📊 Initializing services...');
    const db = await DatabaseService.getInstance();
    const settingsService = new SettingsService(db);
    await settingsService.initialize();

    const enhancedScraperService = new EnhancedLinkedInScraperService(
      settingsService, 
      db.getRawDatabase()
    );

    // Test scenarios
    const testQueries = [
      'John Smith Software Engineer',
      'Jane Doe Marketing Manager',
      'https://linkedin.com/in/sample-profile'
    ];

    for (const query of testQueries) {
      console.log(`\n🔍 Testing query: "${query}"`);
      
      // Test 1: Basic Enhanced Scraping (no debug)
      console.log('📈 Test 1: Basic Enhanced Scraping');
      try {
        const basicResult = await enhancedScraperService.scrapeProfileEnhanced(query, {
          debug: false,
          visible: false,
          autoSelectProfile: true,
          confidenceThreshold: 0.8
        });

        if (basicResult) {
          console.log('✅ Basic scraping successful');
          console.log(`   Name: ${basicResult.firstName} ${basicResult.lastName}`);
          console.log(`   Company: ${basicResult.company?.name || 'N/A'}`);
          console.log(`   Profile URL: ${basicResult.profileUrl || 'N/A'}`);
        } else {
          console.log('❌ Basic scraping failed - no profile found');
        }
      } catch (error) {
        console.log(`❌ Basic scraping error: ${error instanceof Error ? error.message : String(error)}`);
      }

      // Test 2: Debug Mode with Auto-Selection
      console.log('🔧 Test 2: Debug Mode with Auto-Selection');
      try {
        const debugResult = await enhancedScraperService.scrapeProfileEnhanced(query, {
          debug: true,
          visible: true,
          autoSelectProfile: true,
          confidenceThreshold: 0.7,
          maxCandidates: 5,
          
          progressCallback: (progress) => {
            console.log(`   Progress: ${progress.step} - ${progress.message} (${progress.progress}%)`);
            if (progress.detail) {
              console.log(`   Detail: ${progress.detail}`);
            }
          },
          
          debugCallback: (debugInfo) => {
            if (debugInfo.profileCandidates && debugInfo.profileCandidates.length > 0) {
              console.log(`   🎯 Found ${debugInfo.profileCandidates.length} profile candidates`);
              debugInfo.profileCandidates.forEach((candidate, index) => {
                console.log(`     ${index + 1}. ${candidate.name} (${Math.round(candidate.confidenceScore * 100)}% confidence)`);
              });
            }
            
            if (debugInfo.selectedProfile) {
              console.log(`   ✅ Selected: ${debugInfo.selectedProfile.name} (${Math.round(debugInfo.selectedProfile.confidenceScore * 100)}% confidence)`);
            }
          }
        });

        if (debugResult) {
          console.log('✅ Debug scraping successful');
          console.log(`   Name: ${debugResult.firstName} ${debugResult.lastName}`);
          
          if (debugResult.debugInfo) {
            console.log(`   Debug Session: ${debugResult.debugInfo.debugSession || 'N/A'}`);
            console.log(`   Candidates Found: ${debugResult.debugInfo.profileCandidates?.length || 0}`);
            console.log(`   Selected Profile: ${debugResult.debugInfo.selectedProfile?.name || 'Auto-selected'}`);
          }
        } else {
          console.log('❌ Debug scraping failed - no profile found');
        }
      } catch (error) {
        console.log(`❌ Debug scraping error: ${error instanceof Error ? error.message : String(error)}`);
      }

      // Test 3: Manual Selection Mode (simulated)
      console.log('👥 Test 3: Manual Selection Mode (simulated)');
      try {
        const manualResult = await enhancedScraperService.scrapeProfileEnhanced(query, {
          debug: false,
          visible: false,
          autoSelectProfile: false,
          confidenceThreshold: 0.9, // High threshold to force manual selection
          maxCandidates: 3,
          
          manualSelectionCallback: async (candidates) => {
            console.log(`   📋 Manual selection triggered with ${candidates.length} candidates:`);
            
            candidates.forEach((candidate, index) => {
              console.log(`     ${index + 1}. ${candidate.name}`);
              console.log(`        Headline: ${candidate.headline || 'N/A'}`);
              console.log(`        Company: ${candidate.company || 'N/A'}`);
              console.log(`        Confidence: ${Math.round(candidate.confidenceScore * 100)}%`);
              console.log(`        Reason: ${candidate.matchReason}`);
              console.log('');
            });
            
            // Simulate user selecting the first candidate
            console.log(`   🎯 Simulating user selection of: ${candidates[0]?.name}`);
            return candidates[0] || null;
          },
          
          progressCallback: (progress) => {
            console.log(`   Progress: ${progress.step} - ${progress.message} (${progress.progress}%)`);
          }
        });

        if (manualResult) {
          console.log('✅ Manual selection scraping successful');
          console.log(`   Selected: ${manualResult.firstName} ${manualResult.lastName}`);
          
          if (manualResult.debugInfo?.selectedProfile) {
            console.log(`   User Choice: ${manualResult.debugInfo.selectedProfile.name}`);
            console.log(`   Confidence: ${Math.round(manualResult.debugInfo.selectedProfile.confidenceScore * 100)}%`);
          }
        } else {
          console.log('❌ Manual selection failed - no profile selected');
        }
      } catch (error) {
        console.log(`❌ Manual selection error: ${error instanceof Error ? error.message : String(error)}`);
      }

      // Wait between tests
      await new Promise(resolve => setTimeout(resolve, 2000));
    }

    console.log('\n🎉 All tests completed!');
    
    // Test the debug controls
    console.log('\n🎮 Testing Debug Controls');
    try {
      const debugControls = enhancedScraperService.getDebugControls();
      
      if (debugControls) {
        console.log('✅ Debug controls available');
        
        // Test screenshot capture
        const screenshot = await debugControls.screenshot();
        if (screenshot) {
          console.log(`   📸 Screenshot captured (${screenshot.length} characters)`);
        }
      } else {
        console.log('ℹ️  No active debug session');
      }
    } catch (error) {
      console.log(`❌ Debug controls test error: ${error instanceof Error ? error.message : String(error)}`);
    }

  } catch (error) {
    console.error('💥 Test failed:', error);
  } finally {
    console.log('\n🏁 Test completed - you can close the application');
    
    // Don't auto-exit in case there are debug windows open
    setTimeout(() => {
      process.exit(0);
    }, 5000);
  }
}

// Enhanced logging for the test
console.log('='.repeat(60));
console.log('LinkedIn Enhanced Debug Scraper Test');
console.log('='.repeat(60));
console.log('');
console.log('This test will demonstrate:');
console.log('• Basic enhanced scraping');
console.log('• Debug mode with visible browser');
console.log('• Manual profile selection');
console.log('• AI confidence scoring');
console.log('• Progress tracking');
console.log('• Debug controls');
console.log('');
console.log('Note: You may see browser windows appear - this is normal for debug mode');
console.log('');

// Run the test
testEnhancedDebugScraper().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});

// Enhanced logging for the test
console.log('='.repeat(60));
console.log('LinkedIn Enhanced Debug Scraper Test');
console.log('='.repeat(60));
console.log('');
console.log('This test will demonstrate:');
console.log('• Basic enhanced scraping');
console.log('• Debug mode with visible browser');
console.log('• Manual profile selection');
console.log('• AI confidence scoring');
console.log('• Progress tracking');
console.log('• Debug controls');
console.log('');
console.log('Note: You may see browser windows appear - this is normal for debug mode');
console.log('');

// Run the test
testEnhancedDebugScraper().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
