import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GmailService } from '../../src/services/gmail/index';
import { registerGmailHandlers } from '../../src/electron/handlers/gmailHandlers';
import {
  createSuccessResult,
  createErrorResult,
} from '../../src/utils/ipcErrorHandler';

/**
 * Gmail Service Integration Test Suite
 *
 * This test suite validates the integration between the Gmail service layer
 * and the IPC handlers to identify where the authentication status gets lost
 * in the service-to-frontend communication.
 */

// Mock dependencies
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
        revokeCredentials: vi.fn(),
        refreshAccessToken: vi.fn(),
        on: vi.fn(),
      })),
    },
    gmail: vi.fn().mockReturnValue({
      users: {
        getProfile: vi.fn().mockResolvedValue({
          data: {
            emailAddress: 'test@gmail.com',
          },
        }),
      },
    }),
  },
}));

vi.mock('keytar', () => ({
  setPassword: vi.fn().mockResolvedValue(undefined),
  getPassword: vi.fn().mockResolvedValue(null),
  deletePassword: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('electron-store', () => ({
  default: vi.fn().mockImplementation(() => ({
    get: vi.fn().mockReturnValue(null),
    set: vi.fn(),
    delete: vi.fn(),
    has: vi.fn().mockReturnValue(false),
  })),
}));

vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

describe('Gmail Service Integration', () => {
  let gmailService: GmailService;
  let mockIpcMain: any;
  let ipcHandlers: Map<string, Function>;

  const originalEnv = process.env;

  beforeEach(async () => {
    vi.clearAllMocks();

    // Set up test environment
    process.env = {
      ...originalEnv,
      GOOGLE_CLIENT_ID: 'test_client_id_123.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'test_client_secret_GOCSPX-abc123',
      GOOGLE_REDIRECT_URI: 'http://localhost:8080/auth/google/callback',
      NODE_ENV: 'test',
      DISABLE_BIOMETRIC_AUTH: 'true',
    };

    // Initialize Gmail service
    gmailService = new GmailService();

    // Mock IPC main
    ipcHandlers = new Map();
    mockIpcMain = {
      handle: vi.fn().mockImplementation((event: string, handler: Function) => {
        ipcHandlers.set(event, handler);
      }),
      removeHandler: vi.fn(),
    };

    // Mock database service for ContactEmailMatcher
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
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.clearAllMocks();
  });

  describe('Service Initialization', () => {
    it('should initialize Gmail service successfully', async () => {
      expect(gmailService).toBeDefined();

      const healthCheck = await gmailService.healthCheck();
      expect(healthCheck).toBeDefined();
      expect(healthCheck.services).toBeDefined();
    });

    it('should register IPC handlers successfully', () => {
      const services = { gmailService };
      const registeredEvents = registerGmailHandlers(mockIpcMain, services);

      expect(registeredEvents).toContain('gmail:getStatus');
      expect(registeredEvents).toContain('gmail:startOAuth');
      expect(registeredEvents).toContain('gmail:disconnect');
      expect(registeredEvents).toContain('gmail:forceReloadCredentials');

      expect(mockIpcMain.handle).toHaveBeenCalledTimes(registeredEvents.length);
    });
  });

  describe('OAuth Flow Integration', () => {
    it('should complete OAuth flow through service layer', async () => {
      // Step 1: Start OAuth flow
      const authUrl = await gmailService.startOAuthFlow();
      expect(authUrl).toContain('https://accounts.google.com/oauth/authorize');

      // Step 2: Handle OAuth callback
      await gmailService.handleOAuthCallback('test_authorization_code');

      // Step 3: Check connection status
      const status = await gmailService.getConnectionStatus();
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@gmail.com');
    });

    it('should handle OAuth flow through IPC handlers', async () => {
      const services = { gmailService };
      registerGmailHandlers(mockIpcMain, services);

      // Test startOAuth handler
      const startOAuthHandler = ipcHandlers.get('gmail:startOAuth');
      expect(startOAuthHandler).toBeDefined();

      const authResult = await startOAuthHandler();
      expect(authResult.success).toBe(true);
      expect(authResult.data).toContain(
        'https://accounts.google.com/oauth/authorize'
      );

      // Simulate OAuth completion
      await gmailService.handleOAuthCallback('test_authorization_code');

      // Test getStatus handler
      const getStatusHandler = ipcHandlers.get('gmail:getStatus');
      expect(getStatusHandler).toBeDefined();

      const statusResult = await getStatusHandler();
      expect(statusResult.success).toBe(true);
      expect(statusResult.data.connected).toBe(true);
      expect(statusResult.data.email).toBe('test@gmail.com');
    });
  });

  describe('Status Retrieval Flow', () => {
    beforeEach(async () => {
      // Set up authenticated state
      await gmailService.handleOAuthCallback('test_authorization_code');
    });

    it('should return correct status from service layer', async () => {
      const status = await gmailService.getConnectionStatus();

      expect(status).toEqual({
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: expect.any(Date),
        tokenExpiry: expect.any(Date),
      });
    });

    it('should map status correctly in IPC handler', async () => {
      const services = { gmailService };
      registerGmailHandlers(mockIpcMain, services);

      const getStatusHandler = ipcHandlers.get('gmail:getStatus');
      const result = await getStatusHandler();

      expect(result).toEqual({
        success: true,
        data: {
          connected: true,
          email: 'test@gmail.com',
          lastSync: expect.any(Date),
        },
        message: undefined,
      });
    });

    it('should handle missing authentication correctly', async () => {
      // Create new service without authentication
      const unauthenticatedService = new GmailService();
      await unauthenticatedService.initialize();

      const status = await unauthenticatedService.getConnectionStatus();

      expect(status.isConnected).toBe(false);
      expect(status.userEmail).toBeUndefined();

      // Test through IPC handler
      const services = { gmailService: unauthenticatedService };
      registerGmailHandlers(mockIpcMain, services);

      const getStatusHandler = ipcHandlers.get('gmail:getStatus');
      const result = await getStatusHandler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.email).toBeUndefined();
    });
  });

  describe('Credential Reload Flow', () => {
    it('should handle force reload through service', async () => {
      // Set up initial authentication
      await gmailService.handleOAuthCallback('test_authorization_code');

      let status = await gmailService.getConnectionStatus();
      expect(status.isConnected).toBe(true);

      // Force reload credentials
      await gmailService.reloadCredentials();

      status = await gmailService.getConnectionStatus();
      expect(status.isConnected).toBe(true);
      expect(status.userEmail).toBe('test@gmail.com');
    });

    it('should handle force reload through IPC handler', async () => {
      // Set up authentication
      await gmailService.handleOAuthCallback('test_authorization_code');

      const services = { gmailService };
      registerGmailHandlers(mockIpcMain, services);

      const forceReloadHandler = ipcHandlers.get(
        'gmail:forceReloadCredentials'
      );
      expect(forceReloadHandler).toBeDefined();

      const reloadResult = await forceReloadHandler();
      expect(reloadResult.success).toBe(true);
      expect(reloadResult.data.connected).toBe(true);
      expect(reloadResult.data.email).toBe('test@gmail.com');
    });
  });

  describe('Service State Consistency', () => {
    it('should maintain consistent state across service calls', async () => {
      // Complete OAuth flow
      await gmailService.handleOAuthCallback('test_authorization_code');

      // Multiple status checks should return consistent results
      const status1 = await gmailService.getConnectionStatus();
      const status2 = await gmailService.getConnectionStatus();
      const status3 = await gmailService.getConnectionStatus();

      expect(status1).toEqual(status2);
      expect(status2).toEqual(status3);
      expect(status1.isConnected).toBe(true);
      expect(status1.userEmail).toBe('test@gmail.com');
    });

    it('should maintain state consistency between service and IPC layers', async () => {
      // Set up authentication
      await gmailService.handleOAuthCallback('test_authorization_code');

      // Get status directly from service
      const serviceStatus = await gmailService.getConnectionStatus();

      // Get status through IPC handler
      const services = { gmailService };
      registerGmailHandlers(mockIpcMain, services);

      const getStatusHandler = ipcHandlers.get('gmail:getStatus');
      const ipcResult = await getStatusHandler();

      // Compare the results
      expect(serviceStatus.isConnected).toBe(ipcResult.data.connected);
      expect(serviceStatus.userEmail).toBe(ipcResult.data.email);
    });
  });

  describe('Error Handling', () => {
    it('should handle service errors in IPC handlers', async () => {
      // Mock service to throw error
      const errorGmailService = {
        getConnectionStatus: vi
          .fn()
          .mockRejectedValue(new Error('Service error')),
      };

      const services = { gmailService: errorGmailService };
      registerGmailHandlers(mockIpcMain, services);

      const getStatusHandler = ipcHandlers.get('gmail:getStatus');
      const result = await getStatusHandler();

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle missing service gracefully', async () => {
      const services = { gmailService: null };
      const registeredEvents = registerGmailHandlers(mockIpcMain, services);

      expect(registeredEvents).toEqual([]);
      expect(mockIpcMain.handle).not.toHaveBeenCalled();
    });
  });

  describe('Real-world Scenario Simulation', () => {
    it('should simulate the exact production issue', async () => {
      console.log('🔍 Simulating production issue...');

      // Step 1: Complete OAuth flow (this works)
      console.log('📝 Step 1: Completing OAuth flow...');
      await gmailService.handleOAuthCallback('test_authorization_code');

      const directStatus = await gmailService.getConnectionStatus();
      console.log('Direct service status:', {
        isConnected: directStatus.isConnected,
        userEmail: directStatus.userEmail,
      });

      expect(directStatus.isConnected).toBe(true);
      expect(directStatus.userEmail).toBe('test@gmail.com');

      // Step 2: Register IPC handlers
      console.log('🔌 Step 2: Registering IPC handlers...');
      const services = { gmailService };
      const registeredEvents = registerGmailHandlers(mockIpcMain, services);

      expect(registeredEvents).toContain('gmail:getStatus');

      // Step 3: Call IPC handler (this is what the frontend does)
      console.log('📡 Step 3: Calling IPC handler...');
      const getStatusHandler = ipcHandlers.get('gmail:getStatus');
      const ipcResult = await getStatusHandler();

      console.log('IPC handler result:', {
        success: ipcResult.success,
        connected: ipcResult.data?.connected,
        email: ipcResult.data?.email,
        error: ipcResult.error,
      });

      // This should match the direct service call
      expect(ipcResult.success).toBe(true);
      expect(ipcResult.data.connected).toBe(true);
      expect(ipcResult.data.email).toBe('test@gmail.com');

      // Step 4: Simulate app restart and check persistence
      console.log('🔄 Step 4: Simulating app restart...');

      // Create new service instance
      const newGmailService = new GmailService();

      // Mock credential loading for the new instance
      const keytar = await import('keytar');
      vi.mocked(keytar.getPassword).mockResolvedValue(
        JSON.stringify({
          access_token: 'mock_access_token_12345',
          refresh_token: 'mock_refresh_token_67890',
          scope: 'https://www.googleapis.com/auth/gmail.readonly',
          token_type: 'Bearer',
          expiry_date: Date.now() + 3600000,
          userEmail: 'test@gmail.com',
        })
      );

      await newGmailService.initialize();

      const restartStatus = await newGmailService.getConnectionStatus();
      console.log('Status after restart:', {
        isConnected: restartStatus.isConnected,
        userEmail: restartStatus.userEmail,
      });

      // This should still be connected
      expect(restartStatus.isConnected).toBe(true);
      expect(restartStatus.userEmail).toBe('test@gmail.com');

      console.log('✅ Production issue simulation completed successfully!');
    });

    it('should identify the exact point where authentication is lost', async () => {
      console.log('🔍 Identifying authentication loss point...');

      const checkpoints = [];

      // Checkpoint 1: After OAuth callback
      await gmailService.handleOAuthCallback('test_authorization_code');
      const checkpoint1 = await gmailService.getConnectionStatus();
      checkpoints.push({
        name: 'After OAuth callback',
        isConnected: checkpoint1.isConnected,
        userEmail: checkpoint1.userEmail,
      });

      // Checkpoint 2: Force reload credentials
      await gmailService.reloadCredentials();
      const checkpoint2 = await gmailService.getConnectionStatus();
      checkpoints.push({
        name: 'After force reload',
        isConnected: checkpoint2.isConnected,
        userEmail: checkpoint2.userEmail,
      });

      // Checkpoint 3: Direct service call
      const checkpoint3 = await gmailService.getConnectionStatus();
      checkpoints.push({
        name: 'Direct service call',
        isConnected: checkpoint3.isConnected,
        userEmail: checkpoint3.userEmail,
      });

      // Checkpoint 4: IPC handler call
      const services = { gmailService };
      registerGmailHandlers(mockIpcMain, services);
      const getStatusHandler = ipcHandlers.get('gmail:getStatus');
      const ipcResult = await getStatusHandler();
      checkpoints.push({
        name: 'IPC handler call',
        isConnected: ipcResult.success && ipcResult.data.connected,
        userEmail: ipcResult.success ? ipcResult.data.email : undefined,
      });

      console.log('Authentication checkpoints:');
      checkpoints.forEach((checkpoint, index) => {
        console.log(`${index + 1}. ${checkpoint.name}:`, {
          connected: checkpoint.isConnected,
          email: checkpoint.userEmail,
        });
      });

      // Find where authentication is lost
      const lostAuthPoint = checkpoints.findIndex(
        (checkpoint) => !checkpoint.isConnected
      );
      if (lostAuthPoint !== -1) {
        console.error(
          `❌ Authentication lost at: ${checkpoints[lostAuthPoint].name}`
        );
      } else {
        console.log('✅ Authentication maintained throughout flow');
      }

      // All checkpoints should show connected state
      checkpoints.forEach((checkpoint) => {
        expect(checkpoint.isConnected).toBe(true);
        expect(checkpoint.userEmail).toBe('test@gmail.com');
      });
    });
  });

  describe('Data Validation', () => {
    it('should validate data types and structure', async () => {
      await gmailService.handleOAuthCallback('test_authorization_code');

      const status = await gmailService.getConnectionStatus();

      // Validate data types
      expect(typeof status.isConnected).toBe('boolean');
      expect(typeof status.userEmail).toBe('string');
      expect(status.tokenExpiry).toBeInstanceOf(Date);
      expect(status.lastConnected).toBeInstanceOf(Date);

      // Validate structure through IPC
      const services = { gmailService };
      registerGmailHandlers(mockIpcMain, services);

      const getStatusHandler = ipcHandlers.get('gmail:getStatus');
      const ipcResult = await getStatusHandler();

      expect(typeof ipcResult.data.connected).toBe('boolean');
      expect(typeof ipcResult.data.email).toBe('string');
      expect(ipcResult.data.lastSync).toBeInstanceOf(Date);
    });

    it('should handle edge cases in data mapping', async () => {
      // Test with minimal data
      const minimalService = {
        getConnectionStatus: vi.fn().mockResolvedValue({
          isConnected: false,
          userEmail: undefined,
          lastConnected: undefined,
          tokenExpiry: undefined,
        }),
      };

      const services = { gmailService: minimalService };
      registerGmailHandlers(mockIpcMain, services);

      const getStatusHandler = ipcHandlers.get('gmail:getStatus');
      const result = await getStatusHandler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.email).toBeUndefined();
      expect(result.data.lastSync).toBeUndefined();
    });
  });
});
