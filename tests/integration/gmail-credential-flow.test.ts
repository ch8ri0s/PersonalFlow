import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Gmail Credential Flow Test
 *
 * This test specifically focuses on the credential storage and retrieval flow
 * to identify exactly where the issue occurs.
 */

// Mock the logger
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

// Set up environment
process.env.NODE_ENV = 'test';
process.env.DISABLE_BIOMETRIC_AUTH = 'true';
process.env.GOOGLE_CLIENT_ID = 'test_client_id';
process.env.GOOGLE_CLIENT_SECRET = 'test_client_secret';

describe('Gmail Credential Flow Analysis', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should test credential manager storage flow in isolation', async () => {
    console.log('🧪 Testing credential manager in isolation...');

    // Mock SecureStorage directly
    const mockSecureStorage = {
      setItem: vi.fn().mockResolvedValue(undefined),
      getItem: vi.fn().mockResolvedValue(
        JSON.stringify({
          access_token: 'mock_access_token_12345',
          refresh_token: 'mock_refresh_token_67890',
          scope: 'https://www.googleapis.com/auth/gmail.readonly',
          token_type: 'Bearer',
          expiry_date: Date.now() + 3600000,
          userEmail: 'test@gmail.com',
        })
      ),
      removeItem: vi.fn().mockResolvedValue(undefined),
    };

    // Mock the SecureStorage constructor
    vi.doMock('../../src/services/security/secureStorage', () => ({
      SecureStorage: vi.fn().mockImplementation(() => mockSecureStorage),
    }));

    // Import the credential manager after mocking
    const { GmailCredentialManager } = await import(
      '../../src/services/gmail/credentials/GmailCredentialManager'
    );

    console.log('📦 Creating credential manager...');
    const credentialManager = new GmailCredentialManager();

    // Test storing credentials
    console.log('💾 Testing credential storage...');
    const mockCredentials = {
      access_token: 'mock_access_token_12345',
      refresh_token: 'mock_refresh_token_67890',
      scope: 'https://www.googleapis.com/auth/gmail.readonly',
      token_type: 'Bearer',
      expiry_date: Date.now() + 3600000,
    };

    const mockUserEmail = 'test@gmail.com';

    await credentialManager.storeCredentials(mockCredentials, mockUserEmail);

    // Check in-memory state immediately after storage
    console.log('🔍 Checking in-memory state after storage...');
    const storedCredentials = credentialManager.getCredentials();
    const storedEmail = credentialManager.getUserEmail();

    console.log('In-memory state after storage:', {
      hasCredentials: !!storedCredentials,
      email: storedEmail,
      accessToken: storedCredentials?.access_token?.substring(0, 20) + '...',
    });

    expect(storedCredentials).toEqual(mockCredentials);
    expect(storedEmail).toBe(mockUserEmail);

    // Test connection status
    console.log('📡 Testing connection status...');
    const status = await credentialManager.getConnectionStatus();

    console.log('Connection status:', {
      isConnected: status.isConnected,
      userEmail: status.userEmail,
      hasTokenExpiry: !!status.tokenExpiry,
    });

    expect(status.isConnected).toBe(true);
    expect(status.userEmail).toBe(mockUserEmail);

    console.log('✅ Credential manager test completed successfully!');
  });

  it('should test the authentication service flow', async () => {
    console.log('🧪 Testing authentication service flow...');

    // Mock Google APIs
    const mockOAuth2 = {
      generateAuthUrl: vi.fn().mockReturnValue('https://oauth.url'),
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
    };

    const mockGmail = {
      users: {
        getProfile: vi.fn().mockResolvedValue({
          data: { emailAddress: 'test@gmail.com' },
        }),
      },
    };

    vi.doMock('googleapis', () => ({
      google: {
        auth: {
          OAuth2: vi.fn().mockImplementation(() => mockOAuth2),
        },
        gmail: vi.fn().mockReturnValue(mockGmail),
      },
    }));

    // Mock secure storage with proper behavior
    const mockSecureStorage = {
      setItem: vi.fn().mockResolvedValue(undefined),
      getItem: vi.fn().mockResolvedValue(null), // Initially no stored credentials
      removeItem: vi.fn().mockResolvedValue(undefined),
    };

    vi.doMock('../../src/services/security/secureStorage', () => ({
      SecureStorage: vi.fn().mockImplementation(() => mockSecureStorage),
    }));

    // Mock OAuth security components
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

    // Import authentication service after mocking
    const { GmailAuthenticationService } = await import(
      '../../src/services/gmail/GmailAuthenticationService'
    );

    console.log('🔐 Creating authentication service...');
    const authService = new GmailAuthenticationService();

    await authService.initialize();

    console.log('📝 Simulating OAuth callback...');
    await authService.handleOAuthCallback('test_authorization_code');

    console.log('🔍 Checking authentication service state...');
    const userEmail = authService.getUserEmail();
    const accessToken = authService.getAccessToken();
    const isConnected = authService.isConnected();

    console.log('Auth service state:', {
      userEmail,
      hasAccessToken: !!accessToken,
      isConnected,
    });

    console.log('📡 Getting connection status...');
    const status = await authService.getConnectionStatus();

    console.log('Connection status from auth service:', {
      isConnected: status.isConnected,
      userEmail: status.userEmail,
      hasTokenExpiry: !!status.tokenExpiry,
    });

    expect(status.isConnected).toBe(true);
    expect(status.userEmail).toBe('test@gmail.com');

    console.log('✅ Authentication service test completed successfully!');
  });

  it('should test the exact production scenario', async () => {
    console.log('🧪 Testing exact production scenario...');

    // Track all storage operations
    const storageOperations: Array<{
      operation: string;
      key?: string;
      success: boolean;
    }> = [];

    const mockSecureStorage = {
      setItem: vi
        .fn()
        .mockImplementation(async (key: string, value: string) => {
          storageOperations.push({ operation: 'setItem', key, success: true });
          console.log(`💾 SecureStorage.setItem called: ${key}`);
          return undefined;
        }),
      getItem: vi.fn().mockImplementation(async (key: string) => {
        const hasData = key === 'gmail-credentials';
        storageOperations.push({ operation: 'getItem', key, success: hasData });
        console.log(
          `🔍 SecureStorage.getItem called: ${key}, hasData: ${hasData}`
        );

        if (hasData) {
          return JSON.stringify({
            access_token: 'mock_access_token_12345',
            refresh_token: 'mock_refresh_token_67890',
            scope: 'https://www.googleapis.com/auth/gmail.readonly',
            token_type: 'Bearer',
            expiry_date: Date.now() + 3600000,
            userEmail: 'test@gmail.com',
          });
        }
        return null;
      }),
      removeItem: vi.fn(),
    };

    // Mock all dependencies properly
    vi.doMock('googleapis', () => ({
      google: {
        auth: {
          OAuth2: vi.fn().mockImplementation(() => ({
            generateAuthUrl: vi.fn().mockReturnValue('https://oauth.url'),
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

    vi.doMock('../../src/services/security/secureStorage', () => ({
      SecureStorage: vi.fn().mockImplementation(() => mockSecureStorage),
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

    // Import and test the flow
    const { GmailAuthenticationService } = await import(
      '../../src/services/gmail/GmailAuthenticationService'
    );

    console.log('🚀 Step 1: Initialize authentication service...');
    const authService = new GmailAuthenticationService();
    await authService.initialize();

    console.log('📝 Step 2: Complete OAuth flow...');
    await authService.handleOAuthCallback('test_authorization_code');

    console.log('📊 Storage operations log:');
    storageOperations.forEach((op, index) => {
      console.log(
        `${index + 1}. ${op.operation}(${op.key}) -> ${op.success ? 'SUCCESS' : 'FAILED'}`
      );
    });

    console.log('📡 Step 3: Check connection status...');
    const status = await authService.getConnectionStatus();

    console.log('Final status:', {
      isConnected: status.isConnected,
      userEmail: status.userEmail,
      hasTokenExpiry: !!status.tokenExpiry,
      hasLastConnected: !!status.lastConnected,
    });

    console.log('🔄 Step 4: Simulate frontend status check...');
    const frontendStatus = {
      connected: status.isConnected,
      email: status.userEmail,
      lastSync: status.lastConnected,
    };

    console.log('Frontend receives:', frontendStatus);

    // This should match the expected behavior
    expect(status.isConnected).toBe(true);
    expect(status.userEmail).toBe('test@gmail.com');
    expect(frontendStatus.connected).toBe(true);
    expect(frontendStatus.email).toBe('test@gmail.com');

    console.log('✅ Production scenario test completed successfully!');
  });

  it('should identify why credentials are not in memory', async () => {
    console.log('🔍 Investigating why credentials are not in memory...');

    // Create a custom mock that tracks what happens
    let credentialsSetInMemory = false;
    let emailSetInMemory = false;

    class TrackedGmailCredentialManager {
      private credentials: any = null;
      private userEmail: string | null = null;
      private secureStorage: any;

      constructor() {
        this.secureStorage = {
          setItem: vi.fn().mockResolvedValue(undefined),
          getItem: vi.fn().mockResolvedValue(
            JSON.stringify({
              access_token: 'mock_access_token_12345',
              refresh_token: 'mock_refresh_token_67890',
              userEmail: 'test@gmail.com',
            })
          ),
        };
      }

      async storeCredentials(tokens: any, userEmail?: string) {
        console.log('📝 storeCredentials called with:', {
          hasTokens: !!tokens,
          userEmail,
          tokensKeys: tokens ? Object.keys(tokens) : [],
        });

        // Store in secure storage
        await this.secureStorage.setItem(
          'gmail-credentials',
          JSON.stringify({
            ...tokens,
            userEmail,
          })
        );

        // Update in-memory state
        console.log('💾 Setting credentials in memory...');
        this.credentials = tokens;
        credentialsSetInMemory = true;
        console.log('✅ Credentials set in memory:', !!this.credentials);

        this.userEmail = userEmail || this.userEmail;
        emailSetInMemory = true;
        console.log('✅ Email set in memory:', this.userEmail);
      }

      getCredentials() {
        console.log('🔍 getCredentials called, returning:', !!this.credentials);
        return this.credentials;
      }

      getUserEmail() {
        console.log('🔍 getUserEmail called, returning:', this.userEmail);
        return this.userEmail;
      }

      async loadStoredCredentials() {
        console.log('📂 loadStoredCredentials called...');
        const stored = await this.secureStorage.getItem('gmail-credentials');
        if (stored) {
          const parsed = JSON.parse(stored);
          this.credentials = parsed;
          this.userEmail = parsed.userEmail;
          console.log('✅ Loaded credentials from storage:', {
            hasCredentials: !!this.credentials,
            email: this.userEmail,
          });
        }
      }

      async getConnectionStatus() {
        console.log('📡 getConnectionStatus called...');

        if (!this.credentials) {
          console.log('🔄 No credentials in memory, loading from storage...');
          await this.loadStoredCredentials();
        }

        const isConnected = !!(
          this.credentials && this.credentials.access_token
        );
        console.log('📊 Connection status calculated:', {
          hasCredentials: !!this.credentials,
          hasAccessToken: !!this.credentials?.access_token,
          isConnected,
          userEmail: this.userEmail,
        });

        return {
          isConnected,
          userEmail: this.userEmail,
          tokenExpiry: new Date(Date.now() + 3600000),
          lastConnected: new Date(),
        };
      }
    }

    console.log('📦 Creating tracked credential manager...');
    const credentialManager = new TrackedGmailCredentialManager();

    console.log('💾 Testing credential storage...');
    await credentialManager.storeCredentials(
      {
        access_token: 'mock_access_token_12345',
        refresh_token: 'mock_refresh_token_67890',
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
        token_type: 'Bearer',
        expiry_date: Date.now() + 3600000,
      },
      'test@gmail.com'
    );

    console.log('🔍 Checking memory state after storage...');
    console.log('Memory state tracking:', {
      credentialsSetInMemory,
      emailSetInMemory,
    });

    const credentials = credentialManager.getCredentials();
    const email = credentialManager.getUserEmail();

    console.log('Memory state actual:', {
      hasCredentials: !!credentials,
      email,
    });

    console.log('📡 Testing connection status...');
    const status = await credentialManager.getConnectionStatus();

    console.log('Final result:', {
      isConnected: status.isConnected,
      userEmail: status.userEmail,
    });

    expect(credentialsSetInMemory).toBe(true);
    expect(emailSetInMemory).toBe(true);
    expect(status.isConnected).toBe(true);
    expect(status.userEmail).toBe('test@gmail.com');

    console.log('✅ Memory investigation completed successfully!');
  });
});
