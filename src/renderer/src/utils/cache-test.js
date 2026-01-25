// Quick test to verify cache invalidation works
// Run this in the browser console to test

async function testCacheInvalidation() {
  console.log('Testing cache invalidation...');

  // Get the unified data service
  const dataService = window.__unifiedDataService__;
  if (!dataService) {
    console.log('UnifiedDataService not available');
    return;
  }

  // Test contact cache invalidation
  console.log('1. Creating test contact...');
  const createResult = await dataService.createEntity('contact', {
    first_name: 'Test',
    last_name: 'Cache',
    emails: [{ value: 'test@cache.com', isPrimary: true }],
  });

  if (createResult) {
    console.log('2. Contact created, cache should be cleared');
    console.log('3. Contact ID:', createResult.id || createResult.contactId);

    // Test update
    setTimeout(async () => {
      console.log('4. Updating contact...');
      await dataService.updateEntity(
        'contact',
        createResult.id || createResult.contactId,
        {
          first_name: 'Updated',
        }
      );
      console.log('5. Contact updated, cache should be cleared again');

      // Test delete
      setTimeout(async () => {
        console.log('6. Deleting contact...');
        await dataService.deleteEntity(
          'contact',
          createResult.id || createResult.contactId
        );
        console.log('7. Contact deleted, cache should be cleared final time');
        console.log('Cache test complete!');
      }, 1000);
    }, 1000);
  } else {
    console.log('Failed to create test contact');
  }
}

// Export for console use
window.testCacheInvalidation = testCacheInvalidation;
