/**
 * ConsentService Unit Tests
 * Story 6-4: Manage Consent Per Integration
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ConsentService } from '../../../../src/services/kg/privacy/ConsentService';
import type { DatabaseService } from '../../../../src/types/services';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('ConsentService', () => {
  let consentService: ConsentService;
  let mockDb: DatabaseService;
  let mockEntityService: any;
  let mockAuditLogService: any;

  beforeEach(() => {
    mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'consent_1',
          type: 'Consent',
          name: null,
          properties: {
            integration_type: 'gmail',
            granted: true,
            scopes: ['read_emails', 'read_contacts', 'read_calendar'],
            granted_at: '2026-02-16T00:00:00.000Z',
            revoked_at: null,
          },
          is_current: 1,
          confidence: 1.0,
          created_at: '2026-02-16T00:00:00.000Z',
          updated_at: '2026-02-16T00:00:00.000Z',
          deleted_at: null,
        },
      }),
      updateEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'consent_1',
          type: 'Consent',
          properties: {
            integration_type: 'gmail',
            granted: true,
            scopes: ['read_emails'],
            granted_at: '2026-02-16T00:00:00.000Z',
            revoked_at: null,
          },
        },
      }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [], total: 0, limit: 50, offset: 0 },
      }),
      deleteEntity: vi.fn().mockResolvedValue({ success: true }),
    };

    mockAuditLogService = {
      logEvent: vi.fn().mockResolvedValue({ success: true }),
    };

    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
    } as any;

    consentService = new ConsentService(
      mockDb,
      mockEntityService,
      mockAuditLogService
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('grantConsent', () => {
    it('should create a new consent entity when none exists', async () => {
      const result = await consentService.grantConsent('gmail');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.integration_type).toBe('gmail');
      expect(result.data!.granted).toBe(true);
      expect(result.data!.scopes).toEqual([
        'read_emails',
        'read_contacts',
        'read_calendar',
      ]);
      expect(result.data!.granted_at).toBeDefined();
      expect(result.data!.revoked_at).toBeNull();

      // Should create consent entity
      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Consent',
        expect.objectContaining({
          integration_type: 'gmail',
          granted: true,
          scopes: ['read_emails', 'read_contacts', 'read_calendar'],
        })
      );

      // Should log audit event via AuditLogService
      expect(mockAuditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        'Consent granted for gmail',
        expect.objectContaining({
          integration: 'gmail',
          processed_locally: true,
        })
      );
    });

    it('should update existing consent entity when one exists', async () => {
      // Return existing consent on query
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'existing_consent',
              type: 'Consent',
              properties: {
                integration_type: 'gmail',
                granted: false,
                scopes: [],
                revoked_at: '2026-01-01T00:00:00.000Z',
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      const result = await consentService.grantConsent('gmail');

      expect(result.success).toBe(true);
      expect(result.data!.granted).toBe(true);

      // Should update, not create
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'existing_consent',
        expect.objectContaining({
          properties: expect.objectContaining({
            granted: true,
            revoked_at: null,
          }),
        })
      );
    });

    it('should accept custom scopes', async () => {
      const customScopes = ['read_emails'];

      const result = await consentService.grantConsent('gmail', customScopes);

      expect(result.success).toBe(true);
      expect(result.data!.scopes).toEqual(['read_emails']);
    });

    it('should use default scopes for mac_contacts', async () => {
      const result = await consentService.grantConsent('mac_contacts');

      expect(result.success).toBe(true);
      expect(result.data!.scopes).toEqual(['read_contacts', 'write_contacts']);
    });

    it('should use default scopes for linkedin', async () => {
      const result = await consentService.grantConsent('linkedin');

      expect(result.success).toBe(true);
      expect(result.data!.scopes).toEqual(['read_profile', 'read_connections']);
    });

    it('should handle entity creation failure', async () => {
      mockEntityService.createEntity.mockResolvedValueOnce({
        success: false,
        error: 'Database error',
      });

      const result = await consentService.grantConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('revokeConsent', () => {
    it('should update consent entity to revoked state', async () => {
      // Return existing granted consent
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'consent_1',
              type: 'Consent',
              properties: {
                integration_type: 'gmail',
                granted: true,
                scopes: ['read_emails', 'read_contacts'],
                granted_at: '2026-01-01T00:00:00.000Z',
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      const result = await consentService.revokeConsent('gmail');

      expect(result.success).toBe(true);
      expect(result.data!.granted).toBe(false);
      expect(result.data!.scopes).toEqual([]);
      expect(result.data!.revoked_at).toBeDefined();

      // Should update consent entity
      expect(mockEntityService.updateEntity).toHaveBeenCalledWith(
        'consent_1',
        expect.objectContaining({
          properties: expect.objectContaining({
            granted: false,
            scopes: [],
          }),
        })
      );

      // Should log audit event via AuditLogService
      expect(mockAuditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        'Consent revokeed for gmail',
        expect.objectContaining({
          integration: 'gmail',
          processed_locally: true,
        })
      );
    });

    it('should return default state when no consent exists', async () => {
      const result = await consentService.revokeConsent('linkedin');

      expect(result.success).toBe(true);
      expect(result.data!.granted).toBe(false);
      expect(result.data!.granted_at).toBeNull();
      expect(result.data!.revoked_at).toBeNull();

      // Should not call update
      expect(mockEntityService.updateEntity).not.toHaveBeenCalled();
    });

    it('should handle update failure', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'consent_1',
              type: 'Consent',
              properties: {
                integration_type: 'gmail',
                granted: true,
                scopes: [],
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });
      mockEntityService.updateEntity.mockResolvedValueOnce({
        success: false,
        error: 'Update failed',
      });

      const result = await consentService.revokeConsent('gmail');

      expect(result.success).toBe(false);
    });
  });

  describe('getConsent', () => {
    it('should return current consent state when exists', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'consent_1',
              type: 'Consent',
              properties: {
                integration_type: 'gmail',
                granted: true,
                scopes: ['read_emails'],
                granted_at: '2026-02-16T00:00:00.000Z',
                revoked_at: null,
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      const result = await consentService.getConsent('gmail');

      expect(result.success).toBe(true);
      expect(result.data!.integration_type).toBe('gmail');
      expect(result.data!.granted).toBe(true);
      expect(result.data!.scopes).toEqual(['read_emails']);
    });

    it('should return default state when no consent exists', async () => {
      const result = await consentService.getConsent('mac_contacts');

      expect(result.success).toBe(true);
      expect(result.data!.integration_type).toBe('mac_contacts');
      expect(result.data!.granted).toBe(false);
      expect(result.data!.scopes).toEqual([]);
      expect(result.data!.granted_at).toBeNull();
      expect(result.data!.revoked_at).toBeNull();
    });
  });

  describe('getAllConsents', () => {
    it('should return consent states for all integrations', async () => {
      // First call for gmail - return granted
      mockEntityService.queryEntities
        .mockResolvedValueOnce({
          success: true,
          data: {
            entities: [
              {
                id: 'consent_gmail',
                properties: {
                  integration_type: 'gmail',
                  granted: true,
                  scopes: ['read_emails'],
                  granted_at: '2026-02-16T00:00:00.000Z',
                  revoked_at: null,
                },
              },
            ],
            total: 1,
            limit: 1,
            offset: 0,
          },
        })
        // Second call for mac_contacts - none
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [], total: 0, limit: 50, offset: 0 },
        })
        // Third call for linkedin - none
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [], total: 0, limit: 50, offset: 0 },
        });

      const result = await consentService.getAllConsents();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(6);
      expect(result.data![0].integration_type).toBe('gmail');
      expect(result.data![0].granted).toBe(true);
      expect(result.data![1].integration_type).toBe('mac_contacts');
      expect(result.data![1].granted).toBe(false);
      expect(result.data![2].integration_type).toBe('linkedin');
      expect(result.data![2].granted).toBe(false);
    });
  });

  describe('getConsentHistory', () => {
    it('should return audit log entries for an integration', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'audit_1',
              type: 'AuditLog',
              properties: {
                event_type: 'consent_change',
                integration: 'gmail',
                metadata_json: JSON.stringify({
                  action: 'grant',
                  scopes: ['read_emails'],
                }),
                timestamp: '2026-02-16T00:00:00.000Z',
              },
              created_at: '2026-02-16T00:00:00.000Z',
            },
            {
              id: 'audit_2',
              type: 'AuditLog',
              properties: {
                event_type: 'consent_change',
                integration: 'gmail',
                metadata_json: JSON.stringify({
                  action: 'revoke',
                  scopes: ['read_emails'],
                }),
                timestamp: '2026-02-16T01:00:00.000Z',
              },
              created_at: '2026-02-16T01:00:00.000Z',
            },
          ],
          total: 2,
          limit: 50,
          offset: 0,
        },
      });

      const result = await consentService.getConsentHistory('gmail');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data![0].action).toBe('grant');
      expect(result.data![1].action).toBe('revoke');
      expect(result.data![0].integration_type).toBe('gmail');
    });

    it('should return empty array when no history exists', async () => {
      const result = await consentService.getConsentHistory('linkedin');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });

  describe('hasConsent', () => {
    it('should return true when consent is granted', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'consent_1',
              properties: {
                integration_type: 'gmail',
                granted: true,
                scopes: ['read_emails'],
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      const result = await consentService.hasConsent('gmail');

      expect(result.success).toBe(true);
      expect(result.data).toBe(true);
    });

    it('should return false when consent is not granted', async () => {
      const result = await consentService.hasConsent('mac_contacts');

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });

    it('should return false when consent is revoked', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'consent_1',
              properties: {
                integration_type: 'gmail',
                granted: false,
                scopes: [],
                revoked_at: '2026-02-16T00:00:00.000Z',
              },
            },
          ],
          total: 1,
          limit: 1,
          offset: 0,
        },
      });

      const result = await consentService.hasConsent('gmail');

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });
  });

  describe('audit logging', () => {
    it('should not fail main operation when audit log creation fails', async () => {
      // AuditLogService.logEvent throws
      mockAuditLogService.logEvent.mockRejectedValueOnce(
        new Error('Audit log creation failed')
      );

      const result = await consentService.grantConsent('gmail');

      // Main operation should still succeed
      expect(result.success).toBe(true);
      expect(result.data!.granted).toBe(true);
    });

    it('should work without AuditLogService (optional dependency)', async () => {
      // Create a ConsentService without AuditLogService
      const serviceWithoutAudit = new ConsentService(mockDb, mockEntityService);

      const result = await serviceWithoutAudit.grantConsent('gmail');

      // Main operation should succeed without audit logging
      expect(result.success).toBe(true);
      expect(result.data!.granted).toBe(true);
    });
  });
});
