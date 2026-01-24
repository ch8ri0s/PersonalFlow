// Test script to validate dark mode functionality
console.log('Running dark mode tests...');

// Test 1: Verify localStorage operations
function testLocalStorage() {
  console.log('\n--- Test 1: Testing localStorage operations ---');
  
  // Clear localStorage for testing
  localStorage.removeItem('darkMode');
  localStorage.removeItem('darkModeUserSet');
  console.log('localStorage cleared');
  
  // Verify initial state (should be based on system preference or default to light)
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  console.log(`System prefers dark mode: ${prefersDark}`);
  
  // Manually set dark mode and verify localStorage is updated
  console.log('Setting dark mode to TRUE');
  updateDarkMode(true, true);
  
  // Verify localStorage
  const storedDarkMode = localStorage.getItem('darkMode');
  console.log(`localStorage 'darkMode' value: ${storedDarkMode}`);
  console.log(`localStorage 'darkModeUserSet' value: ${localStorage.getItem('darkModeUserSet')}`);
  
  // Verify body class
  const hasDarkClass = document.body.classList.contains('dark-mode');
  console.log(`Body has dark-mode class: ${hasDarkClass}`);
  
  // Test toggle
  console.log('Setting dark mode to FALSE');
  updateDarkMode(false, true);
  
  // Verify localStorage again
  console.log(`localStorage 'darkMode' value after toggle: ${localStorage.getItem('darkMode')}`);
  
  // Verify body class again
  const stillHasDarkClass = document.body.classList.contains('dark-mode');
  console.log(`Body still has dark-mode class: ${stillHasDarkClass}`);
  
  // Overall test result
  const localStorageTestPassed = (
    localStorage.getItem('darkMode') === 'false' && 
    localStorage.getItem('darkModeUserSet') === 'true' && 
    !stillHasDarkClass
  );
  
  console.log(`Test 1 Result: ${localStorageTestPassed ? 'PASSED ✓' : 'FAILED ✗'}`);
  return localStorageTestPassed;
}

// Test 2: Check UI toggle interactions
function testUIToggles() {
  console.log('\n--- Test 2: Testing UI toggle interactions ---');
  
  // Reset to a known state
  localStorage.setItem('darkMode', 'false');
  document.body.classList.remove('dark-mode');
  
  // 1. Test quick toggle button
  const quickToggleBtn = document.getElementById('quickDarkModeToggle');
  const quickToggleIcon = quickToggleBtn?.querySelector('i');
  
  console.log('Initial quick toggle icon class:', quickToggleIcon?.className);
  console.log('Clicking quick toggle button...');
  
  // Simulate click
  if (quickToggleBtn) {
    quickToggleBtn.click();
    
    // Check icon changed
    console.log('Quick toggle icon class after click:', quickToggleIcon?.className);
    const iconChanged = quickToggleIcon?.classList.contains('fa-sun');
    console.log(`Icon switched to sun: ${iconChanged}`);
    
    // Check body class
    const bodyDark = document.body.classList.contains('dark-mode');
    console.log(`Body has dark-mode class: ${bodyDark}`);
  } else {
    console.log('Quick toggle button not found!');
  }
  
  // 2. Test settings toggle
  const settingsToggle = document.getElementById('darkModeToggle');
  
  if (settingsToggle) {
    console.log(`Settings toggle checked state: ${settingsToggle.checked}`);
    
    // Toggle it via click
    console.log('Toggling settings switch...');
    settingsToggle.checked = !settingsToggle.checked;
    
    // Dispatch change event
    const event = new Event('change');
    settingsToggle.dispatchEvent(event);
    
    // Check results
    console.log(`Settings toggle checked state after click: ${settingsToggle.checked}`);
    console.log(`Body has dark-mode class: ${document.body.classList.contains('dark-mode')}`);
  } else {
    console.log('Settings toggle not found!');
  }
  
  // Test result
  const quickToggleWorking = quickToggleBtn && 
    ((document.body.classList.contains('dark-mode') && quickToggleIcon?.classList.contains('fa-sun')) ||
     (!document.body.classList.contains('dark-mode') && quickToggleIcon?.classList.contains('fa-moon')));
    
  const settingsToggleWorking = settingsToggle && 
    ((settingsToggle.checked && document.body.classList.contains('dark-mode')) ||
     (!settingsToggle.checked && !document.body.classList.contains('dark-mode')));
    
  console.log(`Test 2 Result: ${(quickToggleWorking && settingsToggleWorking) ? 'PASSED ✓' : 'FAILED ✗'}`);
  return (quickToggleWorking && settingsToggleWorking);
}

// Test 3: Verify page load preference handling
function testPageLoadPreference() {
  console.log('\n--- Test 3: Testing page load preference handling ---');
  
  // Set a preference
  console.log('Setting dark mode preference to TRUE');
  localStorage.setItem('darkMode', 'true');
  
  // Simulate page reload by directly calling the check function
  console.log('Simulating page reload...');
  checkAndApplyDarkMode();
  
  // Check if preference was applied
  const bodyHasDarkClass = document.body.classList.contains('dark-mode');
  console.log(`Body has dark-mode class after reload: ${bodyHasDarkClass}`);
  
  // Quick toggle icon should be sun
  const quickToggleIcon = document.querySelector('#quickDarkModeToggle i');
  const iconIsSun = quickToggleIcon?.classList.contains('fa-sun');
  console.log(`Quick toggle icon is sun: ${iconIsSun}`);
  
  // Settings toggle should be checked
  const settingsChecked = document.getElementById('darkModeToggle')?.checked;
  console.log(`Settings toggle is checked: ${settingsChecked}`);
  
  // Test result
  const testPassed = bodyHasDarkClass && iconIsSun && settingsChecked;
  console.log(`Test 3 Result: ${testPassed ? 'PASSED ✓' : 'FAILED ✗'}`);
  return testPassed;
}

// Run all tests
function runAllTests() {
  console.log('==== DARK MODE FUNCTIONALITY TESTS ====');
  
  const test1 = testLocalStorage();
  const test2 = testUIToggles();
  const test3 = testPageLoadPreference();
  
  const allPassed = test1 && test2 && test3;
  
  console.log('\n==== TEST SUMMARY ====');
  console.log(`Test 1 (localStorage): ${test1 ? 'PASSED ✓' : 'FAILED ✗'}`);
  console.log(`Test 2 (UI Toggles): ${test2 ? 'PASSED ✓' : 'FAILED ✗'}`);
  console.log(`Test 3 (Page Load): ${test3 ? 'PASSED ✓' : 'FAILED ✗'}`);
  console.log(`\nOverall Result: ${allPassed ? 'ALL TESTS PASSED ✓' : 'SOME TESTS FAILED ✗'}`);
}

// Wait for the DOM to be fully loaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runAllTests);
} else {
  // DOM already loaded, run tests directly
  setTimeout(runAllTests, 1000); // Small delay to ensure all scripts have loaded
} 