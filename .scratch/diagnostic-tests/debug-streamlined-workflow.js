#!/usr/bin/env node

/**
 * Test StreamlinedContactWorkflow to identify where deduplication breaks
 */

const path = require('path');

require('ts-node').register({
  project: path.join(__dirname, '../tsconfig.json'),
  transpileOnly: true,
  compilerOptions: {
    module: 'commonjs'
  }
});

async function testStreamlinedWorkflow() {
  try {
    console.log('🔄 STREAMLINED CONTACT WORKFLOW TEST');
    console.log('=====================================\n');

    const { StreamlinedContactWorkflow } = require('../src/services/contact/StreamlinedContactWorkflow');
    const { ContactDeduplicationService } = require('../src/services/contact/ContactDeduplicationService');
    const { ContactVectorDeduplicationService } = require('../src/services/contact/ContactVectorDeduplicationService');

    // Mock contact service with all necessary methods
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
      },
      async createContact(contactData) {
        return {
          success: true,
          data: {
            id: 'new-contact-id',
            ...contactData,
            created_at: Date.now(),
            updated_at: Date.now()
          }
        };
      },
      async create(contactData) {
        return this.createContact(contactData);
      }
    };

    // Mock company service
    const mockCompanyService = {
      async findOrCreateFromContactData() {
        return { success: true, data: null };
      }
    };

    // Mock knowledge graph service
    const mockKnowledgeGraphService = {
      async createContact() {
        return { success: true, data: { id: 'kg-contact-id' } };
      }
    };

    // Mock embedding service
    const mockEmbeddingService = {
      generateEmbedding: () => Promise.resolve([0.1, 0.2, 0.3]),
      isAvailable: () => false, // Disable for testing
      calculateSimilarity: () => 0.95
    };

    // Test input
    const testInput = {
      firstName: 'Roger',
      lastName: 'Fedrer', // Intentional typo
      email: 'roger.fedrer@test.com',
      phone: '+41791234999'
    };

    console.log('1️⃣ Creating services...');

    // Create deduplication services
    const dedupService = new ContactDeduplicationService(mockContactService);
    // Don't pass the vector service to avoid the bug
    const vectorDedupService = undefined;

    console.log('2️⃣ Initializing deduplication service...');
    await dedupService.initialize();

    // Create streamlined workflow
    const workflow = new StreamlinedContactWorkflow(
      mockContactService,
      mockCompanyService,
      mockKnowledgeGraphService,
      dedupService
    );

    console.log('3️⃣ Initializing workflow...');
    await workflow.initialize?.();

    console.log('4️⃣ Testing contact creation workflow...');
    console.log('Input data:', testInput);

    const result = await workflow.processContact(testInput);

    console.log('\n5️⃣ Workflow Results:');
    console.log('====================');
    console.log('Success:', result.success);
    console.log('Step:', result.data?.step);
    console.log('Duplicates found:', result.data?.duplicatesFound);
    console.log('Has duplicates:', result.data?.hasDuplicates);

    if (result.data?.duplicates && result.data.duplicates.length > 0) {
      console.log('\n✅ WORKFLOW DETECTED DUPLICATES:');
      result.data.duplicates.forEach((duplicate, index) => {
        console.log(`  ${index + 1}. ${duplicate.contact.first_name} ${duplicate.contact.last_name}`);
        console.log(`     Confidence: ${(duplicate.confidence * 100).toFixed(1)}%`);
        console.log(`     Reason: ${duplicate.reason}`);
      });
    } else {
      console.log('\n❌ WORKFLOW DID NOT DETECT DUPLICATES');
      console.log('This indicates the bug is in the workflow integration!');
    }

    // Additional debugging
    console.log('\n6️⃣ Debugging workflow details:');
    console.log('Full result structure:');
    console.log(JSON.stringify(result, null, 2));

  } catch (error) {
    console.error('❌ Workflow test failed:', error);
    console.error('Stack:', error.stack);
  }
}

testStreamlinedWorkflow().then(() => {
  console.log('\n🔄 Streamlined workflow test completed');
}).catch(error => {
  console.error('❌ Fatal workflow error:', error);
  process.exit(1);
});