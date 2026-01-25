/**
 * Global test utilities and helper functions.
 * Provides factory functions for creating mock data and test fixtures.
 */

/**
 * Factory function to create a mock contact entity.
 */
export function createMockContact(overrides = {}) {
  return {
    id: global.crypto.randomUUID(),
    first_name: 'Test',
    last_name: 'User',
    email: 'test@example.com',
    phone: '555-1234',
    company: 'Test Company',
    job_title: 'Developer',
    notes: 'Test notes',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

/**
 * Register global test utilities.
 */
export function setupTestUtilities() {
  global.createMockContact = createMockContact;
}
