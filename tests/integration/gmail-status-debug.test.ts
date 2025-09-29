import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Gmail Status Debug Test
 *
 * This test focuses specifically on debugging why the Gmail connection status
 * returns {connected: false, email: undefined, lastSync: undefined} after
 * successful OAuth completion.
 */

// Mock the logger to capture debug information
const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
};

vi.mock('../../src/utils/logger', () => ({
  logger: mockLogger,
  logError: vi.fn(),
}));

// Mock keytar with detailed logging
const mockKeytar = {
  setPassword: vi
    .fn()
    .mockImplementation(async (service, account, password) => {
      console.log('🔑 Keytar setPassword called:', {
        service,
        account,
        passwordLength: password?.length,
      });
      return undefined;
    }),
  getPassword: vi.fn().mockImplementation(async (service, account) => {
    console.log('🔍 Keytar getPassword called:', { service, account });
    // Return stored credentials
    const storedData = JSON.stringify({
      access_token: 'mock_access_token_12345',
      refresh_token: 'mock_refresh_token_67890',
      scope: 'https://www.googleapis.com/auth/gmail.readonly',
      token_type: 'Bearer',
      expiry_date: Date.now() + 3600000,
      userEmail: 'test@gmail.com',
    });
    console.log('🔍 Keytar returning data:', {
      hasData: !!storedData,
      dataLength: storedData?.length,
    });
    return storedData;
  }),
  deletePassword: vi.fn().mockResolvedValue(undefined),
};

vi.mock('keytar', () => mockKeytar);

// Mock electron-store
const mockElectronStore = {
  get: vi.fn().mockImplementation((key) => {
    console.log('📦 Electron store get called:', { key });
    if (key === 'gmail-credentials') {
      const data = JSON.stringify({
        access_token: 'mock_access_token_12345',
        refresh_token: 'mock_refresh_token_67890',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
        userEmail: 'test@gmail.com',
      });
      console.log('📦 Electron store returning:', { hasData: !!data });
      return data;
    }
    return null;
  }),
  set: vi.fn().mockImplementation((key, value) => {
    console.log('📝 Electron store set called:', { key, hasValue: !!value });
  }),
  delete: vi.fn(),
  has: vi.fn().mockReturnValue(false),
};

vi.mock('electron-store', () => ({
  default: vi.fn().mockImplementation(() => mockElectronStore),
}));

