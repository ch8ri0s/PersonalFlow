import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GmailAuthenticationService } from '../../../../src/services/gmail/GmailAuthenticationService';
import { GmailCredentialManager } from '../../../../src/services/gmail/credentials/GmailCredentialManager';
import { GmailCallbackServer } from '../../../../src/services/gmail/oauth/GmailCallbackServer';
import { GmailSecurityValidator } from '../../../../src/services/gmail/security/GmailSecurityValidator';
import { GmailOAuthTokenManager } from '../../../../src/services/gmail/oauth/GmailOAuthTokenManager';
import { google } from 'googleapis';
import { logger } from '../../../../src/utils/logger';

vi.mock('../../../../src/services/gmail/credentials/GmailCredentialManager');
vi.mock('../../../../src/services/gmail/oauth/GmailCallbackServer');
vi.mock('../../../../src/services/gmail/security/GmailSecurityValidator');
vi.mock('../../../../src/services/gmail/oauth/GmailOAuthTokenManager');
vi.mock('googleapis');
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

describe('GmailAuthenticationService', () => {
  let authService: GmailAuthenticationService;
  let mockCredentialManager: vi.Mocked<GmailCredentialManager>;
  let mockCallbackServer: vi.Mocked<GmailCallbackServer>;
  let mockSecurityValidator: vi.Mocked<GmailSecurityValidator>;
  let mockTokenManager: vi.Mocked<GmailOAuthTokenManager>;

  beforeEach(() => {
    vi.clearAllMocks();

    mockCredentialManager = {
      getConnectionStatus: vi.fn(),
      saveCredentials: vi.fn(),
      disconnect: vi.fn(),
      getCredentials: vi.fn(),
      updateUserEmail: vi.fn(),
    } as any;

    mockCallbackServer = {
      start: vi.fn(),
      stop: vi.fn(),
      getPort: vi.fn().mockReturnValue(3000),
    } as any;

    mockSecurityValidator = {
      generateOAuthState: vi.fn().mockReturnValue('test-state'),
      validateOAuthState: vi.fn().mockReturnValue(true),
      clearPendingOAuthState: vi.fn(),
    } as any;

    mockTokenManager = {
      exchangeCodeForToken: vi.fn(),
      refreshAccessToken: vi.fn(),
    } as any;

    authService = new GmailAuthenticationService(
      mockCredentialManager,
      mockCallbackServer,
      mockSecurityValidator,
      mockTokenManager
    );
  });

  describe('getConnectionStatus', () => {
    it('should pass through the status from credential manager when userEmail is present', async () => {
      const mockStatus = {
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: new Date('2025-01-21T10:00:00Z'),
        tokenExpiry: new Date('2025-01-21T11:00:00Z'),
      };
      mockCredentialManager.getConnectionStatus.mockResolvedValue(mockStatus);

      const status = await authService.getConnectionStatus();

      expect(status).toEqual(mockStatus);
      expect(mockCredentialManager.getConnectionStatus).toHaveBeenCalledOnce();
    });

    it('should fetch userEmail when connected but missing userEmail', async () => {
      const mockStatus = {
        isConnected: true,
        userEmail: undefined,
        lastConnected: new Date('2025-01-21T10:00:00Z'),
        tokenExpiry: new Date('2025-01-21T11:00:00Z'),
      };
      mockCredentialManager.getConnectionStatus.mockResolvedValue(mockStatus);

      const mockCredentials = {
        access_token: 'valid_token',
      };
      mockCredentialManager.getCredentials.mockResolvedValue(mockCredentials);

      const mockOAuth2Client = {
        setCredentials: vi.fn(),
      };
      const mockGmailApi = {
        users: {
          getProfile: vi.fn().mockResolvedValue({
            data: { emailAddress: 'fetched@gmail.com' },
          }),
        },
      };

      vi.mocked(google).auth = {
        OAuth2: vi.fn().mockReturnValue(mockOAuth2Client),
      } as any;
      vi.mocked(google).gmail = vi.fn().mockReturnValue(mockGmailApi) as any;

      const status = await authService.getConnectionStatus();

      expect(status).toEqual({
        ...mockStatus,
        userEmail: 'fetched@gmail.com',
      });
      expect(mockCredentialManager.updateUserEmail).toHaveBeenCalledWith('fetched@gmail.com');
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining('Successfully fetched userEmail')
      );
    });

    it('should return status without userEmail when fetch fails', async () => {
      const mockStatus = {
        isConnected: true,
        userEmail: undefined,
        lastConnected: new Date('2025-01-21T10:00:00Z'),
        tokenExpiry: new Date('2025-01-21T11:00:00Z'),
      };
      mockCredentialManager.getConnectionStatus.mockResolvedValue(mockStatus);

      const mockCredentials = {
        access_token: 'valid_token',
      };
      mockCredentialManager.getCredentials.mockResolvedValue(mockCredentials);

      const mockOAuth2Client = {
        setCredentials: vi.fn(),
      };
      const mockGmailApi = {
        users: {
          getProfile: vi.fn().mockRejectedValue(new Error('API error')),
        },
      };

      vi.mocked(google).auth = {
        OAuth2: vi.fn().mockReturnValue(mockOAuth2Client),
      } as any;
      vi.mocked(google).gmail = vi.fn().mockReturnValue(mockGmailApi) as any;

      const status = await authService.getConnectionStatus();

      expect(status).toEqual(mockStatus);
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to fetch user email')
      );
    });

    it('should handle disconnected state correctly', async () => {
      const mockStatus = {
        isConnected: false,
        userEmail: undefined,
        lastConnected: undefined,
        tokenExpiry: undefined,
      };
      mockCredentialManager.getConnectionStatus.mockResolvedValue(mockStatus);

      const status = await authService.getConnectionStatus();

      expect(status).toEqual(mockStatus);
      expect(mockCredentialManager.getCredentials).not.toHaveBeenCalled();
    });

    it('should handle missing credentials when trying to fetch userEmail', async () => {
      const mockStatus = {
        isConnected: true,
        userEmail: undefined,
        lastConnected: new Date('2025-01-21T10:00:00Z'),
        tokenExpiry: new Date('2025-01-21T11:00:00Z'),
      };
      mockCredentialManager.getConnectionStatus.mockResolvedValue(mockStatus);
      mockCredentialManager.getCredentials.mockResolvedValue(null);

      const status = await authService.getConnectionStatus();

      expect(status).toEqual(mockStatus);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('No credentials available')
      );
    });
  });

  describe('startOAuthFlow', () => {
    it('should generate auth URL with correct parameters', async () => {
      const mockOAuth2Client = {
        generateAuthUrl: vi.fn().mockReturnValue('https://accounts.google.com/auth'),
      };
      vi.mocked(google).auth = {
        OAuth2: vi.fn().mockReturnValue(mockOAuth2Client),
      } as any;

      mockCallbackServer.start.mockResolvedValue(undefined);

      const result = await authService.startOAuthFlow();

      expect(result).toEqual({
        authUrl: 'https://accounts.google.com/auth',
        state: 'test-state',
      });

      expect(mockCallbackServer.start).toHaveBeenCalledWith(expect.any(Function));
      expect(mockSecurityValidator.generateOAuthState).toHaveBeenCalled();
      expect(mockOAuth2Client.generateAuthUrl).toHaveBeenCalledWith({
        access_type: 'offline',
        scope: expect.arrayContaining([
          'https://www.googleapis.com/auth/gmail.readonly',
          'https://www.googleapis.com/auth/userinfo.email',
        ]),
        prompt: 'consent',
        state: 'test-state',
        redirect_uri: 'http://localhost:3000/callback',
      });
    });
  });

  describe('disconnect', () => {
    it('should disconnect credentials and stop callback server', async () => {
      await authService.disconnect();

      expect(mockCredentialManager.disconnect).toHaveBeenCalled();
      expect(mockCallbackServer.stop).toHaveBeenCalled();
      expect(mockSecurityValidator.clearPendingOAuthState).toHaveBeenCalled();
    });
  });

  describe('cleanup', () => {
    it('should stop callback server and clear pending OAuth state', async () => {
      await authService.cleanup();

      expect(mockCallbackServer.stop).toHaveBeenCalled();
      expect(mockSecurityValidator.clearPendingOAuthState).toHaveBeenCalled();
    });
  });
});