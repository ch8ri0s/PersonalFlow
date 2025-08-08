/**
 * Test script to check deduplication and company extraction functionality
 */

const { ContactDeduplicationService } = require('../src/services/contact/ContactDeduplicationService');
const { PromptManager } = require('../src/services/PromptManager');
const AIService = require('../src/services/AIService').default;

// Mock settings service for testing
class MockSettingsService {
  async getAll() {
    return {
      mistralApiKey: process.env.MISTRAL_API_KEY || null,
      openaiApiKey: process.env.OPENAI_API_KEY || null,
      anthropicApiKey: process.env.ANTHROPIC_API_KEY || null,
      aiModel: 'mistral' // or 'openai', 'anthropic'
    };
  }
}

// Mock contact service
class MockContactService {
  async findSimilarContacts(contactData) {
    // Mock existing contacts for testing
    return [
      {
        id: 'existing-1',
        first_name: 'John',
        last_name: 'Smith', 
        email: 'john.smith@acme.com',
        phone: '+1-555-0123',
        company: 'Acme Corp'
      },
      {
        id: 'existing-2',
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane@example.com',
        phone: '+1-555-0456',
        company: 'Example Inc'
      }
    ];
  }
}

async function testDeduplication() {
  console.log('🧪 Testing Contact Deduplication...\n');
  
  try {
    // Initialize services
    const settingsService = new MockSettingsService();
    const contactService = new MockContactService();
    const promptManager = new PromptManager();
    const aiService = new AIService(settingsService, null);
    
    await aiService.initialize();
    await promptManager.initialize();
    
    const deduplicationService = new ContactDeduplicationService(
      promptManager,
      aiService,
      contactService
    );

    // Test case 1: Obvious duplicate
    console.log('📋 Test 1: Obvious duplicate detection');
    const testContact1 = {
      firstName: 'John',
      lastName: 'Smith',
      emails: [{ id: '1', value: 'john.smith@acme.com', isPrimary: true }],
      phones: [{ id: '1', value: '+1-555-0123', isPrimary: true }],
      company: 'Acme Corp',
      jobTitle: 'Manager'
    };
    
    const result1 = await deduplicationService.checkForDuplicates(testContact1);
    console.log('Result:', JSON.stringify(result1, null, 2));
    
    // Test case 2: Near duplicate (name variation)
    console.log('\n📋 Test 2: Near duplicate with name variation');
    const testContact2 = {
      firstName: 'Jon', // Similar to John
      lastName: 'Smith',
      emails: [{ id: '1', value: 'j.smith@acme.com', isPrimary: true }],
      phones: [{ id: '1', value: '555-0123', isPrimary: true }],
      company: 'Acme Corporation', // Similar to Acme Corp
      jobTitle: 'Senior Manager'
    };
    
    const result2 = await deduplicationService.checkForDuplicates(testContact2);
    console.log('Result:', JSON.stringify(result2, null, 2));
    
    // Test case 3: No duplicate
    console.log('\n📋 Test 3: Unique contact (no duplicates)');
    const testContact3 = {
      firstName: 'Alice',
      lastName: 'Johnson',
      emails: [{ id: '1', value: 'alice.johnson@newtech.com', isPrimary: true }],
      phones: [{ id: '1', value: '+1-555-9999', isPrimary: true }],
      company: 'NewTech Solutions',
      jobTitle: 'CEO'
    };
    
    const result3 = await deduplicationService.checkForDuplicates(testContact3);
    console.log('Result:', JSON.stringify(result3, null, 2));
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('Stack:', error.stack);
  }
}

async function testCompanyExtraction() {
  console.log('\n🏢 Testing Company Auto-Extraction...\n');
  
  try {
    const settingsService = new MockSettingsService();
    const aiService = new AIService(settingsService, null);
    await aiService.initialize();
    
    // Test email domain extraction
    const testEmails = [
      'john.smith@microsoft.com',
      'jane@google.com', 
      'bob.jones@apple.com',
      'alice@unknown-startup.ai'
    ];
    
    console.log('📧 Testing domain-based company extraction:');
    testEmails.forEach(email => {
      const domain = email.split('@')[1];
      console.log(`${email} → ${domain} → [Company extraction needed]`);
    });
    
    // Test LLM-based company name cleaning/standardization
    const testCompanies = [
      'Microsoft Corp',
      'microsoft corporation',
      'MSFT',
      'Google LLC',
      'Alphabet Inc.',
      'Apple Inc',
      'Unknown Startup AI Ltd'
    ];
    
    console.log('\n🤖 Testing LLM-based company standardization:');
    for (const company of testCompanies) {
      try {
        const prompt = `Standardize this company name to its most common business format. Return only the clean company name: "${company}"`;
        const response = await aiService.generateResponse(prompt, {
          maxTokens: 50,
          temperature: 0.1,
          useLocal: false
        });
        
        if (response.success) {
          console.log(`"${company}" → "${response.data.response?.trim()}"` );
        } else {
          console.log(`"${company}" → ERROR: ${response.error}`);
        }
      } catch (error) {
        console.log(`"${company}" → ERROR: ${error.message}`);
      }
    }
    
  } catch (error) {
    console.error('❌ Company extraction test failed:', error.message);
  }
}

// Check API key configuration
function checkConfiguration() {
  console.log('⚙️ Configuration Check:');
  console.log(`Mistral API Key: ${process.env.MISTRAL_API_KEY ? '✅ Set' : '❌ Missing'}`);
  console.log(`OpenAI API Key: ${process.env.OPENAI_API_KEY ? '✅ Set' : '❌ Missing'}`);
  console.log(`Anthropic API Key: ${process.env.ANTHROPIC_API_KEY ? '✅ Set' : '❌ Missing'}`);
  
  if (!process.env.MISTRAL_API_KEY && !process.env.OPENAI_API_KEY && !process.env.ANTHROPIC_API_KEY) {
    console.log('\n⚠️  Warning: No API keys found. Tests will use local model fallback.');
    console.log('   Add API keys to .env file for better results.');
  }
  console.log('');
}

// Run tests
async function runTests() {
  console.log('🚀 PersonalFlow LLM & Deduplication Test Suite\n');
  
  checkConfiguration();
  await testDeduplication();
  await testCompanyExtraction();
  
  console.log('\n✅ Test suite completed!');
}

if (require.main === module) {
  runTests().catch(console.error);
}

module.exports = { testDeduplication, testCompanyExtraction };