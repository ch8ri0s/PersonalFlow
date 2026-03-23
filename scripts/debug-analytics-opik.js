#!/usr/bin/env node

const { DatabaseService } = require('../src/services/DatabaseService');
const SettingsService = require('../src/services/SettingsService').default;
const { PostHogAnalyticsService } = require('../src/services/PostHogAnalyticsService');
const { OpikService } = require('../src/services/OpikService');
const { AnalyticsService } = require('../src/services/AnalyticsService');

async function debugAnalyticsOpik() {
  console.log('🔍 Debugging PostHog and Opik Configuration\n');

  try {
    // Initialize database
    console.log('1. Initializing database...');
    const db = new DatabaseService();
    await db.initialize();
    console.log('✅ Database initialized\n');

    // Initialize settings
    console.log('2. Initializing settings...');
    const settingsService = new SettingsService(db);
    await settingsService.initialize();
    console.log('✅ Settings initialized\n');

    // Check current settings
    console.log('3. Checking current settings...');
    const allSettings = await settingsService.getAll();
    
    console.log('Analytics Settings:');
    console.log('  - analyticsEnabled:', allSettings.analyticsEnabled || false);
    console.log('  - analyticsSettings.enabled:', allSettings.analyticsSettings?.enabled || false);
    console.log('  - posthogApiKey:', allSettings.posthogApiKey ? '[SET]' : '[NOT SET]');
    console.log('  - posthogHost:', allSettings.posthogHost || '[NOT SET]');
    
    console.log('\nOpik Settings:');
    console.log('  - opikEnabled:', allSettings.opikEnabled || false);
    console.log('  - opikApiKey:', allSettings.opikApiKey ? '[SET]' : '[NOT SET]');
    console.log('  - opikEndpoint:', allSettings.opikEndpoint || '[NOT SET]');
    console.log('  - opikProjectName:', allSettings.opikProjectName || '[NOT SET]');
    console.log('  - opikWorkspace:', allSettings.opikWorkspace || '[NOT SET]');

    console.log('\nEnvironment Variables:');
    console.log('  - POSTHOG_API_KEY:', process.env.POSTHOG_API_KEY ? '[SET]' : '[NOT SET]');
    console.log('  - POSTHOG_HOST:', process.env.POSTHOG_HOST || '[NOT SET]');
    console.log('  - OPIK_API_KEY:', process.env.OPIK_API_KEY ? '[SET]' : '[NOT SET]');
    console.log('  - OPIK_URL_OVERRIDE:', process.env.OPIK_URL_OVERRIDE || '[NOT SET]');
    console.log('  - OPIK_PROJECT_NAME:', process.env.OPIK_PROJECT_NAME || '[NOT SET]');
    console.log('  - OPIK_WORKSPACE:', process.env.OPIK_WORKSPACE || '[NOT SET]');

    // Test PostHog service
    console.log('\n4. Testing PostHog Analytics Service...');
    try {
      const postHogService = new PostHogAnalyticsService(settingsService);
      const initResult = await postHogService.initializeWithResult();
      console.log('PostHog Service Result:', initResult);
      
      if (initResult.success) {
        console.log('✅ PostHog service initialized successfully');
        
        // Try to track a test event
        const trackResult = await postHogService.trackEvent('debug_test_event', {
          test: true,
          timestamp: new Date().toISOString()
        });
        console.log('Test Event Result:', trackResult);
      } else {
        console.log('❌ PostHog service failed to initialize:', initResult.error);
      }
    } catch (error) {
      console.log('❌ PostHog service error:', error.message);
    }

    // Test legacy Analytics Service
    console.log('\n5. Testing Legacy Analytics Service...');
    try {
      const analyticsService = new AnalyticsService(settingsService);
      const initResult = await analyticsService.initialize();
      console.log('Analytics Service Result:', initResult);
      
      if (initResult) {
        console.log('✅ Analytics service initialized successfully');
        
        // Try to track a test event
        await analyticsService.track('debug_test_event', {
          test: true,
          timestamp: new Date().toISOString()
        });
        console.log('✅ Test event tracked successfully');
      } else {
        console.log('❌ Analytics service failed to initialize');
      }
    } catch (error) {
      console.log('❌ Analytics service error:', error.message);
    }

    // Test Opik service
    console.log('\n6. Testing Opik Service...');
    try {
      const opikService = new OpikService(settingsService);
      await opikService.initialize();
      console.log('✅ Opik service initialized');
      
      console.log('Opik enabled:', opikService.isEnabled());
      
      if (opikService.isEnabled()) {
        // Try to create a test trace
        const traceId = await opikService.createTrace(
          'debug-test',
          { test: 'input' },
          { debug: true },
          ['debug', 'test']
        );
        console.log('Test trace ID:', traceId);
        
        if (traceId) {
          await opikService.completeTrace(
            traceId,
            { test: 'output' },
            { success: true }
          );
          console.log('✅ Test trace completed successfully');
        }
      } else {
        console.log('ℹ️ Opik service is disabled');
      }
    } catch (error) {
      console.log('❌ Opik service error:', error.message);
    }

    console.log('\n7. Recommendations:');
    
    // PostHog recommendations
    if (!allSettings.analyticsEnabled && !allSettings.analyticsSettings?.enabled) {
      console.log('📋 PostHog Analytics:');
      console.log('   - Enable analytics in settings');
      console.log('   - Set PostHog API key (get from https://app.posthog.com/)');
      console.log('   - Consider setting POSTHOG_API_KEY environment variable');
    }
    
    // Opik recommendations
    if (!allSettings.opikEnabled) {
      console.log('📋 Opik LLM Observability:');
      console.log('   - Enable Opik in settings');
      console.log('   - Set Opik API key (get from https://www.comet.com/opik)');
      console.log('   - Configure project name and workspace');
      console.log('   - Consider setting OPIK_API_KEY environment variable');
    }

    // Component integration recommendations
    console.log('📋 Component Integration:');
    console.log('   - Import and use analytics hooks in ContactTable.tsx');
    console.log('   - Import and use analytics hooks in other UI components');
    console.log('   - Ensure AI service calls trigger Opik tracing');

    await db.shutdown();
    console.log('\n✅ Debug completed successfully');

  } catch (error) {
    console.error('❌ Debug failed:', error);
    process.exit(1);
  }
}

// Run the debug
debugAnalyticsOpik().catch(console.error); 