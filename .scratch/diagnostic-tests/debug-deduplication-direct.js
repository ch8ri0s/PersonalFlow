#!/usr/bin/env node

/**
 * Direct deduplication service test using actual production data formats
 * This will help identify exactly where the bug is occurring
 */

const path = require('path');

// Add proper TypeScript/ES module support
require('ts-node').register({
  project: path.join(__dirname, '../tsconfig.json'),
  transpileOnly: true,
  compilerOptions: {
    module: 'commonjs'
  }
});

async function testDeduplicationDirect() {
  try {
    console.log('🧪 DIRECT DEDUPLICATION SERVICE TEST');
    console.log('=====================================\n');

    // Import services (need to import after ts-node setup)
    const { ContactDeduplicationService } = require('../src/services/contact/ContactDeduplicationService');

    // Create mock contact service with real data
    const mockContactService = {
      async getAll() {
        return {
          success: true,
          data: [
            {
              id: '3cca2050-3968-49c9-ad99-e384647af540',
              first_name: 'Roger',
              last_name: 'Federer',
              display_name: 'Roger Federer',
              email: 'roger.federer@tennis.com',
              phone: '+41791234567',
              created_at: '1754240605448',
              updated_at: '1754240605448'
            }
          ]
        };
      }
    };

    // Test input (format from frontend form)
    const testInput = {
      firstName: 'Roger',
      lastName: 'Fedrer', // Intentional typo
      email: 'roger.fedrer@test.com',
      phone: '+41791234999'
    };

    console.log('1️⃣ Creating deduplication service...');
    const dedupService = new ContactDeduplicationService(mockContactService);

    console.log('2️⃣ Initializing service...');
    await dedupService.initialize();

    console.log('3️⃣ Testing duplicate detection...');
    console.log('Input data:', testInput);

    const result = await dedupService.checkForDuplicates(testInput);

    console.log('\n4️⃣ Results:');
    console.log('==========');
    console.log('Has duplicates:', result.hasDuplicates);
    console.log('Confidence:', result.confidence);
    console.log('Reasoning:', result.reasoning);
    console.log('Possible duplicates:', result.possibleDuplicates);

    if (result.possibleDuplicates && result.possibleDuplicates.length > 0) {
      console.log('\n✅ DUPLICATES FOUND:');
      result.possibleDuplicates.forEach((duplicate, index) => {
        console.log(`  ${index + 1}. ${duplicate.name} (${(duplicate.confidence * 100).toFixed(1)}%)`);
        console.log(`     Email: ${duplicate.email}`);
        console.log(`     Phone: ${duplicate.phone}`);
        console.log(`     Matching fields: ${duplicate.matchingFields?.join(', ')}`);
      });
    } else {
      console.log('\n❌ NO DUPLICATES FOUND - BUG CONFIRMED');
      console.log('Expected: Roger Fedrer should match Roger Federer with high confidence');
    }

  } catch (error) {
    console.error('❌ Test failed:', error);
    console.error('Stack:', error.stack);
  }
}

// Run the test
testDeduplicationDirect().then(() => {
  console.log('\n🧪 Direct test completed');
}).catch(error => {
  console.error('❌ Fatal error:', error);
  process.exit(1);
});