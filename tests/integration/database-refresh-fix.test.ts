/**
 * Database Refresh Fix Test
 *
 * Focused test to fix the triggerComprehensiveRefresh database initialization issue
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setupMockServices } from '../__mocks__/services';

describe('Database Refresh Fix', () => {
  let mockServiceSetup: ReturnType<typeof setupMockServices>;

  beforeEach(async () => {
    mockServiceSetup = setupMockServices();
  });

  it('should validate database service state after initialization', async () => {
    const { services } = mockServiceSetup;

    // Check initial state - should be false initially
    expect(services.DatabaseService.isConnected()).toBe(false);

    // Simulate initialization
    await mockServiceSetup.simulateServiceInitialization();

    // After initialization, should be true
    expect(services.DatabaseService.isConnected()).toBe(true);
  });

  it('should handle triggerComprehensiveRefresh after proper initialization', async () => {
    const { serviceManager } = mockServiceSetup;

    // Initialize services first
    await mockServiceSetup.simulateServiceInitialization();

    // Now triggerComprehensiveRefresh should work
    const result = await serviceManager.triggerComprehensiveRefresh();
    expect(result.success).toBe(true);
    expect(result.data).toBe('Refresh completed');
  });

  it('should throw proper error when database not initialized', async () => {
    const { serviceManager } = mockServiceSetup;

    // Don't initialize services - database should be disconnected
    try {
      await serviceManager.triggerComprehensiveRefresh();
      expect(false).toBe(true); // Should not reach here
    } catch (error) {
      expect(error.message).toBe('Database service not initialized');
    }
  });

  it('should handle setDatabaseConnected helper correctly', async () => {
    const { serviceManager } = mockServiceSetup;

    // Set database as connected using helper
    mockServiceSetup.setDatabaseConnected(true);

    // Should work now
    const result = await serviceManager.triggerComprehensiveRefresh();
    expect(result.success).toBe(true);

    // Set database as disconnected
    mockServiceSetup.setDatabaseConnected(false);

    // Should fail now
    try {
      await serviceManager.triggerComprehensiveRefresh();
      expect(false).toBe(true);
    } catch (error) {
      expect(error.message).toBe('Database service not initialized');
    }
  });
});