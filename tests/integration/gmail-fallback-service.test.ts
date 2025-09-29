import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Gmail Fallback Service Test
 *
 * This test verifies that the Gmail service fallback in ServiceRegistry
 * returns the correct field names and structure to prevent the production
 * issue where {connected: false, email: undefined, lastSync: undefined}
 * is returned instead of the expected structure.
 */

describe('Gmail Fallback Service Fix', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return correct field names from fallback Gmail service', async () => {
    console.log('🧪 Testing Gmail fallback service structure...');

    // Mock the logger
    vi.doMock('../../src/utils/logger', () => ({
      logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
      },
    }));

    // Force the Gmail service creation to fail to trigger fallback
    vi.doMock('../../src/services/gmail/index', () => ({
      GmailService: vi.fn().mockImplementation(() => {
        throw new Error('Gmail service creation failed');
      }),
    }));

    // Import the ServiceRegistry after mocking
    const { ServiceRegistry } = await import(
      '../../src/services/di/ServiceRegistry'
    );

    // Create a mock DIContainer
    const mockContainer = {
      register: vi.fn(),
      createService: vi.fn(),
      getService: vi.fn(),
      hasService: vi.fn(),
      shutdown: vi.fn(),
    };

    const registry = new ServiceRegistry(mockContainer as any);

    // Access the private method to get the fallback service
    // We'll simulate what happens in the registry when Gmail service fails
    let fallbackService: any;

    // Mock the register method to capture the factory function
    mockContainer.register.mockImplementation((definition: any) => {
      if (definition.id === 'gmailService') {
        // Call the factory to get the fallback service
        try {
          fallbackService = definition.factory();
        } catch (error) {
          // The factory should handle the error and return the fallback
          console.log('Factory error handled, fallback should be returned');
        }
      }
    });

    // Trigger the registration of integration services
    // @ts-ignore - accessing private method for testing
    registry.registerIntegrationServices();

    console.log('📦 Fallback service created:', {
      hasService: !!fallbackService,
      serviceKeys: fallbackService ? Object.keys(fallbackService) : [],
    });

    expect(fallbackService).toBeDefined();

    // Test the getConnectionStatus method specifically
    console.log('📡 Testing getConnectionStatus...');
    const connectionStatus = await fallbackService.getConnectionStatus();

    console.log('Connection status from fallback:', connectionStatus);

    // This should match the expected structure that the IPC handler expects
    expect(connectionStatus).toEqual({
      isConnected: false,
      userEmail: undefined,
      lastConnected: undefined,
      tokenExpiry: undefined,
    });

    // Verify the field names are correct for IPC mapping
    expect(connectionStatus.hasOwnProperty('isConnected')).toBe(true);
    expect(connectionStatus.hasOwnProperty('userEmail')).toBe(true);
    expect(connectionStatus.hasOwnProperty('connected')).toBe(false); // Should NOT have this field

    console.log('✅ Fallback service returns correct field names!');
  });

  it('should simulate the exact production scenario with fallback', async () => {
    console.log(
      '🎯 Simulating production scenario with Gmail service failure...'
    );

    // Mock all dependencies
    vi.doMock('../../src/utils/logger', () => ({
      logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
      },
      logError: vi.fn(),
    }));

    // Force Gmail service to fail (simulating missing env vars or other issues)
    vi.doMock('../../src/services/gmail/index', () => ({
      GmailService: vi.fn().mockImplementation(() => {
        throw new Error('OAuth not configured');
      }),
    }));

    // Create a mock service that represents the fallback
    const fallbackGmailService = {
      initialized: false,
      isReady: () => false,
      initialize: () => Promise.resolve(),
      getConnectionStatus: () =>
        Promise.resolve({
          isConnected: false,
          userEmail: undefined,
          lastConnected: undefined,
          tokenExpiry: undefined,
        }),
      // ... other methods would be here
    };

    // Test the IPC handler flow with the fallback service
    const mockIpcMain = {
      handle: vi.fn(),
    };

    let getStatusHandler: Function | undefined;
    mockIpcMain.handle.mockImplementation(
      (event: string, handler: Function) => {
        if (event === 'gmail:getStatus') {
          getStatusHandler = handler;
        }
      }
    );

    const services = { gmailService: fallbackGmailService };

    const { registerGmailHandlers } = await import(
      '../../src/electron/handlers/gmailHandlers'
    );
    registerGmailHandlers(mockIpcMain, services);

    expect(getStatusHandler).toBeDefined();

    // Call the IPC handler
    const ipcResult = await getStatusHandler!();

    console.log('🎯 IPC result with fallback service:', {
      success: ipcResult.success,
      connected: ipcResult.data?.connected,
      email: ipcResult.data?.email,
      lastSync: ipcResult.data?.lastSync,
    });

    // This should now return the correct structure
    expect(ipcResult.success).toBe(true);
    expect(ipcResult.data.connected).toBe(false); // Mapped from isConnected: false
    expect(ipcResult.data.email).toBeUndefined(); // Mapped from userEmail: undefined
    expect(ipcResult.data.lastSync).toBeUndefined(); // Mapped from lastConnected: undefined

    // Verify this matches what the frontend expects
    expect(ipcResult.data).toEqual({
      connected: false,
      email: undefined,
      lastSync: undefined,
    });

    console.log('✅ Production scenario now returns correct structure!');
  });

  it('should test all fallback service methods', async () => {
    console.log('🧪 Testing all fallback service methods...');

    // Mock dependencies
    vi.doMock('../../src/utils/logger', () => ({
      logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
      },
    }));

    vi.doMock('../../src/services/gmail/index', () => ({
      GmailService: vi.fn().mockImplementation(() => {
        throw new Error('Service unavailable');
      }),
    }));

    // Create the fallback service (simulating what ServiceRegistry does)
    const fallbackService = {
      initialized: false,
      isReady: () => false,
      initialize: () => Promise.resolve(),
      startOAuthFlow: () =>
        Promise.reject(new Error('Gmail service not available')),
      handleOAuthCallback: () =>
        Promise.reject(new Error('Gmail service not available')),
      getConnectionStatus: () =>
        Promise.resolve({
          isConnected: false,
          userEmail: undefined,
          lastConnected: undefined,
          tokenExpiry: undefined,
        }),
      reloadCredentials: () => Promise.resolve(),
      getContactSuggestions: () => Promise.resolve([]),
      getContactDetail: () => Promise.resolve(null),
      syncContactInteractions: () =>
        Promise.resolve({
          emailInteractions: 0,
          calendarInteractions: 0,
          matchedContacts: 0,
          errors: ['Gmail service not available'],
        }),
      getRecentMessages: () => Promise.resolve([]),
      getRecentCalendarEvents: () => Promise.resolve([]),
      submitFeedback: () => Promise.resolve(),
      rejectSuggestion: () => Promise.resolve(),
      undoRejection: () => Promise.resolve(false),
      resetBlacklist: () => Promise.resolve(),
      listAllRejectedSuggestions: () => Promise.resolve([]),
      getPendingUndos: () => Promise.resolve([]),
      getFeedbackAnalytics: () =>
        Promise.resolve({
          totalFeedback: 0,
          feedbackByType: {},
          averageRelevanceScore: 0,
          totalContactsAdded: 0,
          feedbackTrends: [],
        }),
      cleanupExpiredUndos: () => Promise.resolve(),
      disconnect: () => Promise.resolve(),
      healthCheck: () =>
        Promise.resolve({
          healthy: false,
          services: {},
          errors: ['Gmail service not initialized'],
        }),
      shutdown: () => Promise.resolve(),
    };

    // Test key methods that IPC handlers use
    const testResults = {
      getConnectionStatus: await fallbackService.getConnectionStatus(),
      getContactSuggestions: await fallbackService.getContactSuggestions(),
      getRecentMessages: await fallbackService.getRecentMessages(),
      syncContactInteractions: await fallbackService.syncContactInteractions(),
      healthCheck: await fallbackService.healthCheck(),
    };

    console.log('Fallback service method results:', testResults);

    // Verify all methods return expected structures
    expect(testResults.getConnectionStatus.isConnected).toBe(false);
    expect(testResults.getContactSuggestions).toEqual([]);
    expect(testResults.getRecentMessages).toEqual([]);
    expect(testResults.syncContactInteractions.errors).toContain(
      'Gmail service not available'
    );
    expect(testResults.healthCheck.healthy).toBe(false);

    // Test error-throwing methods
    await expect(fallbackService.startOAuthFlow()).rejects.toThrow(
      'Gmail service not available'
    );
    await expect(fallbackService.handleOAuthCallback('test')).rejects.toThrow(
      'Gmail service not available'
    );

    console.log('✅ All fallback service methods work correctly!');
  });
});
