/**
 * Browser Debug Tool for Gmail Contact Modal Email Population
 * 
 * Run this in the browser developer console when PersonalFlow is open
 * to debug email population issues.
 */

console.log('🔍 Gmail Contact Modal Email Debug Tool Loaded');

// Test suggestion object
const createTestSuggestion = (email = 'test@example.com') => ({
  id: 'test-suggestion-' + Date.now(),
  name: 'Test User',
  email: email,
  frequency: 5,
  lastContact: new Date(),
  source: 'gmail',
  additionalData: {
    company: 'Test Company',
    suggestedFirstName: 'Test',
    suggestedLastName: 'User'
  },
  relevanceScore: 0.85,
  relationshipType: 'business'
});

// Debug functions to run in browser console
window.debugGmailModal = {
  
  // Test 1: Check if React is available
  checkReact: () => {
    console.log('🔍 Checking React...');
    const reactVersion = window.React?.version || 'Not found';
    console.log('React version:', reactVersion);
    return !!window.React;
  },

  // Test 2: Check if window.api is available
  checkAPI: () => {
    console.log('🔍 Checking window.api...');
    if (window.api) {
      console.log('✅ window.api is available');
      console.log('Available methods:', Object.keys(window.api));
      return true;
    } else {
      console.log('❌ window.api is NOT available');
      return false;
    }
  },

  // Test 3: Create a test suggestion
  createTestSuggestion,

  // Test 4: Check if modal component exists in React DevTools
  findModalComponent: () => {
    console.log('🔍 Looking for GmailContactModal component...');
    console.log('Please check React DevTools for GmailContactModal component');
    console.log('Look for props: open, suggestion, contactId');
  },

  // Test 5: Simulate the modal opening logic
  simulateModalOpen: (email = 'debug@test.com') => {
    console.log('🧪 Simulating modal open with email:', email);
    const testSuggestion = createTestSuggestion(email);
    
    console.log('Test suggestion object:', testSuggestion);
    console.log('Email in suggestion:', testSuggestion.email);
    
    // Check if we can access the modal state
    console.log('Check if ContactIntelligencePanel is accessible via React DevTools');
    console.log('Look for setSelectedGmailSuggestion and setGmailModalOpen functions');
    
    return testSuggestion;
  },

  // Test 6: Check form data binding
  checkFormBinding: () => {
    console.log('🔍 Checking form data binding...');
    console.log('In GmailContactModal, look for:');
    console.log('1. formData state object');
    console.log('2. formData.email value');
    console.log('3. setFormData function calls');
    console.log('4. Email input value={formData.email}');
  },

  // Test 7: Mock API response
  mockAPI: () => {
    if (window.api) {
      const originalGetContactDetail = window.api['gmail:getContactDetail'];
      
      window.api['gmail:getContactDetail'] = async (id) => {
        console.log('🔧 Mock API called with ID:', id);
        return {
          success: true,
          data: {
            id: id,
            email: 'mock@api.com',
            suggestedFields: {
              first_name: 'Mock',
              last_name: 'User',
              company: 'Mock Company'
            }
          }
        };
      };
      
      console.log('✅ API mocked. Now try opening the modal.');
      console.log('To restore original API:', 'window.api["gmail:getContactDetail"] = originalGetContactDetail');
      
      // Store original for restoration
      window.debugGmailModal.originalAPI = originalGetContactDetail;
    }
  },

  // Test 8: Restore original API
  restoreAPI: () => {
    if (window.debugGmailModal.originalAPI) {
      window.api['gmail:getContactDetail'] = window.debugGmailModal.originalAPI;
      console.log('✅ Original API restored');
    }
  },

  // Test 9: Check console for errors
  watchConsole: () => {
    console.log('🔍 Watching for console errors...');
    console.log('Open the modal and check for any errors in the console');
    console.log('Common issues:');
    console.log('- TypeError: Cannot read property email of undefined');
    console.log('- Missing dependency warnings in useEffect');
    console.log('- Failed to compile errors');
  },

  // Test 10: Debug checklist
  runFullDiagnostic: () => {
    console.log('🔬 Running full diagnostic...');
    console.log('==========================================');
    
    const react = window.debugGmailModal.checkReact();
    const api = window.debugGmailModal.checkAPI();
    
    console.log('\n📝 Diagnostic Results:');
    console.log('React available:', react ? '✅' : '❌');
    console.log('API available:', api ? '✅' : '❌');
    
    if (react && api) {
      console.log('\n🧪 Next steps:');
      console.log('1. Run: debugGmailModal.simulateModalOpen()');
      console.log('2. Open ContactIntelligencePanel in React DevTools');
      console.log('3. Look for selectedGmailSuggestion state');
      console.log('4. Check if email field appears in the modal');
      console.log('5. Run: debugGmailModal.mockAPI() to test with mock data');
    } else {
      console.log('\n❌ Prerequisites not met. Check React/API availability.');
    }
    
    console.log('\n🔧 Manual test:');
    console.log('1. Go to Gmail suggestions in the app');
    console.log('2. Click on a contact name to open modal');
    console.log('3. Check if email field is populated');
    console.log('4. Check browser console for errors');
  },

  // Test 11: Create test contact suggestion and log it
  testDirectUsage: () => {
    console.log('🧪 Testing direct modal usage...');
    const suggestion = createTestSuggestion('direct.test@example.com');
    
    console.log('Test this in React DevTools:');
    console.log('1. Find ContactIntelligencePanel component');
    console.log('2. Run in React DevTools console:');
    console.log(`$r.setState({
      selectedGmailSuggestion: ${JSON.stringify(suggestion, null, 2)},
      gmailModalOpen: true
    })`);
  }
};

// Auto-run diagnostic
console.log('\n🚀 Auto-running diagnostic...');
window.debugGmailModal.runFullDiagnostic();

console.log('\n📚 Available debug functions:');
console.log('debugGmailModal.checkReact()');
console.log('debugGmailModal.checkAPI()');
console.log('debugGmailModal.simulateModalOpen(email)');
console.log('debugGmailModal.mockAPI()');
console.log('debugGmailModal.restoreAPI()');
console.log('debugGmailModal.runFullDiagnostic()');
console.log('debugGmailModal.testDirectUsage()');

console.log('\n💡 Usage: Copy and paste this script into browser console, then run the functions above.'); 