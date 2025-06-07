// scripts/test-debug-simple.ts
import { app } from 'electron';

/**
 * Simple test to verify debug capabilities are working
 */
async function testDebugCapabilities() {
  console.log('🚀 Starting Simple Debug Test');
  
  try {
    // Ensure the app is ready
    if (!app.isReady()) {
      await new Promise((resolve) => {
        app.on('ready', () => resolve());
      });
    }

    console.log('✅ Electron app is ready');
    console.log('📊 Testing basic debug infrastructure...');

    // Test 1: Check if we can load the debug utilities
    try {
      const { LinkedInDebugUtils } = await import('../src/utils/linkedInDebugUtils');
      console.log('✅ Debug utilities loaded successfully');
      
      // Test profile analysis
      const mockCandidates = [
        {
          name: 'John Smith',
          company: 'Acme Corp',
          headline: 'Software Engineer',
          confidenceScore: 0.85,
          matchReason: 'First name exact match, company context'
        },
        {
          name: 'John Smith Jr',
          company: 'Tech Inc',
          headline: 'Senior Developer',
          confidenceScore: 0.72,
          matchReason: 'Partial name match'
        }
      ];

      const analysis = LinkedInDebugUtils.analyzeProfileMatches(
        mockCandidates,
        'John Smith Acme',
        0.8
      );

      console.log('🧠 Profile Analysis Test:');
      console.log(`   Best Match: ${analysis.bestMatch?.name}`);
      console.log(`   Recommendation: ${analysis.recommendation}`);
      console.log(`   Exact Matches: ${analysis.exactMatches.length}`);
      console.log(`   Partial Matches: ${analysis.partialMatches.length}`);
      
    } catch (utilsError) {
      console.log(`❌ Debug utilities test failed: ${utilsError.message}`);
    }

    // Test 2: Check configuration loading
    try {
      const { getDebugConfig } = await import('../src/config/linkedInDebugConfig');
      console.log('✅ Debug configuration loaded successfully');
      
      const config = getDebugConfig('development');
      console.log('🔧 Development Config:');
      console.log(`   Confidence Threshold: ${config.scraping.confidenceThreshold}`);
      console.log(`   Max Candidates: ${config.scraping.maxCandidatesPerSearch}`);
      console.log(`   Debug Enabled: ${config.preset.debug}`);
      
    } catch (configError) {
      console.log(`❌ Debug configuration test failed: ${configError.message}`);
    }

    // Test 3: Verify debug service can be imported
    try {
      const { LinkedInScrapingDebugService } = await import('../src/services/LinkedInScrapingDebugService');
      console.log('✅ LinkedIn Scraping Debug Service can be imported');
      
      // Create instance (without actually using it)
      const debugService = new LinkedInScrapingDebugService();
      console.log('✅ Debug service instance created successfully');
      
    } catch (serviceError) {
      console.log(`❌ Debug service test failed: ${serviceError.message}`);
    }

    // Test 4: Test 2FA helper utilities
    try {
      const { LinkedIn2FAHelper } = await import('../src/utils/linkedIn2FAHelper');
      console.log('✅ 2FA helper utilities loaded successfully');
      
      const defaultSettings = LinkedIn2FAHelper.getDefaultSettings();
      console.log('🔐 2FA Default Settings:');
      console.log(`   Timeout: ${defaultSettings.timeout}ms`);
      console.log(`   Check Interval: ${defaultSettings.checkInterval}ms`);
      
    } catch (twoFAError) {
      console.log(`❌ 2FA helper test failed: ${twoFAError.message}`);
    }

    console.log('\n🎉 All debug infrastructure tests completed!');
    console.log('\n💡 Next Steps:');
    console.log('• Run full enhanced scraper test: npm run test:enhanced-debug');
    console.log('• Try manual profile selection in debug mode');
    console.log('• Test 2FA flows with LinkedIn accounts');
    console.log('• Integrate debug interface with your UI');

  } catch (error) {
    console.error('💥 Debug test failed:', error);
  } finally {
    console.log('\n🏁 Simple debug test completed');
    setTimeout(() => {
      process.exit(0);
    }, 2000);
  }
}

// Run the test
console.log('='.repeat(50));
console.log('LinkedIn Debug Infrastructure Test');
console.log('='.repeat(50));
console.log('');

testDebugCapabilities().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
