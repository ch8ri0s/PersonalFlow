#!/usr/bin/env node

const path = require('path');

// Test contact creation flow
async function testContactCreation() {
  console.log('🧪 Testing contact creation flow...\n');

  try {
    // Import required modules
    const { DatabaseService } = require('../src/services/DatabaseService');
    const { ContactService } = require('../src/services/ContactService');
    const { StreamlinedContactWorkflow } = require('../src/services/contact/StreamlinedContactWorkflow');
    const { CompanyService } = require('../src/services/company/CompanyService');
    const KnowledgeGraphService = require('../src/services/KnowledgeGraphService').default;
    const { ContactDeduplicationService } = require('../src/services/contact/ContactDeduplicationService');

    // Initialize database
    const dbPath = path.join(process.env.HOME, 'Library', 'Application Support', 'PersonalFlow', 'database.db');
    console.log(`📁 Using database at: ${dbPath}`);
    
    const db = new DatabaseService();
    await db.initialize(dbPath);

    // Initialize services
    console.log('🔧 Initializing services...');
    const contactService = new ContactService(db);
    const companyService = new CompanyService(db);
    const knowledgeGraphService = new KnowledgeGraphService(db);
    const deduplicationService = new ContactDeduplicationService(db);

    await contactService.initialize();
    await companyService.initialize();
    await knowledgeGraphService.initialize();

    // Initialize workflow
    const workflow = new StreamlinedContactWorkflow(
      contactService,
      companyService,
      knowledgeGraphService,
      deduplicationService
    );

    // Test data variations
    const testCases = [
      {
        name: 'Minimal Contact',
        data: {
          firstName: 'John',
          lastName: 'Doe'
        }
      },
      {
        name: 'Contact with Email',
        data: {
          firstName: 'Jane',
          lastName: 'Smith',
          emails: [{ value: 'jane.smith@example.com', isPrimary: true }]
        }
      },
      {
        name: 'Contact with Multiple Emails and Phones',
        data: {
          firstName: 'Bob',
          lastName: 'Wilson',
          emails: [
            { value: 'bob.wilson@work.com', isPrimary: true },
            { value: 'bob@personal.com', isPrimary: false }
          ],
          phones: [
            { value: '+1-555-123-4567', isPrimary: true, type: 'work' },
            { value: '+1-555-987-6543', isPrimary: false, type: 'mobile' }
          ]
        }
      },
      {
        name: 'Full Contact with Company',
        data: {
          firstName: 'Alice',
          lastName: 'Johnson',
          jobTitle: 'Software Engineer',
          company: 'Tech Corp',
          notes: 'Met at conference',
          emails: [{ value: 'alice@techcorp.com', isPrimary: true }],
          phones: [{ value: '+1-555-555-5555', isPrimary: true }],
          linkedinUrl: 'https://linkedin.com/in/alicejohnson'
        }
      },
      {
        name: 'Contact with Special Characters',
        data: {
          firstName: 'José',
          lastName: "O'Connor",
          emails: [{ value: 'josé.oconnor@éxample.com', isPrimary: true }],
          notes: 'Special chars test: àáâãäåæçèéêë'
        }
      }
    ];

    console.log('\n📋 Running test cases...\n');

    for (const testCase of testCases) {
      console.log(`\n🧪 Testing: ${testCase.name}`);
      console.log('Input data:', JSON.stringify(testCase.data, null, 2));

      try {
        // Test the streamlined workflow
        const result = await workflow.processContact(testCase.data, {
          backgroundMode: true,
          skipDuplicateCheck: true,
          createMissingCompanies: true
        });

        if (result.success) {
          console.log('✅ Workflow completed successfully');
          console.log(`Contact ID: ${result.data?.contactId}`);
          console.log(`Is New: ${result.data?.isNewContact}`);
          console.log(`Company ID: ${result.data?.companyId || 'none'}`);

          // Verify database storage
          const contactId = result.data?.contactId;
          if (contactId) {
            const savedContact = await contactService.getById(contactId);
            if (savedContact.success && savedContact.data) {
              console.log('✅ Contact successfully saved to database');
              console.log('Saved contact data:');
              console.log(`  Name: ${savedContact.data.first_name} ${savedContact.data.last_name}`);
              console.log(`  Display Name: ${savedContact.data.display_name}`);
              console.log(`  Notes: ${savedContact.data.notes || 'none'}`);
              console.log(`  Contact Methods: ${savedContact.data.methods?.length || 0}`);
              
              // Check contact methods
              if (savedContact.data.methods?.length > 0) {
                console.log('  Methods:');
                savedContact.data.methods.forEach(method => {
                  console.log(`    - ${method.method_type}/${method.subtype}: ${method.value} (primary: ${method.is_primary})`);
                });
              }
            } else {
              console.log('❌ Failed to retrieve saved contact from database');
            }
          }
        } else {
          console.log('❌ Workflow failed');
          console.log('Error:', result.error);
        }
      } catch (error) {
        console.log('❌ Test case failed with exception');
        console.log('Error:', error.message);
      }

      console.log('─'.repeat(50));
    }

    // Test edge cases
    console.log('\n🧪 Testing edge cases...\n');

    const edgeCases = [
      {
        name: 'Empty first name',
        data: { firstName: '', lastName: 'Test' },
        expectError: true
      },
      {
        name: 'Missing last name',
        data: { firstName: 'Test' },
        expectError: true
      },
      {
        name: 'Invalid email format',
        data: {
          firstName: 'Test',
          lastName: 'User',
          emails: [{ value: 'invalid-email', isPrimary: true }]
        },
        expectError: true
      },
      {
        name: 'Invalid phone format',
        data: {
          firstName: 'Test',
          lastName: 'User',
          phones: [{ value: 'abc', isPrimary: true }]
        },
        expectError: true
      }
    ];

    for (const edgeCase of edgeCases) {
      console.log(`\n🧪 Testing edge case: ${edgeCase.name}`);
      
      try {
        const result = await workflow.processContact(edgeCase.data, {
          backgroundMode: true,
          skipDuplicateCheck: true
        });

        if (edgeCase.expectError) {
          if (!result.success) {
            console.log('✅ Correctly rejected invalid data');
            console.log('Error:', result.error);
          } else {
            console.log('❌ Should have failed but succeeded');
          }
        } else {
          if (result.success) {
            console.log('✅ Edge case handled correctly');
          } else {
            console.log('❌ Unexpected failure');
            console.log('Error:', result.error);
          }
        }
      } catch (error) {
        if (edgeCase.expectError) {
          console.log('✅ Correctly threw exception for invalid data');
          console.log('Error:', error.message);
        } else {
          console.log('❌ Unexpected exception');
          console.log('Error:', error.message);
        }
      }

      console.log('─'.repeat(50));
    }

    // Test database queries to verify storage
    console.log('\n📊 Verifying database storage...');
    
    const allContacts = await contactService.getAll();
    if (allContacts.success) {
      console.log(`✅ Total contacts in database: ${allContacts.data?.length || 0}`);
      
      // Show recent contacts
      const recentContacts = (allContacts.data || []).slice(-3);
      console.log('\nRecent contacts:');
      recentContacts.forEach(contact => {
        console.log(`  - ${contact.first_name} ${contact.last_name} (${contact.id})`);
        console.log(`    Methods: ${contact.methods?.length || 0}`);
      });
    } else {
      console.log('❌ Failed to retrieve contacts from database');
    }

    // Close database
    await db.shutdown();
    console.log('\n✨ Contact creation testing completed!');

  } catch (error) {
    console.error('❌ Test failed with error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

// Run the test
testContactCreation().then(() => {
  console.log('\n🎉 All tests completed!');
  process.exit(0);
}).catch(error => {
  console.error('❌ Test suite failed:', error.message);
  process.exit(1);
});