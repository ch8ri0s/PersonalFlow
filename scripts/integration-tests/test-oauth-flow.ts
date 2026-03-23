// scripts/test-oauth-flow.ts
import { app } from 'electron';
import { LinkedInOAuthService } from '../src/services/LinkedInOAuthService';
import SettingsService from '../src/services/SettingsService';
import { logger } from '../src/utils/logger';

async function testOAuthFlow() {
  try {
    // Ensure the app is ready
    if (!app.isReady()) {
      await new Promise<void>((resolve) => {
        app.on('ready', () => resolve());
      });
    }

    // Create services
    const settingsService = new SettingsService();
    await settingsService.initialize();

    const oauthService = new LinkedInOAuthService(settingsService);

    console.log('🚀 Starting LinkedIn OAuth test...');

    // Check if already authenticated
    const isAuthenticated = await oauthService.isAuthenticated();
    console.log(
      `Authentication status: ${isAuthenticated ? '✅ Authenticated' : '❌ Not authenticated'}`
    );

    if (!isAuthenticated) {
      console.log('🌐 Starting authorization flow (will open browser)...');
      const result = await oauthService.authenticateUser();

      if (result.success) {
        console.log('✅ OAuth flow completed successfully!');

        // Test API access
        const hasAccessToken = !!(await oauthService.getAccessToken());
        console.log(
          `🔑 Access token obtained: ${hasAccessToken ? 'Yes' : 'No'}`
        );
      } else {
        console.log(`❌ OAuth flow failed: ${result.message}`);
      }
    } else {
      console.log('✅ Already authenticated, testing API access...');
      const hasAccessToken = !!(await oauthService.getAccessToken());
      console.log(
        `🔑 Access token available: ${hasAccessToken ? 'Yes' : 'No'}`
      );
    }

    console.log('🏁 Test completed');
    process.exit(0);
  } catch (error) {
    console.error('❌ OAuth test failed:', error);
    process.exit(1);
  }
}

// Run the test
testOAuthFlow();
