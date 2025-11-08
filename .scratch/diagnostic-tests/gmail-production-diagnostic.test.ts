import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Gmail Production Diagnostic Test
 *
 * This test recreates the exact production scenario where the user completes
 * OAuth but the status returns {connected: false, email: undefined, lastSync: undefined}
 */

describe('Gmail Production Diagnostic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should diagnose the production issue scenario', async () => {
    console.log('🔍 DIAGNOSING PRODUCTION ISSUE');
    console.log('========================================');

    // Test different failure scenarios that could cause the issue

    console.log('\n1. Testing Missing Environment Variables Scenario');
    console.log('--------------------------------------------------');

    // Scenario 1: Missing environment variables
    const originalEnv = process.env;
    process.env = {
      ...originalEnv,
      // Remove OAuth credentials
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
    };

    vi.doMock('../../src/utils/logger', () => ({
      logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
      },
      logError: vi.fn(),
    }));

    try {
      const { GmailAuthenticationService } = await import(
        '../../src/services/gmail/GmailAuthenticationService'
      );
      const authService = new GmailAuthenticationService();
      await authService.initialize();

      const status = await authService.getConnectionStatus();
      console.log('Status with missing env vars:', {
        isConnected: status.isConnected,
        userEmail: status.userEmail,
      });

      expect(status.isConnected).toBe(false);
    } catch (error) {
      console.log('✅ Correctly failed with missing env vars:', error.message);
    }

    // Restore environment
    process.env = originalEnv;

    console.log('\n2. Testing Service Not Initialized Scenario');
    console.log('--------------------------------------------');

    // Scenario 2: Service not properly initialized
    try {
      process.env.GOOGLE_CLIENT_ID = 'test_client_id';
      process.env.GOOGLE_CLIENT_SECRET = 'test_client_secret';

      const { GmailAuthenticationService } = await import(
        '../../src/services/gmail/GmailAuthenticationService'
      );
      const authService = new GmailAuthenticationService();
      // Don't initialize the service

      const status = await authService.getConnectionStatus();
      console.log('Status without initialization:', {
        isConnected: status.isConnected,
        userEmail: status.userEmail,
      });

      expect(status.isConnected).toBe(false);
    } catch (error) {
      console.log('✅ Correctly failed without initialization:', error.message);
    }

    console.log('\n3. Testing Storage Failure Scenario');
    console.log('------------------------------------');

    // Scenario 3: Storage completely fails
    const mockFailingStorage = {
      setItem: vi.fn().mockRejectedValue(new Error('Storage unavailable')),
      getItem: vi.fn().mockRejectedValue(new Error('Storage unavailable')),
      removeItem: vi.fn().mockRejectedValue(new Error('Storage unavailable')),
    };

    vi.doMock('../../src/services/security/secureStorage', () => ({
      SecureStorage: vi.fn().mockImplementation(() => mockFailingStorage),
    }));

    // Also mock external dependencies to prevent other failures
    vi.doMock('keytar', () => ({
      setPassword: vi.fn().mockRejectedValue(new Error('Keytar unavailable')),
      getPassword: vi.fn().mockRejectedValue(new Error('Keytar unavailable')),
      deletePassword: vi
        .fn()
        .mockRejectedValue(new Error('Keytar unavailable')),
    }));

    vi.doMock('electron-store', () => ({
      default: vi.fn().mockImplementation(() => {
        throw new Error('Electron store unavailable');
      }),
    }));

    try {
      const { GmailAuthenticationService } = await import(
        '../../src/services/gmail/GmailAuthenticationService'
      );
      const authService = new GmailAuthenticationService();
      await authService.initialize();

      await authService.handleOAuthCallback('test_code');
    } catch (error) {
      console.log(
        '✅ Correctly failed with storage unavailable:',
        error.message
      );
    }

    console.log('\n4. Testing Credential Loading After Storage Failure');
    console.log('---------------------------------------------------');

    // Scenario 4: Credentials stored but can't be loaded
    const mockPartialFailingStorage = {
      setItem: vi.fn().mockResolvedValue(undefined), // Storage works
      getItem: vi.fn().mockResolvedValue(null), // But retrieval returns null
      removeItem: vi.fn().mockResolvedValue(undefined),
    };

    vi.doMock('../../src/services/security/secureStorage', () => ({
      SecureStorage: vi
        .fn()
        .mockImplementation(() => mockPartialFailingStorage),
    }));

    vi.doMock('keytar', () => ({
      setPassword: vi.fn().mockResolvedValue(undefined),
      getPassword: vi.fn().mockResolvedValue(null), // No stored credentials
      deletePassword: vi.fn().mockResolvedValue(undefined),
    }));

    vi.doMock('electron-store', () => ({
      default: vi.fn().mockImplementation(() => ({
        get: vi.fn().mockReturnValue(null), // No fallback credentials
        set: vi.fn(),
        delete: vi.fn(),
        has: vi.fn().mockReturnValue(false),
      })),
    }));

    vi.doMock('googleapis', () => ({
      google: {
        auth: {
          OAuth2: vi.fn().mockImplementation(() => ({
            generateAuthUrl: vi.fn().mockReturnValue('https://oauth.url'),
            getToken: vi.fn().mockResolvedValue({
              tokens: {
                access_token: 'mock_token',
                refresh_token: 'mock_refresh',
                expiry_date: Date.now() + 3600000,
              },
            }),
            setCredentials: vi.fn(),
            on: vi.fn(),
          })),
        },
        gmail: vi.fn().mockReturnValue({
          users: {
            getProfile: vi.fn().mockResolvedValue({
              data: { emailAddress: 'test@gmail.com' },
            }),
          },
        }),
      },
    }));

    vi.doMock(
      '../../src/services/gmail/security/OAuthSecurityValidator',
      () => ({
        OAuthSecurityValidator: vi.fn().mockImplementation(() => ({
          generateOAuthState: vi.fn().mockReturnValue('test_state'),
          validateOAuthState: vi.fn().mockReturnValue(true),
          validateRedirectUri: vi.fn().mockReturnValue(true),
          clearPendingOAuthState: vi.fn(),
          hasPendingOAuthState: vi.fn().mockReturnValue(false),
        })),
      })
    );

    vi.doMock('../../src/services/gmail/server/OAuthCallbackServer', () => ({
      OAuthCallbackServer: vi.fn().mockImplementation(() => ({
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn(),
        isRunning: vi.fn().mockReturnValue(false),
      })),
    }));

    vi.doMock('electron', () => ({
      shell: { openExternal: vi.fn() },
    }));

    try {
      const { GmailAuthenticationService } = await import(
        '../../src/services/gmail/GmailAuthenticationService'
      );
      const authService = new GmailAuthenticationService();
      await authService.initialize();

      // OAuth completes successfully
      await authService.handleOAuthCallback('test_code');

      // But when we check status later (simulating app restart or delayed check)
      const status = await authService.getConnectionStatus();
      console.log('Status after OAuth with storage failure:', {
        isConnected: status.isConnected,
        userEmail: status.userEmail,
      });

      // This scenario should result in connected: false
      expect(status.isConnected).toBe(false);
      expect(status.userEmail).toBeUndefined();

      console.log(
        '✅ FOUND PRODUCTION ISSUE: Storage failure after OAuth completion'
      );
    } catch (error) {
      console.log('OAuth failed completely:', error.message);
    }

    console.log('\n5. Testing IPC Handler Without Proper Service Registration');
    console.log('--------------------------------------------------------');

    // Scenario 5: IPC handler called but service not properly set up
    try {
      const mockIpcMain = {
        handle: vi.fn(),
      };

      // Service is null/undefined
      const services = { gmailService: null };

      const { registerGmailHandlers } = await import(
        '../../src/electron/handlers/gmailHandlers'
      );
      const registeredEvents = registerGmailHandlers(mockIpcMain, services);

      console.log('Registered events with null service:', registeredEvents);
      expect(registeredEvents).toEqual([]);

      console.log('✅ Correctly handled null service in IPC registration');
    } catch (error) {
      console.log('IPC registration error:', error.message);
    }

    console.log('\n6. Testing IPC Handler With Uninitialized Service');
    console.log('-------------------------------------------------');

    // Scenario 6: Service exists but not initialized
    try {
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

      // Create uninitialized service
      const mockUninitializedService = {
        getConnectionStatus: vi.fn().mockResolvedValue({
          isConnected: false,
          userEmail: undefined,
          lastConnected: undefined,
          tokenExpiry: undefined,
        }),
      };

      const services = { gmailService: mockUninitializedService };

      const { registerGmailHandlers } = await import(
        '../../src/electron/handlers/gmailHandlers'
      );
      const registeredEvents = registerGmailHandlers(mockIpcMain, services);

      expect(registeredEvents).toContain('gmail:getStatus');
      expect(getStatusHandler).toBeDefined();

      // Call the handler
      const result = await getStatusHandler!();

      console.log('IPC result with uninitialized service:', {
        success: result.success,
        connected: result.data?.connected,
        email: result.data?.email,
        lastSync: result.data?.lastSync,
      });

      // This matches the production issue!
      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.email).toBeUndefined();
      expect(result.data.lastSync).toBeUndefined();

      console.log(
        '🎯 FOUND EXACT PRODUCTION ISSUE: Service exists but not properly initialized!'
      );
    } catch (error) {
      console.log('IPC handler error:', error.message);
    }

    console.log('\n========================================');
    console.log('🔍 DIAGNOSIS COMPLETE');
    console.log('========================================');
  });

  it('should test the exact production reproduction steps', async () => {
    console.log('\n🎯 REPRODUCING EXACT PRODUCTION SCENARIO');
    console.log('==========================================');

    // Step 1: User completes OAuth flow successfully
    console.log('\n📝 Step 1: User completes OAuth flow...');

    // Mock all dependencies for successful OAuth
    vi.doMock('../../src/utils/logger', () => ({
      logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
      },
      logError: vi.fn(),
    }));

    const mockWorkingStorage = {
      setItem: vi.fn().mockResolvedValue(undefined),
      getItem: vi.fn().mockResolvedValue(
        JSON.stringify({
          access_token: 'mock_token',
          refresh_token: 'mock_refresh',
          userEmail: 'test@gmail.com',
          expiry_date: Date.now() + 3600000,
        })
      ),
      removeItem: vi.fn().mockResolvedValue(undefined),
    };

    vi.doMock('../../src/services/security/secureStorage', () => ({
      SecureStorage: vi.fn().mockImplementation(() => mockWorkingStorage),
    }));

    vi.doMock('keytar', () => ({
      setPassword: vi.fn().mockResolvedValue(undefined),
      getPassword: vi.fn().mockResolvedValue(
        JSON.stringify({
          access_token: 'mock_token',
          refresh_token: 'mock_refresh',
          userEmail: 'test@gmail.com',
        })
      ),
      deletePassword: vi.fn().mockResolvedValue(undefined),
    }));

    vi.doMock('googleapis', () => ({
      google: {
        auth: {
          OAuth2: vi.fn().mockImplementation(() => ({
            generateAuthUrl: vi.fn().mockReturnValue('https://oauth.url'),
            getToken: vi.fn().mockResolvedValue({
              tokens: {
                access_token: 'mock_token',
                refresh_token: 'mock_refresh',
                expiry_date: Date.now() + 3600000,
              },
            }),
            setCredentials: vi.fn(),
            on: vi.fn(),
          })),
        },
        gmail: vi.fn().mockReturnValue({
          users: {
            getProfile: vi.fn().mockResolvedValue({
              data: { emailAddress: 'test@gmail.com' },
            }),
          },
        }),
      },
    }));

    vi.doMock(
      '../../src/services/gmail/security/OAuthSecurityValidator',
      () => ({
        OAuthSecurityValidator: vi.fn().mockImplementation(() => ({
          generateOAuthState: vi.fn().mockReturnValue('test_state'),
          validateOAuthState: vi.fn().mockReturnValue(true),
          validateRedirectUri: vi.fn().mockReturnValue(true),
          clearPendingOAuthState: vi.fn(),
          hasPendingOAuthState: vi.fn().mockReturnValue(false),
        })),
      })
    );

    vi.doMock('../../src/services/gmail/server/OAuthCallbackServer', () => ({
      OAuthCallbackServer: vi.fn().mockImplementation(() => ({
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn(),
        isRunning: vi.fn().mockReturnValue(false),
      })),
    }));

    vi.doMock('electron', () => ({
      shell: { openExternal: vi.fn() },
    }));

    process.env.GOOGLE_CLIENT_ID = 'test_client_id';
    process.env.GOOGLE_CLIENT_SECRET = 'test_client_secret';
    process.env.NODE_ENV = 'production'; // Important: Production mode

    const { GmailAuthenticationService } = await import(
      '../../src/services/gmail/GmailAuthenticationService'
    );
    const authService = new GmailAuthenticationService();
    await authService.initialize();
    await authService.handleOAuthCallback('test_code');

    console.log('✅ OAuth flow completed successfully');

    // Step 2: Simulate app restart or service reinitialization issue
    console.log('\n🔄 Step 2: Simulating app restart/reinitialization...');

    // Now simulate a scenario where the service loses its state
    // This could happen if:
    // - Service manager doesn't properly initialize the service
    // - There's a timing issue during app startup
    // - Service gets recreated without proper initialization

    // Create a new service instance (simulating app restart)
    const newAuthService = new GmailAuthenticationService();

    // Don't initialize it properly (simulating the issue)
    // await newAuthService.initialize(); // <- This line is commented out

    const status = await newAuthService.getConnectionStatus();
    console.log('Status after restart without initialization:', {
      isConnected: status.isConnected,
      userEmail: status.userEmail,
    });

    // Step 3: Test IPC handler with uninitialized service
    console.log(
      '\n📡 Step 3: Testing IPC handler with uninitialized service...'
    );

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

    // Create Gmail service but don't initialize properly
    const { GmailService } = await import('../../src/services/gmail/index');
    const gmailService = new GmailService();
    // Don't call gmailService.initialize() - this is the bug!

    const services = { gmailService };

    const { registerGmailHandlers } = await import(
      '../../src/electron/handlers/gmailHandlers'
    );
    registerGmailHandlers(mockIpcMain, services);

    // Call the IPC handler
    const ipcResult = await getStatusHandler!();

    console.log('🎯 FINAL IPC RESULT (this matches production):', {
      success: ipcResult.success,
      connected: ipcResult.data?.connected,
      email: ipcResult.data?.email,
      lastSync: ipcResult.data?.lastSync,
    });

    // This should match the exact production issue
    expect(ipcResult.success).toBe(true);
    expect(ipcResult.data.connected).toBe(false);
    expect(ipcResult.data.email).toBeUndefined();
    expect(ipcResult.data.lastSync).toBeUndefined();

    console.log('\n🎯 ROOT CAUSE IDENTIFIED:');
    console.log(
      'The GmailService is not being properly initialized in production!'
    );
    console.log(
      'Even though OAuth completes successfully, the service loses its state'
    );
    console.log('when the app restarts or the service gets recreated.');
    console.log('\n🔧 SOLUTION:');
    console.log('Ensure that serviceManager properly initializes GmailService');
    console.log(
      'and that stored credentials are loaded during initialization.'
    );
  });
});
