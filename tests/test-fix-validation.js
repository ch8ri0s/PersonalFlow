#!/usr/bin/env node

/**
 * Test to validate that the deduplication bug fix works
 */

const path = require('path');

require('ts-node').register({
  project: path.join(__dirname, '../tsconfig.json'),
  transpileOnly: true,
  compilerOptions: {
    module: 'commonjs'
  }
});

async function testFixValidation() {
  try {
    console.log('✅ TESTING DEDUPLICATION BUG FIX');
    console.log('=================================\n');

    const { DIContainer } = require('../src/services/di/DIContainer');
    const { ServiceRegistry } = require('../src/services/di/ServiceRegistry');

    console.log('1️⃣ Testing service registration...');

    // Create DI container and registry
    const container = new DIContainer();
    const registry = new ServiceRegistry(container);

    // Register core services first
    await registry.registerAllServices();

    console.log('2️⃣ Checking if ContactDeduplicationService is available...');

    let dedupService;
    try {
      dedupService = await container.get('contactDeduplicationService');
      console.log('✅ ContactDeduplicationService found in registry');
    } catch (error) {
      console.log('❌ ContactDeduplicationService NOT FOUND:', error.message);
      return;
    }

    console.log('3️⃣ Testing service functionality...');

    if (dedupService) {
      // Test with minimal data
      const testContact = {
        firstName: 'Roger',
        lastName: 'Fedrer',
        email: 'roger.fedrer@test.com'
      };

      try {
        const result = await dedupService.checkForDuplicates(testContact);
        console.log('✅ Service callable - Result:', {
          hasDuplicates: result.hasDuplicates,
          confidence: result.confidence,
          reasoning: result.reasoning
        });

        if (result.reasoning && result.reasoning.includes('No deduplication strategies')) {
          console.log('❌ Service still has no strategies available');
        } else {
          console.log('✅ Service has strategies available');
        }

      } catch (error) {
        console.log('❌ Service call failed:', error.message);
      }
    }

  } catch (error) {
    console.error('❌ Fix validation failed:', error);
    console.error('Stack:', error.stack);
  }
}

testFixValidation().then(() => {
  console.log('\n✅ Fix validation completed');
}).catch(error => {
  console.error('❌ Fatal error:', error);
  process.exit(1);
});