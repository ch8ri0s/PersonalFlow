#!/usr/bin/env node

/**
 * Debug script for Gmail Contact Modal Email Population
 * Tests various scenarios to identify email insertion issues
 */

console.log('🔍 Debugging Gmail Contact Modal Email Population\n');

// Test data scenarios
const testScenarios = [
  {
    name: 'Direct Suggestion (No ID)',
    suggestion: {
      name: 'John Doe',
      email: 'john.doe@example.com',
      frequency: 5,
      lastContact: new Date('2024-01-01T10:00:00Z'),
      source: 'gmail',
      additionalData: {
        company: 'Example Corp',
        suggestedFirstName: 'John',
        suggestedLastName: 'Doe'
      }
    },
    expectedEmail: 'john.doe@example.com',
    apiCall: false
  },
  {
    name: 'Suggestion with ID (API Success)',
    suggestion: {
      id: 'gmail-suggestion-1',
      name: 'Jane Smith',
      email: 'jane.smith@company.com',
      frequency: 3,
      lastContact: new Date('2024-01-01T10:00:00Z'),
      source: 'gmail',
      additionalData: {
        company: 'Tech Corp',
        suggestedFirstName: 'Jane',
        suggestedLastName: 'Smith'
      }
    },
    apiResponse: {
      success: true,
      data: {
        id: 'gmail-contact-1',
        email: 'api.email@company.com',
        suggestedFields: {
          first_name: 'Jane',
          last_name: 'Smith',
          company: 'Tech Corp'
        }
      }
    },
    expectedEmail: 'api.email@company.com',
    apiCall: true
  },
  {
    name: 'API Failure Fallback',
    suggestion: {
      id: 'gmail-suggestion-2',
      name: 'Bob Wilson',
      email: 'bob.wilson@fallback.com',
      frequency: 7,
      lastContact: new Date('2024-01-01T10:00:00Z'),
      source: 'gmail',
      additionalData: {
        company: 'Fallback Corp',
        suggestedFirstName: 'Bob',
        suggestedLastName: 'Wilson'
      }
    },
    apiResponse: {
      error: 'API failed'
    },
    expectedEmail: 'bob.wilson@fallback.com',
    apiCall: true,
    apiFails: true
  },
  {
    name: 'API Returns No Email',
    suggestion: {
      id: 'gmail-suggestion-3',
      name: 'Alice Brown',
      email: 'alice.brown@suggestion.com',
      frequency: 2,
      lastContact: new Date('2024-01-01T10:00:00Z'),
      source: 'gmail',
      additionalData: {
        company: 'No Email Corp',
        suggestedFirstName: 'Alice',
        suggestedLastName: 'Brown'
      }
    },
    apiResponse: {
      success: true,
      data: {
        id: 'gmail-contact-3',
        email: null, // No email from API
        suggestedFields: {
          first_name: 'Alice',
          last_name: 'Brown',
          company: 'No Email Corp'
        }
      }
    },
    expectedEmail: 'alice.brown@suggestion.com',
    apiCall: true
  }
];

// Simulate email population logic
function simulateEmailPopulation(scenario) {
  const { suggestion, apiResponse, apiCall, apiFails } = scenario;
  
  console.log(`\n📧 Testing: ${scenario.name}`);
  console.log(`   Suggestion email: ${suggestion.email || 'null'}`);
  
  let populatedEmail = '';
  
  // Simulate the actual logic from GmailContactModal
  const id = suggestion.id;
  
  if (!id) {
    // Direct suggestion without ID
    populatedEmail = suggestion.email || '';
    console.log(`   ✅ No ID - using suggestion email: ${populatedEmail}`);
  } else if (apiCall) {
    if (apiFails) {
      // API failed, use suggestion fallback
      populatedEmail = suggestion.email || '';
      console.log(`   ⚠️  API failed - fallback to suggestion: ${populatedEmail}`);
    } else if (apiResponse.success) {
      // API succeeded, use API email with suggestion fallback
      populatedEmail = apiResponse.data.email || suggestion.email || '';
      console.log(`   ✅ API success - using email: ${populatedEmail}`);
      if (!apiResponse.data.email) {
        console.log(`      ⬆️  API had no email, fell back to suggestion`);
      }
    } else {
      // API returned error, use suggestion fallback
      populatedEmail = suggestion.email || '';
      console.log(`   ⚠️  API error - fallback to suggestion: ${populatedEmail}`);
    }
  }
  
  const isCorrect = populatedEmail === scenario.expectedEmail;
  console.log(`   Expected: ${scenario.expectedEmail}`);
  console.log(`   Actual:   ${populatedEmail}`);
  console.log(`   Result:   ${isCorrect ? '✅ PASS' : '❌ FAIL'}`);
  
  return {
    scenario: scenario.name,
    expected: scenario.expectedEmail,
    actual: populatedEmail,
    passed: isCorrect
  };
}

// Run all test scenarios
console.log('Running email population simulation...\n');

const results = testScenarios.map(simulateEmailPopulation);

// Summary
console.log('\n📊 Summary:');
console.log('=' .repeat(50));

const passed = results.filter(r => r.passed).length;
const total = results.length;

console.log(`Tests passed: ${passed}/${total}`);

if (passed === total) {
  console.log('🎉 All email population scenarios work correctly!');
} else {
  console.log('❌ Some scenarios failed:');
  results.filter(r => !r.passed).forEach(result => {
    console.log(`   - ${result.scenario}: expected "${result.expected}", got "${result.actual}"`);
  });
}

// Check for common issues
console.log('\n🔧 Common Email Population Issues:');
console.log('-'.repeat(50));

console.log('1. Modal not re-rendering after data load');
console.log('   Solution: Ensure useEffect dependencies include suggestion and contactId');

console.log('\n2. Form state not updating');
console.log('   Solution: Check setFormData calls in loadContactDetail function');

console.log('\n3. API response structure mismatch');
console.log('   Solution: Verify API returns email in expected location (data.email)');

console.log('\n4. React component not displaying updated state');
console.log('   Solution: Check that email input value={formData.email}');

console.log('\n5. Prop passing issues');
console.log('   Solution: Ensure suggestion prop contains email field');

// Create test component example
console.log('\n🧪 Manual Test Component Example:');
console.log('-'.repeat(50));
console.log(`
// Test in browser console or create simple test component:
const testSuggestion = {
  name: 'Test User',
  email: 'test@example.com',
  frequency: 1,
  lastContact: new Date(),
  source: 'gmail',
  additionalData: {
    suggestedFirstName: 'Test',
    suggestedLastName: 'User'
  }
};

// Open modal with this suggestion and check if email appears
<GmailContactModal
  open={true}
  onOpenChange={() => {}}
  suggestion={testSuggestion}
  onContactAdded={() => {}}
/>
`);

console.log('\n🔍 Debug Checklist:');
console.log('-'.repeat(50));
console.log('□ Check browser dev tools for console errors');
console.log('□ Verify suggestion object contains email field');
console.log('□ Check if loadContactDetail is being called');
console.log('□ Verify setFormData is updating email field');
console.log('□ Check if email input has correct value binding');
console.log('□ Verify no TypeScript errors in modal component');
console.log('□ Test with different email formats');
console.log('□ Check if modal is using correct prop names (open vs isOpen)');

console.log('\n✅ Debug script completed. Check the issues above if emails are still not showing.'); 