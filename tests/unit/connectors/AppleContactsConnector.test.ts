/**
 * AppleContactsConnector Unit Tests
 * Tests Apple Contacts connector wrapper implementation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AppleContactsConnector } from '../../../src/plugins/apple-contacts/connector/AppleContactsConnector';
import type { AppleContactsSyncService } from '../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  ConsentGatedError,
} from '../../../src/services/kg/privacy/consentInterlock';
import {
  consentRefusal,
  PRIVACY_CONSENT_REQUIRED_ERROR,
} from '../../../src/plugins/apple-contacts/services/AppleContactsWriteBack';
import { PRIVACY_CONSENT_UNAVAILABLE_ERROR } from '../../../src/plugins/apple-contacts/services/appleConsentGate';

// Mock AppleContactsSyncService
const mockAppleSyncService = {
  getStatus: vi.fn(),
  getPermissionStatus: vi.fn(),
  requestPermission: vi.fn(),
  syncFromApple: vi.fn(),
  getSyncStates: vi.fn(),
  disconnect: vi.fn(),
  // Story 62.4 gate consulted by authenticate(); default: consented.
  checkMacContactsConsent: vi.fn().mockResolvedValue('allow'),
} as unknown as AppleContactsSyncService;

// Save original platform
const originalPlatform = process.platform;

describe('AppleContactsConnector', () => {
  let connector: AppleContactsConnector;

  beforeEach(() => {
    vi.clearAllMocks();
    connector = new AppleContactsConnector(mockAppleSyncService);
    // Reset platform to darwin for most tests
    Object.defineProperty(process, 'platform', {
      value: 'darwin',
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    // Restore original platform
    Object.defineProperty(process, 'platform', {
      value: originalPlatform,
      writable: true,
      configurable: true,
    });
  });

  describe('metadata', () => {
    it('should have correct metadata', () => {
      expect(connector.metadata).toMatchObject({
        name: 'apple_contacts',
        displayName: 'Apple Contacts',
        description: expect.any(String),
        sourceType: 'crm',
        authMethod: 'none',
        version: '1.0.0',
      });
    });

    it('should have no required credentials', () => {
      expect(connector.metadata.requiredCredentials).toEqual([]);
    });

    it('should have correct capabilities', () => {
      expect(connector.metadata.capabilities).toMatchObject({
        supportsIncrementalSync: true,
        supportsRealTimeSync: true,
        supportsBidirectionalSync: true,
        supportsPagination: false,
        supportsRemoteSearch: false,
        hasRateLimits: false,
      });
    });

    it('should have system icon', () => {
      expect(connector.metadata.icon).toBe('system');
    });
  });

  describe('validate', () => {
    it('should validate successfully on macOS with available service', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          available: true,
          connected: false,
        },
      });

      const config = {
        connectorName: 'apple_contacts',
        credentials: {},
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('should fail validation on non-macOS platforms', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        writable: true,
        configurable: true,
      });

      const config = {
        connectorName: 'apple_contacts',
        credentials: {},
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Apple Contacts is only available on macOS'
      );
    });

    it('should fail validation when service is not available', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          available: false,
          connected: false,
          reason: 'Permission denied',
        },
      });

      const config = {
        connectorName: 'apple_contacts',
        credentials: {},
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Permission denied');
    });

    it('should add warning when unable to check availability', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: false,
        error: 'Service error',
      });

      const config = {
        connectorName: 'apple_contacts',
        credentials: {},
      };

      const result = await connector.validate(config);
      expect(result.warnings).toContain(
        'Unable to check Apple Contacts availability'
      );
    });
  });

  describe('authenticate', () => {
    it('should return authenticated if already authorized', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          connected: true,
          available: true,
        },
      });

      const result = await connector.authenticate({});

      expect(result.success).toBe(true);
      expect(result.data?.authenticated).toBe(true);
      expect(result.data?.expiresAt).toBeUndefined();
      expect(mockAppleSyncService.requestPermission).not.toHaveBeenCalled();
    });

    it('should request permission if not authorized', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          connected: false,
          available: true,
        },
      });

      mockAppleSyncService.requestPermission.mockResolvedValue({
        success: true,
        data: { granted: true },
      });

      const result = await connector.authenticate({});

      expect(result.success).toBe(true);
      expect(result.data?.authenticated).toBe(true);
      expect(mockAppleSyncService.requestPermission).toHaveBeenCalled();
    });

    it('should handle permission denial', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          connected: false,
          available: true,
        },
      });

      mockAppleSyncService.requestPermission.mockResolvedValue({
        success: true,
        data: { granted: false },
      });

      const result = await connector.authenticate({});

      expect(result.success).toBe(true);
      expect(result.data?.authenticated).toBe(false);
    });

    it('should handle permission request errors', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          connected: false,
          available: true,
        },
      });

      mockAppleSyncService.requestPermission.mockResolvedValue({
        success: false,
        error: 'Permission request failed',
      });

      const result = await connector.authenticate({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Permission request failed');
    });

    // DW-228 — a coded permission failure keeps its code.
    it('keeps the code of a failed permission request', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: { connected: false, available: true },
      });
      mockAppleSyncService.requestPermission.mockResolvedValue({
        success: false,
        error: 'Permission request failed',
        code: 'PERMISSION_DENIED',
      });

      const result = await connector.authenticate({});

      expect(result).toEqual({
        success: false,
        error: 'Permission request failed',
        code: 'PERMISSION_DENIED',
      });
    });
  });

  describe('authenticate — mac_contacts consent gate', () => {
    it('refuses with CONSENT_REQUIRED before any bridge-reaching call when consent is revoked', async () => {
      mockAppleSyncService.checkMacContactsConsent.mockResolvedValueOnce(
        'CONSENT_REQUIRED'
      );

      const result = await connector.authenticate({});

      expect(result).toEqual({
        success: false,
        error: PRIVACY_CONSENT_REQUIRED_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      expect(mockAppleSyncService.getStatus).not.toHaveBeenCalled();
      expect(mockAppleSyncService.requestPermission).not.toHaveBeenCalled();
    });

    it('refuses with CONSENT_UNAVAILABLE when the consent store is unreadable', async () => {
      mockAppleSyncService.checkMacContactsConsent.mockResolvedValueOnce(
        'CONSENT_UNAVAILABLE'
      );

      const result = await connector.authenticate({});

      expect(result).toEqual({
        success: false,
        error: PRIVACY_CONSENT_UNAVAILABLE_ERROR,
        code: 'CONSENT_UNAVAILABLE',
      });
      expect(mockAppleSyncService.getStatus).not.toHaveBeenCalled();
      expect(mockAppleSyncService.requestPermission).not.toHaveBeenCalled();
    });

    it('consults the gate at call time on every authenticate()', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: { connected: true, available: true },
      });

      // Allowed first, withdrawn before the second call: a memoised decision
      // would let the second authenticate() through.
      mockAppleSyncService.checkMacContactsConsent
        .mockResolvedValueOnce('allow')
        .mockResolvedValueOnce('CONSENT_REQUIRED');

      const first = await connector.authenticate({});
      const second = await connector.authenticate({});

      expect(first.success).toBe(true);
      expect(second).toEqual({
        success: false,
        error: PRIVACY_CONSENT_REQUIRED_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      expect(
        mockAppleSyncService.checkMacContactsConsent
      ).toHaveBeenCalledTimes(2);
    });
  });

  describe('isAuthenticated', () => {
    it('should return true when connected', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          connected: true,
          available: true,
        },
      });

      const result = await connector.isAuthenticated('apple-integration');

      expect(result).toBe(true);
    });

    it('should return false when not connected', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          connected: false,
          available: true,
        },
      });

      const result = await connector.isAuthenticated('apple-integration');

      expect(result).toBe(false);
    });

    it('should return false on error', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: false,
        error: 'Service error',
      });

      const result = await connector.isAuthenticated('apple-integration');

      expect(result).toBe(false);
    });

    // DW-320 — the same consent answer as testConnection.
    it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE] as const)(
      'returns false while consent is %s, before any status read',
      async (decision) => {
        mockAppleSyncService.checkMacContactsConsent.mockResolvedValueOnce(
          decision
        );
        mockAppleSyncService.getStatus.mockResolvedValue({
          success: true,
          data: { connected: true, available: true },
        });

        const result = await connector.isAuthenticated('apple-integration');

        expect(result).toBe(false);
        expect(mockAppleSyncService.getStatus).not.toHaveBeenCalled();
      }
    );
  });

  describe('testConnection', () => {
    it('should report healthy when available and connected', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          available: true,
          connected: true,
        },
      });

      const result = await connector.testConnection('apple-integration');

      expect(result.success).toBe(true);
      expect(result.data?.healthy).toBe(true);
      expect(result.data?.responseTime).toBe(0);
      expect(result.data?.message).toBe('Connected to Apple Contacts');
    });

    it('should report unhealthy when not connected', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          available: true,
          connected: false,
          reason: 'Permission not granted',
        },
      });

      const result = await connector.testConnection('apple-integration');

      expect(result.success).toBe(true);
      expect(result.data?.healthy).toBe(false);
      expect(result.data?.message).toBe('Permission not granted');
    });

    it('should handle service errors', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: false,
        error: 'Service unavailable',
      });

      const result = await connector.testConnection('apple-integration');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Service unavailable');
      expect(result).not.toHaveProperty('code');
    });

    // DW-228 — a status failure keeps its code.
    it('keeps the code of a failed status read', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: false,
        error: 'Bridge unavailable',
        code: 'BRIDGE_UNAVAILABLE',
      });

      const result = await connector.testConnection('apple-integration');

      expect(result).toEqual({
        success: false,
        error: 'Bridge unavailable',
        code: 'BRIDGE_UNAVAILABLE',
      });
    });

    // DW-228 — withdrawn or unreadable consent is the refusal itself, never
    // a healthy connection, and no status read happens.
    it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE] as const)(
      'returns the consent refusal for %s before reading status',
      async (code) => {
        mockAppleSyncService.checkMacContactsConsent.mockResolvedValueOnce(
          code
        );
        mockAppleSyncService.getStatus.mockResolvedValue({
          success: true,
          data: { available: true, connected: true },
        });

        const result = await connector.testConnection('apple-integration');

        expect(result).toEqual(consentRefusal(code));
        expect(result.success).toBe(false);
        expect(mockAppleSyncService.getStatus).not.toHaveBeenCalled();
      }
    );
  });

  describe('thrown consent errors keep their code (DW-320)', () => {
    const thrown = () =>
      new ConsentGatedError(CONSENT_REQUIRED_CODE, 'consent withdrawn');

    it('authenticate', async () => {
      mockAppleSyncService.checkMacContactsConsent.mockRejectedValueOnce(
        thrown()
      );
      const result = await connector.authenticate({});
      expect(result.code).toBe(CONSENT_REQUIRED_CODE);
    });

    it('testConnection', async () => {
      mockAppleSyncService.checkMacContactsConsent.mockRejectedValueOnce(
        thrown()
      );
      const result = await connector.testConnection('apple-integration');
      expect(result.code).toBe(CONSENT_REQUIRED_CODE);
    });

    it('getSyncStats', async () => {
      mockAppleSyncService.getStatus.mockRejectedValueOnce(thrown());
      const result = await connector.getSyncStats();
      expect(result.code).toBe(CONSENT_REQUIRED_CODE);
    });
  });

  describe('fetchData', () => {
    it('keeps the code of a thrown ConsentGatedError (DW-320)', async () => {
      mockAppleSyncService.syncFromApple.mockRejectedValue(
        new ConsentGatedError(CONSENT_REQUIRED_CODE, 'consent withdrawn')
      );

      const result = await connector.fetchData({
        integrationId: 'apple-integration',
      });

      expect(result).toEqual({
        success: false,
        error: 'consent withdrawn',
        code: CONSENT_REQUIRED_CODE,
      });
    });

    it('should fetch contacts successfully', async () => {
      mockAppleSyncService.syncFromApple.mockResolvedValue({
        success: true,
        data: {
          total_processed: 50,
          created: 10,
          updated: 40,
          conflicts: 0,
          errors: 0,
        },
      });

      const options = {
        integrationId: 'apple-integration',
        limit: 100,
      };

      const result = await connector.fetchData(options);

      expect(result.success).toBe(true);
      expect(result.data?.items).toEqual([]);
      expect(result.data?.hasMore).toBe(false);
      expect(result.data?.metadata).toMatchObject({
        total_processed: 50,
        created: 10,
        updated: 40,
      });
    });

    it('should handle sync errors', async () => {
      mockAppleSyncService.syncFromApple.mockResolvedValue({
        success: false,
        error: 'Sync failed',
      });

      const options = {
        integrationId: 'apple-integration',
      };

      const result = await connector.fetchData(options);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Sync failed');
      expect(result).not.toHaveProperty('code');
    });

    // Epic 62 retro item 25 — the consent gate's refusal code must survive the
    // connector, or a generic caller cannot tell "consent missing/withdrawn"
    // from "consent store unreadable".
    it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE] as const)(
      'preserves the %s refusal from syncFromApple, code and message',
      async (code) => {
        // The production refusal shape, not a hand-written literal.
        const refusal = consentRefusal(code);
        mockAppleSyncService.syncFromApple.mockResolvedValue(refusal);

        const result = await connector.fetchData({
          integrationId: 'apple-integration',
        });

        expect(result).toEqual(refusal);
      }
    );

    it('keeps a code that arrives without an error message', async () => {
      mockAppleSyncService.syncFromApple.mockResolvedValue({
        success: false,
        code: CONSENT_REQUIRED_CODE,
      });

      const result = await connector.fetchData({
        integrationId: 'apple-integration',
      });

      expect(result).toEqual({
        success: false,
        error: 'Sync failed',
        code: CONSENT_REQUIRED_CODE,
      });
    });

    it('builds a code-less failure when syncFromApple throws', async () => {
      mockAppleSyncService.syncFromApple.mockRejectedValue(new Error('boom'));

      const result = await connector.fetchData({
        integrationId: 'apple-integration',
      });

      expect(result).toEqual({ success: false, error: 'boom' });
    });

    it('should map options to AppleContactsSyncService format', async () => {
      mockAppleSyncService.syncFromApple.mockResolvedValue({
        success: true,
        data: {
          total_processed: 0,
          created: 0,
          updated: 0,
          conflicts: 0,
          errors: 0,
        },
      });

      const options = {
        integrationId: 'apple-integration',
        limit: 50,
      };

      await connector.fetchData(options);

      expect(mockAppleSyncService.syncFromApple).toHaveBeenCalledWith({
        batch_size: 50,
        conflict_resolution: 'manual',
        auto_deduplicate: true,
        create_missing: true,
      });
    });
  });

  describe('extractContacts', () => {
    it('should return empty array (contacts stored in KG)', async () => {
      const contacts = await connector.extractContacts([{ id: '1' }]);

      expect(contacts).toEqual([]);
    });
  });

  describe('extractInteractions', () => {
    it('should return empty array (no interaction data)', async () => {
      const interactions = await connector.extractInteractions([{ id: '1' }]);

      expect(interactions).toEqual([]);
    });
  });

  describe('disconnect', () => {
    it('delegates to the sync service (which clears connection flag + sync state)', async () => {
      (mockAppleSyncService.disconnect as any).mockResolvedValue({
        success: true,
        data: undefined,
      });

      const result = await connector.disconnect('apple-integration');

      expect(mockAppleSyncService.disconnect).toHaveBeenCalledTimes(1);
      expect(result.success).toBe(true);
    });

    it('propagates failure from the sync service', async () => {
      (mockAppleSyncService.disconnect as any).mockResolvedValue({
        success: false,
        error: 'DB unavailable',
      });

      const result = await connector.disconnect('apple-integration');

      expect(result.success).toBe(false);
      expect(result.error).toBe('DB unavailable');
    });
  });

  describe('getRateLimitInfo', () => {
    it('should return infinite rate limits (local system)', async () => {
      const result = await connector.getRateLimitInfo('apple-integration');

      expect(result.success).toBe(true);
      expect(result.data?.remaining).toBe(Infinity);
      expect(result.data?.limit).toBe(Infinity);
    });
  });

  describe('getPermissionStatus', () => {
    it('should delegate to AppleContactsSyncService', async () => {
      mockAppleSyncService.getPermissionStatus.mockResolvedValue({
        success: true,
        data: {
          status: 'authorized',
          canRequest: false,
        },
      });

      const result = await connector.getPermissionStatus();

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('authorized');
      expect(mockAppleSyncService.getPermissionStatus).toHaveBeenCalled();
    });

    it('should handle different permission states', async () => {
      const states = [
        'authorized',
        'denied',
        'notDetermined',
        'restricted',
      ] as const;

      for (const state of states) {
        mockAppleSyncService.getPermissionStatus.mockResolvedValue({
          success: true,
          data: {
            status: state,
            canRequest: state === 'notDetermined',
          },
        });

        const result = await connector.getPermissionStatus();

        expect(result.success).toBe(true);
        expect(result.data?.status).toBe(state);
      }
    });
  });

  describe('getSyncStats', () => {
    it('should return sync statistics', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          connected: true,
          available: true,
          lastSync: '2024-01-15T10:00:00Z',
        },
      });

      mockAppleSyncService.getSyncStates.mockResolvedValue({
        success: true,
        data: [
          { id: '1', contact_id: 'contact1' },
          { id: '2', contact_id: 'contact2' },
        ],
      });

      const result = await connector.getSyncStats();

      expect(result.success).toBe(true);
      expect(result.data?.lastSync).toBeInstanceOf(Date);
      expect(result.data?.syncStates).toBe(2);
    });

    it('should handle missing last sync', async () => {
      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: {
          connected: true,
          available: true,
        },
      });

      mockAppleSyncService.getSyncStates.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await connector.getSyncStats();

      expect(result.success).toBe(true);
      expect(result.data?.lastSync).toBeUndefined();
      expect(result.data?.syncStates).toBe(0);
    });
  });

  describe('platform-specific behavior', () => {
    it('should work on macOS', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'darwin',
        writable: true,
        configurable: true,
      });

      mockAppleSyncService.getStatus.mockResolvedValue({
        success: true,
        data: { available: true, connected: true },
      });

      const config = { connectorName: 'apple_contacts', credentials: {} };
      const result = await connector.validate(config);

      expect(result.valid).toBe(true);
    });

    it('should not work on Windows', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'win32',
        writable: true,
        configurable: true,
      });

      const config = { connectorName: 'apple_contacts', credentials: {} };
      const result = await connector.validate(config);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Apple Contacts is only available on macOS'
      );
    });

    it('should not work on Linux', async () => {
      Object.defineProperty(process, 'platform', {
        value: 'linux',
        writable: true,
        configurable: true,
      });

      const config = { connectorName: 'apple_contacts', credentials: {} };
      const result = await connector.validate(config);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Apple Contacts is only available on macOS'
      );
    });
  });
});