// Mock Google APIs
vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: vi.fn().mockImplementation(() => ({
        generateAuthUrl: vi
          .fn()
          .mockReturnValue(
            'https://accounts.google.com/oauth/authorize?test=true'
          ),
        getToken: vi.fn().mockResolvedValue({
          tokens: {
            access_token: 'mock_access_token_12345',
            refresh_token: 'mock_refresh_token_67890',
            scope: 'https://www.googleapis.com/auth/gmail.readonly',
            token_type: 'Bearer',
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

vi.mock('electron', () => ({
  shell: { openExternal: vi.fn() },
}));

describe('Gmail Status Debug', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NODE_ENV = 'test';
    process.env.DISABLE_BIOMETRIC_AUTH = 'true';
    process.env.GOOGLE_CLIENT_ID = 'test_client_id';
    process.env.GOOGLE_CLIENT_SECRET = 'test_client_secret';
  });

  it('should debug the exact Gmail status flow', async () => {
    console.log('🧪 Starting Gmail status debug test...');

    // Import after mocks are set up
    const { GmailCredentialManager } = await import(
      '../../src/services/gmail/credentials/GmailCredentialManager'
    );
    const { GmailAuthenticationService } = await import(
      '../../src/services/gmail/GmailAuthenticationService'
    );

    console.log('📦 Creating credential manager...');
    const credentialManager = new GmailCredentialManager();

    console.log('🔐 Creating authentication service...');
    const authService = new GmailAuthenticationService();

    // Step 1: Initialize auth service
    console.log('🚀 Step 1: Initializing auth service...');
    await authService.initialize();

    // Step 2: Simulate OAuth callback
    console.log('📝 Step 2: Simulating OAuth callback...');
    await authService.handleOAuthCallback('test_authorization_code');

    // Step 3: Check credentials in memory
    console.log('💾 Step 3: Checking credentials in memory...');
    const inMemoryCredentials = credentialManager.getCredentials();
    const inMemoryEmail = credentialManager.getUserEmail();

    console.log('In-memory state:', {
      hasCredentials: !!inMemoryCredentials,
      email: inMemoryEmail,
      accessToken: inMemoryCredentials?.access_token?.substring(0, 20) + '...',
    });

    // Step 4: Get connection status
    console.log('📡 Step 4: Getting connection status...');
    const status = await authService.getConnectionStatus();

    console.log('Connection status:', {
      isConnected: status.isConnected,
      userEmail: status.userEmail,
      hasTokenExpiry: !!status.tokenExpiry,
      hasLastConnected: !!status.lastConnected,
    });

    // Step 5: Simulate the IPC handler mapping
    console.log('🔄 Step 5: Simulating IPC handler mapping...');
    const mappedStatus = {
      connected: status.isConnected,
      email: status.userEmail,
      lastSync: status.lastConnected,
    };

    console.log('Mapped status for frontend:', mappedStatus);

    // Step 6: Test credential loading separately
    console.log('🔄 Step 6: Testing credential loading separately...');
    const newCredentialManager = new GmailCredentialManager();

    console.log('Before loading - credentials:', {
      hasCredentials: !!newCredentialManager.getCredentials(),
      email: newCredentialManager.getUserEmail(),
    });

    await newCredentialManager.loadStoredCredentials();

    console.log('After loading - credentials:', {
      hasCredentials: !!newCredentialManager.getCredentials(),
      email: newCredentialManager.getUserEmail(),
    });

    const newStatus = await newCredentialManager.getConnectionStatus();
    console.log('New credential manager status:', {
      isConnected: newStatus.isConnected,
      userEmail: newStatus.userEmail,
    });

    // Verify the flow worked correctly
    expect(status.isConnected).toBe(true);
    expect(status.userEmail).toBe('test@gmail.com');
    expect(mappedStatus.connected).toBe(true);
    expect(mappedStatus.email).toBe('test@gmail.com');

    console.log('✅ Gmail status debug test completed successfully!');
  });

  it('should test the IPC handler directly', async () => {
    console.log('🧪 Testing IPC handler directly...');

    // Import and set up the service
    const { GmailService } = await import('../../src/services/gmail/index');
    const { registerGmailHandlers } = await import(
      '../../src/electron/handlers/gmailHandlers'
    );

    console.log('📦 Creating Gmail service...');
    const gmailService = new GmailService();

    // Mock the database service initialization
    vi.doMock('../../src/services/database/index', () => ({
      default: {
        getInstance: vi.fn().mockResolvedValue({
          prepare: vi.fn().mockReturnValue({
            all: vi.fn().mockReturnValue([]),
            get: vi.fn().mockReturnValue(null),
            run: vi.fn().mockReturnValue({ changes: 0 }),
          }),
        }),
      },
    }));

    await gmailService.initialize();

    // Simulate OAuth completion
    console.log('📝 Completing OAuth flow...');
    await gmailService.handleOAuthCallback('test_authorization_code');

    // Check service status
    console.log('📡 Checking service status...');
    const serviceStatus = await gmailService.getConnectionStatus();
    console.log('Service status:', {
      isConnected: serviceStatus.isConnected,
      userEmail: serviceStatus.userEmail,
    });

    // Set up IPC handlers
    console.log('🔌 Setting up IPC handlers...');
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

    const services = { gmailService };
    const registeredEvents = registerGmailHandlers(mockIpcMain, services);

    console.log('Registered events:', registeredEvents);
    console.log('Has getStatus handler:', !!getStatusHandler);

    // Call the IPC handler
    if (getStatusHandler) {
      console.log('📞 Calling IPC getStatus handler...');
      const ipcResult = await getStatusHandler();

      console.log('IPC result:', {
        success: ipcResult.success,
        connected: ipcResult.data?.connected,
        email: ipcResult.data?.email,
        hasLastSync: !!ipcResult.data?.lastSync,
        error: ipcResult.error,
      });

      expect(ipcResult.success).toBe(true);
      expect(ipcResult.data.connected).toBe(true);
      expect(ipcResult.data.email).toBe('test@gmail.com');
    } else {
      throw new Error('getStatus handler not found');
    }

    console.log('✅ IPC handler test completed successfully!');
  });

  it('should test the exact credential storage/retrieval flow', async () => {
    console.log('🧪 Testing credential storage/retrieval flow...');

    const { SecureStorage } = await import(
      '../../src/services/security/secureStorage'
    );

    console.log('📦 Creating secure storage...');
    const secureStorage = new SecureStorage({
      service: 'PersonalFlow-Gmail-Test',
    });

    // Test storing credentials
    console.log('💾 Testing credential storage...');
    const testCredentials = JSON.stringify({
      access_token: 'mock_access_token_12345',
      refresh_token: 'mock_refresh_token_67890',
      userEmail: 'test@gmail.com',
    });

    await secureStorage.setItem('gmail-credentials', testCredentials);

    // Test retrieving credentials
    console.log('🔍 Testing credential retrieval...');
    const retrievedCredentials =
      await secureStorage.getItem('gmail-credentials');

    console.log('Storage test results:', {
      stored: !!testCredentials,
      retrieved: !!retrievedCredentials,
      match: testCredentials === retrievedCredentials,
    });

    expect(retrievedCredentials).toBe(testCredentials);

    console.log('✅ Credential storage/retrieval test completed successfully!');
  });

  it('should capture all logs and identify the issue', async () => {
    console.log('🧪 Capturing all logs to identify the issue...');

    // Clear all mocks to start fresh
    vi.clearAllMocks();

    const { GmailAuthenticationService } = await import(
      '../../src/services/gmail/GmailAuthenticationService'
    );

    const authService = new GmailAuthenticationService();
    await authService.initialize();

    // Track all the mock calls
    console.log('📝 Completing OAuth callback...');
    await authService.handleOAuthCallback('test_authorization_code');

    console.log('📊 Mock call summary:');
    console.log(
      '- Keytar setPassword calls:',
      mockKeytar.setPassword.mock.calls.length
    );
    console.log(
      '- Keytar getPassword calls:',
      mockKeytar.getPassword.mock.calls.length
    );
    console.log(
      '- Electron store set calls:',
      mockElectronStore.set.mock.calls.length
    );
    console.log(
      '- Electron store get calls:',
      mockElectronStore.get.mock.calls.length
    );

    // Check the final status
    const finalStatus = await authService.getConnectionStatus();
    console.log('📡 Final status:', {
      isConnected: finalStatus.isConnected,
      userEmail: finalStatus.userEmail,
      hasTokenExpiry: !!finalStatus.tokenExpiry,
    });

    // Analyze logger calls
    console.log('📝 Logger info calls:', mockLogger.info.mock.calls.length);
    console.log('📝 Logger warn calls:', mockLogger.warn.mock.calls.length);
    console.log('📝 Logger error calls:', mockLogger.error.mock.calls.length);

    // Print some key log messages
    const relevantLogs = mockLogger.info.mock.calls
      .filter((call) => call[0] && call[0].includes('Gmail'))
      .map((call) => call[0]);

    console.log('🔍 Relevant log messages:');
    relevantLogs.forEach((log, index) => {
      console.log(`${index + 1}. ${log}`);
    });

    expect(finalStatus.isConnected).toBe(true);
    expect(finalStatus.userEmail).toBe('test@gmail.com');

    console.log('✅ Log capture test completed successfully!');
  });
});
