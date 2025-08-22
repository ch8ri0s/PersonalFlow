/**
 * Validation Testing Utilities
 * 
 * Test comprehensive input validation to ensure security and robustness
 */

import { UnifiedKGValidator } from './UnifiedKGValidator';

export class ValidationTest {
  /**
   * Run comprehensive validation tests
   */
  static runTests(): void {
    console.log('🧪 Running UnifiedKG Validation Tests...');
    
    let passed = 0;
    let failed = 0;

    // Test valid queries
    const validQueries = [
      {
        entityType: 'contact',
        operation: 'get',
        description: 'Basic contact get'
      },
      {
        entityType: 'contact',
        operation: 'create',
        data: { name: 'John Doe', email: 'john@example.com' },
        description: 'Contact creation with data'
      },
      {
        entityType: 'contact',
        operation: 'update',
        id: '123',
        data: { name: 'Jane Doe' },
        description: 'Contact update with ID and data'
      },
      {
        entityType: 'contact',
        operation: 'search',
        searchTerm: 'john',
        description: 'Contact search with term'
      },
      {
        entityType: 'contact',
        operation: 'get',
        filters: { status: 'active' },
        relations: ['company'],
        sort: [{ field: 'created_at', direction: 'desc' }],
        limit: 50,
        offset: 0,
        description: 'Complex contact query with all optional fields'
      }
    ];

    // Test invalid queries
    const invalidQueries = [
      {
        query: null,
        expectedError: 'Query must be a non-null object',
        description: 'Null query'
      },
      {
        query: [],
        expectedError: 'Query must be a non-null object',
        description: 'Array instead of object'
      },
      {
        query: {},
        expectedError: 'Entity type is required',
        description: 'Missing required fields'
      },
      {
        query: { entityType: 'invalid', operation: 'get' },
        expectedError: 'Invalid entity type',
        description: 'Invalid entity type'
      },
      {
        query: { entityType: 'contact', operation: 'invalid' },
        expectedError: 'Invalid operation',
        description: 'Invalid operation'
      },
      {
        query: { entityType: 'contact', operation: 'update', data: { name: 'test' } },
        expectedError: 'ID is required for update operation',
        description: 'Update without ID'
      },
      {
        query: { entityType: 'contact', operation: 'create' },
        expectedError: 'Data is required for create operation',
        description: 'Create without data'
      },
      {
        query: { entityType: 'contact', operation: 'search' },
        expectedError: 'Search term is required',
        description: 'Search without term'
      },
      {
        query: { entityType: 'contact', operation: 'get', limit: 2000 },
        expectedError: 'Limit must be an integer between 1 and 1000',
        description: 'Limit too high'
      },
      {
        query: { entityType: 'contact', operation: 'get', offset: -1 },
        expectedError: 'Offset must be a non-negative integer',
        description: 'Negative offset'
      }
    ];

    // Test valid queries
    console.log('\n✅ Testing valid queries:');
    for (const test of validQueries) {
      const result = UnifiedKGValidator.validateQuery(test);
      if (result.isValid) {
        console.log(`  ✓ ${test.description}`);
        passed++;
      } else {
        console.log(`  ✗ ${test.description}: ${UnifiedKGValidator.formatErrors(result.errors)}`);
        failed++;
      }
    }

    // Test invalid queries
    console.log('\n❌ Testing invalid queries:');
    for (const test of invalidQueries) {
      const result = UnifiedKGValidator.validateQuery(test.query);
      if (!result.isValid && UnifiedKGValidator.formatErrors(result.errors).includes(test.expectedError)) {
        console.log(`  ✓ ${test.description}`);
        passed++;
      } else {
        console.log(`  ✗ ${test.description}: Expected "${test.expectedError}" but got "${UnifiedKGValidator.formatErrors(result.errors)}"`);
        failed++;
      }
    }

    // Test subscription validation
    console.log('\n📡 Testing subscription validation:');
    
    const validSubscriptions = [
      { entityType: 'contact', subscriberId: 'frontend-123' },
      { entityType: 'company', subscriberId: 'test-subscriber' }
    ];

    const invalidSubscriptions = [
      { query: {}, expectedError: 'Entity type is required', description: 'Missing entity type' },
      { query: { entityType: 'contact' }, expectedError: 'Subscriber ID is required', description: 'Missing subscriber ID' },
      { query: { entityType: 'invalid', subscriberId: 'test' }, expectedError: 'Invalid entity type', description: 'Invalid entity type' },
      { query: { entityType: 'contact', subscriberId: 'ab' }, expectedError: 'Subscriber ID must be between 3 and 100 characters', description: 'Subscriber ID too short' }
    ];

    for (const test of validSubscriptions) {
      const result = UnifiedKGValidator.validateSubscription(test);
      if (result.isValid) {
        console.log(`  ✓ Valid subscription: ${test.entityType}/${test.subscriberId}`);
        passed++;
      } else {
        console.log(`  ✗ Valid subscription failed: ${UnifiedKGValidator.formatErrors(result.errors)}`);
        failed++;
      }
    }

    for (const test of invalidSubscriptions) {
      const result = UnifiedKGValidator.validateSubscription(test.query);
      if (!result.isValid && UnifiedKGValidator.formatErrors(result.errors).includes(test.expectedError)) {
        console.log(`  ✓ ${test.description}`);
        passed++;
      } else {
        console.log(`  ✗ ${test.description}: Expected "${test.expectedError}" but got "${UnifiedKGValidator.formatErrors(result.errors)}"`);
        failed++;
      }
    }

    // Test data sanitization
    console.log('\n🧼 Testing data sanitization:');
    
    const testData = {
      name: '<script>alert("xss")</script>John Doe',
      email: 'john@example.com',
      notes: 'Some "quoted" text with \' single quotes',
      nested: {
        field: '<img src="x" onerror="alert(1)">',
        safe: 'normal text'
      }
    };

    const sanitized = UnifiedKGValidator.sanitizeQueryData(testData);
    
    if (!sanitized.name.includes('<script>') && !sanitized.nested.field.includes('<img')) {
      console.log('  ✓ XSS prevention working');
      passed++;
    } else {
      console.log('  ✗ XSS prevention failed');
      failed++;
    }

    if (sanitized.email === 'john@example.com' && sanitized.nested.safe === 'normal text') {
      console.log('  ✓ Safe data preserved');
      passed++;
    } else {
      console.log('  ✗ Safe data was modified incorrectly');
      failed++;
    }

    // Summary
    console.log(`\n🎯 Test Results: ${passed} passed, ${failed} failed`);
    
    if (failed === 0) {
      console.log('🎉 All validation tests passed!');
    } else {
      console.log('⚠️ Some validation tests failed. Please review the implementation.');
    }
  }
}

// Export for use in development/testing
export const runValidationTests = ValidationTest.runTests;