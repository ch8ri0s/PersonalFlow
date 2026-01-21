import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GmailCredentialManager } from '../../../../src/services/gmail/credentials/GmailCredentialManager';
import { CredentialStore } from '../../../../src/services/security/credentials/CredentialStore';
import { logger } from '../../../../src/utils/logger';

vi.mock('../../../../src/services/security/credentials/CredentialStore');
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

describe('GmailCredentialManager', () => {
  let credentialManager: GmailCredentialManager;
  let mockCredentialStore: vi.Mocked<CredentialStore>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCredentialStore = {
      getCredentials: vi.fn(),
      saveCredentials: vi.fn(),
      deleteCredentials: vi.fn(),
    } as any;

    credentialManager = new GmailCredentialManager(mockCredentialStore);
  });

  describe('getConnectionStatus', () => {
    it('should return correct field names when connected with all data', async () => {
      const mockCredentials = {
        access_token: 'valid_token',
        refresh_token: 'refresh_token',
        expiry_date: Date.now() + 3600000,
      };
      const mockMetadata = {
        userEmail: 'test@gmail.com',
        lastConnected: new Date('2025-01-21T10:00:00Z'),
      };

      mockCredentialStore.getCredentials.mockResolvedValueOnce(mockCredentials);
      mockCredentialStore.getCredentials.mockResolvedValueOnce(mockMetadata);

      const status = await credentialManager.getConnectionStatus();

      expect(status).toEqual({
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: new Date('2025-01-21T10:00:00Z'),
        tokenExpiry: new Date(mockCredentials.expiry_date),
      });

      expect(mockCredentialStore.getCredentials).toHaveBeenCalledTimes(2);
      expect(mockCredentialStore.getCredentials).toHaveBeenCalledWith('gmail_oauth');
      expect(mockCredentialStore.getCredentials).toHaveBeenCalledWith('gmail_metadata');
    });

    it('should return isConnected as false when no access token', async () => {
      mockCredentialStore.getCredentials.mockResolvedValueOnce(null);
      mockCredentialStore.getCredentials.mockResolvedValueOnce(null);

      const status = await credentialManager.getConnectionStatus();

      expect(status).toEqual({
        isConnected: false,
        userEmail: undefined,
        lastConnected: undefined,
        tokenExpiry: undefined,
      });
    });

    it('should return isConnected as false when credentials exist but no access_token', async () => {
      const mockCredentials = {
        refresh_token: 'refresh_token',
        expiry_date: Date.now() + 3600000,
      };
      mockCredentialStore.getCredentials.mockResolvedValueOnce(mockCredentials);
      mockCredentialStore.getCredentials.mockResolvedValueOnce(null);

      const status = await credentialManager.getConnectionStatus();

      expect(status).toEqual({
        isConnected: false,
        userEmail: undefined,
        lastConnected: undefined,
        tokenExpiry: undefined,
      });
    });

    it('should handle missing userEmail when connected', async () => {
      const mockCredentials = {
        access_token: 'valid_token',
        refresh_token: 'refresh_token',
        expiry_date: Date.now() + 3600000,
      };
      mockCredentialStore.getCredentials.mockResolvedValueOnce(mockCredentials);
      mockCredentialStore.getCredentials.mockResolvedValueOnce(null);

      const status = await credentialManager.getConnectionStatus();

      expect(status).toEqual({
        isConnected: true,
        userEmail: undefined,
        lastConnected: undefined,
        tokenExpiry: new Date(mockCredentials.expiry_date),
      });

      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Connected but missing userEmail')
      );
    });

    it('should handle missing lastConnected when connected', async () => {
      const mockCredentials = {
        access_token: 'valid_token',
        refresh_token: 'refresh_token',
        expiry_date: Date.now() + 3600000,
      };
      const mockMetadata = {
        userEmail: 'test@gmail.com',
      };
      mockCredentialStore.getCredentials.mockResolvedValueOnce(mockCredentials);
      mockCredentialStore.getCredentials.mockResolvedValueOnce(mockMetadata);

      const status = await credentialManager.getConnectionStatus();

      expect(status).toEqual({
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: undefined,
        tokenExpiry: new Date(mockCredentials.expiry_date),
      });
    });

    it('should handle credential store errors gracefully', async () => {
      mockCredentialStore.getCredentials.mockRejectedValueOnce(
        new Error('Credential store error')
      );

      const status = await credentialManager.getConnectionStatus();

      expect(status).toEqual({
        isConnected: false,
        userEmail: undefined,
        lastConnected: undefined,
        tokenExpiry: undefined,
      });

      expect(logger.error).toHaveBeenCalled();
    });

    it('should return tokenExpiry as undefined when expiry_date is missing', async () => {
      const mockCredentials = {
        access_token: 'valid_token',
        refresh_token: 'refresh_token',
      };
      const mockMetadata = {
        userEmail: 'test@gmail.com',
        lastConnected: new Date('2025-01-21T10:00:00Z'),
      };
      mockCredentialStore.getCredentials.mockResolvedValueOnce(mockCredentials);
      mockCredentialStore.getCredentials.mockResolvedValueOnce(mockMetadata);

      const status = await credentialManager.getConnectionStatus();

      expect(status).toEqual({
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: new Date('2025-01-21T10:00:00Z'),
        tokenExpiry: undefined,
      });
    });
  });

  describe('saveCredentials', () => {
    it('should save credentials and metadata with userEmail', async () => {
      const credentials = {
        access_token: 'token',
        refresh_token: 'refresh',
        expiry_date: Date.now() + 3600000,
        scope: 'https://www.googleapis.com/auth/gmail.readonly',
      };
      const userEmail = 'test@gmail.com';

      await credentialManager.saveCredentials(credentials, userEmail);

      expect(mockCredentialStore.saveCredentials).toHaveBeenCalledWith(
        'gmail_oauth',
        credentials
      );

      expect(mockCredentialStore.saveCredentials).toHaveBeenCalledWith(
        'gmail_metadata',
        expect.objectContaining({
          userEmail: 'test@gmail.com',
          lastConnected: expect.any(Date),
        })
      );
    });

    it('should save credentials without userEmail', async () => {
      const credentials = {
        access_token: 'token',
        refresh_token: 'refresh',
        expiry_date: Date.now() + 3600000,
      };

      await credentialManager.saveCredentials(credentials);

      expect(mockCredentialStore.saveCredentials).toHaveBeenCalledWith(
        'gmail_oauth',
        credentials
      );

      expect(mockCredentialStore.saveCredentials).toHaveBeenCalledWith(
        'gmail_metadata',
        expect.objectContaining({
          lastConnected: expect.any(Date),
        })
      );

      const savedMetadata = mockCredentialStore.saveCredentials.mock.calls[1][1];
      expect(savedMetadata.userEmail).toBeUndefined();
    });
  });

  describe('disconnect', () => {
    it('should delete both credentials and metadata', async () => {
      await credentialManager.disconnect();

      expect(mockCredentialStore.deleteCredentials).toHaveBeenCalledWith('gmail_oauth');
      expect(mockCredentialStore.deleteCredentials).toHaveBeenCalledWith('gmail_metadata');
      expect(mockCredentialStore.deleteCredentials).toHaveBeenCalledTimes(2);
    });
  });
});