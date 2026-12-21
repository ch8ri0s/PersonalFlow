/**
 * ConsentService Unit Tests
 * Story 6-4: Manage Consent Per Integration
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  ConsentService,
  CORRUPT_CONSENT_AUDIT_MARKER,
  DUPLICATE_CONSENT_MARKER,
} from '../../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../../src/services/kg/privacy/AuditLogService';
import { logger } from '../../../../src/utils/logger';
import type { DatabaseService } from '../../../../src/types/services';
import { createFakeEntityStore } from '../../../helpers/fakeEntityStore';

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
  // Transaction primitives TransactionManager.withTransaction drives on the db.
  // Stubs only: rollback here is NOT a real undo (fake stores keep their
  // writes) — tests/integration/privacy/consent-audit-atomicity.test.ts proves
  // the rollback against real SQLite.
  let mockTx: {
    beginTransaction: ReturnType<typeof vi.fn>;
    commit: ReturnType<typeof vi.fn>;
    rollback: ReturnType<typeof vi.fn>;
  };
  let mockEntityService: any;
  let mockAuditLogService: any;

  /** Audit-failure contract: the consent write was rolled back, never committed. */
  const expectRolledBack = (): void => {
    expect(mockTx.beginTransaction).toHaveBeenCalledTimes(1);
    expect(mockTx.rollback).toHaveBeenCalledTimes(1);
    expect(mockTx.commit).not.toHaveBeenCalled();
  };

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

    mockTx = {
      beginTransaction: vi.fn(),
      commit: vi.fn(),
      rollback: vi.fn(),
    };

    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      ...mockTx,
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
        'Consent revoked for gmail',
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
      // gmail, mac_contacts, linkedin, outlook (Story 54.1) + 3 ai_cloud_*
      expect(result.data).toHaveLength(7);
      expect(result.data![0].integration_type).toBe('gmail');
      expect(result.data![0].granted).toBe(true);
      expect(result.data![1].integration_type).toBe('mac_contacts');
      expect(result.data![1].granted).toBe(false);
      expect(result.data![2].integration_type).toBe('linkedin');
      expect(result.data![2].granted).toBe(false);
      expect(result.data![3].integration_type).toBe('outlook');
      expect(result.data![3].granted).toBe(false);
    });
  });

  // Epic 62 retro item 23 — a stored row whose `granted` is not a boolean is
  // UNREADABLE. Projecting it to `granted: false` read as "declined" on a
  // sealed store and as absence-allows on an unsealed one.
  describe('malformed stored rows (retro item 23)', () => {
    const consentRow = (properties: Record<string, unknown>) => ({
      success: true,
      data: {
        entities: [{ id: 'consent_corrupt', type: 'Consent', properties }],
        total: 1,
        limit: 50,
        offset: 0,
      },
    });
    const NO_ROWS = {
      success: true,
      data: { entities: [], total: 0, limit: 50, offset: 0 },
    };

    it.each([
      ['a string', { granted: 'true' }],
      ['a number', { granted: 1 }],
      ['null', { granted: null }],
      ['absent', {}],
    ])(
      'getConsent fails, naming the integration, when granted is %s',
      async (_label, granted) => {
        mockEntityService.queryEntities.mockResolvedValueOnce(
          consentRow({
            integration_type: 'gmail',
            scopes: ['read_emails'],
            granted_at: '2026-02-16T00:00:00.000Z',
            revoked_at: null,
            ...granted,
          })
        );

        const result = await consentService.getConsent('gmail');

        expect(result.success).toBe(false);
        expect(result.data).toBeUndefined();
        expect(result.error).toContain('gmail');
      }
    );

    it('getConsent fails when the stored row has no properties at all', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [{ id: 'consent_bare', type: 'Consent' }],
          total: 1,
          limit: 50,
          offset: 0,
        },
      });

      const result = await consentService.getConsent('mac_contacts');

      expect(result.success).toBe(false);
      expect(result.error).toContain('mac_contacts');
    });

    /** The placeholder `getAllConsents` lists for an unreadable integration. */
    const unreadable = (integration_type: string) => ({
      integration_type,
      granted: false,
      scopes: [],
      granted_at: null,
      revoked_at: null,
      source: 'user_granted',
      unreadable: true,
    });
    const GRANTED_GMAIL = consentRow({
      integration_type: 'gmail',
      granted: true,
      scopes: ['read_emails'],
      granted_at: '2026-02-16T00:00:00.000Z',
      revoked_at: null,
      source: 'user_granted',
    });

    it('getConsent names the defect for a row whose granted is not a boolean', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce(
        consentRow({ integration_type: 'gmail', granted: 'true' })
      );

      const result = await consentService.getConsent('gmail');

      expect(result.error).toContain(
        'Consent record for gmail is unreadable: not an object or granted is not a boolean'
      );
    });

    it('getAllConsents lists a malformed row flagged unreadable and leaves every other row unchanged', async () => {
      const { logger } = await import('../../../../src/utils/logger');
      mockEntityService.queryEntities
        .mockResolvedValueOnce(GRANTED_GMAIL) // gmail
        .mockResolvedValueOnce(
          consentRow({ integration_type: 'mac_contacts', granted: 'yes' })
        ); // mac_contacts; every later integration has no row

      const result = await consentService.getAllConsents();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(7);
      expect(result.data![0]).toEqual({
        integration_type: 'gmail',
        granted: true,
        scopes: ['read_emails'],
        granted_at: '2026-02-16T00:00:00.000Z',
        revoked_at: null,
        source: 'user_granted',
      });
      expect(result.data![1]).toEqual(unreadable('mac_contacts'));
      // Healthy rows carry no marker at all, not `unreadable: false`.
      expect(
        result
          .data!.filter((row) => 'unreadable' in row)
          .map((row) => row.integration_type)
      ).toEqual(['mac_contacts']);
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('mac_contacts'),
        { integration_type: 'mac_contacts' }
      );
    });

    it('getAllConsents lists an integration whose query failed flagged unreadable instead of dropping it', async () => {
      const { logger } = await import('../../../../src/utils/logger');
      mockEntityService.queryEntities
        .mockResolvedValueOnce(GRANTED_GMAIL) // gmail
        .mockResolvedValueOnce(NO_ROWS) // mac_contacts
        .mockResolvedValueOnce({ success: false, error: 'db locked' }); // linkedin

      const result = await consentService.getAllConsents();

      expect(result.success).toBe(true);
      expect(result.data!.map((row) => row.integration_type)).toEqual([
        'gmail',
        'mac_contacts',
        'linkedin',
        'outlook',
        'ai_cloud_anthropic',
        'ai_cloud_openai',
        'ai_cloud_mistral',
      ]);
      expect(result.data![0].granted).toBe(true);
      expect(result.data![1]).toEqual({
        integration_type: 'mac_contacts',
        granted: false,
        scopes: [],
        granted_at: null,
        revoked_at: null,
        source: 'user_granted',
      });
      expect(result.data![2]).toEqual(unreadable('linkedin'));
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('db locked'),
        { integration_type: 'linkedin' }
      );
    });

    it('leaves the grandfather branch lenient: a corrupt row still returns success and is not rewritten', async () => {
      // A strict decode here would throw inside the backfill, which would then
      // never seal — a wider fail-open than the corrupt row itself.
      mockEntityService.queryEntities.mockResolvedValue(
        consentRow({ integration_type: 'gmail', granted: 'x', scopes: [] })
      );

      const grant = await consentService.grantConsent(
        'gmail',
        undefined,
        'grandfathered'
      );

      expect(grant.success).toBe(true);
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
      expect(mockEntityService.updateEntity).not.toHaveBeenCalled();
      // ...while the read every gate goes through still fails closed.
      const read = await consentService.getConsent('gmail');
      expect(read.success).toBe(false);
    });
  });

  describe('getConsentHistory', () => {
    // Story 62.6 AC7 — this suite mocks queryEntities and asserts the rows it
    // was handed back, so it cannot go red against a dropped allowlist filter.
    // The real property (event_type + integration filtering + filtered total)
    // is proved in tests/integration/privacy/audit-log-filter-allowlist.test.ts.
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

    // DW-181 / DW-183 — an honest history: a failed query fails the read, and
    // a corrupt row is flagged unreadable instead of reported as a `grant`.
    const STAMP = '2026-02-16T00:00:00.000Z';
    const auditRow = (id: string, extra: Record<string, unknown>) => ({
      id,
      type: 'AuditLog',
      properties: {
        event_type: 'consent_change',
        integration: 'gmail',
        timestamp: STAMP,
        ...extra,
      },
      created_at: STAMP,
    });
    const returnAuditRows = (rows: unknown[]): void => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: rows, total: rows.length, limit: 50, offset: 0 },
      });
    };
    const unreadableEntry = (id: string) => ({
      id,
      integration_type: 'gmail',
      action: null,
      scopes: [],
      timestamp: STAMP,
      unreadable: true,
    });

    it.each(['grant', 'revoke', 'grandfather', 'decline'] as const)(
      'returns a valid %s row with its scopes and no unreadable key',
      async (action) => {
        returnAuditRows([
          auditRow('audit_ok', {
            metadata_json: JSON.stringify({ action, scopes: ['read_emails'] }),
          }),
        ]);

        const result = await consentService.getConsentHistory('gmail');

        expect(result.success).toBe(true);
        expect(result.data).toStrictEqual([
          {
            id: 'audit_ok',
            integration_type: 'gmail',
            action,
            scopes: ['read_emails'],
            timestamp: STAMP,
          },
        ]);
        expect(logger.warn).not.toHaveBeenCalled();
      }
    );

    it.each([
      [
        'a failed result',
        { success: false, error: 'disk I/O error' },
        'disk I/O error',
      ],
      ['a result without success', { data: { entities: [] } }, 'unknown'],
      ['an undefined result', undefined, 'unknown'],
    ])(
      'fails the read on %s instead of returning an empty history',
      async (_label, queryResult, cause) => {
        mockEntityService.queryEntities.mockResolvedValueOnce(queryResult);

        const result = await consentService.getConsentHistory('gmail');

        expect(result.success).toBe(false);
        expect(result.data).toBeUndefined();
        expect(result.error).toContain(
          `Consent audit query failed for gmail: ${cause}`
        );
      }
    );

    it('shares the audit-query guard with the grandfather audit repair', async () => {
      // findConsentEntity reads a grandfathered row; the AuditLog query fails.
      mockEntityService.queryEntities.mockImplementation(
        async (filters: { type: string }) =>
          filters.type === 'Consent'
            ? {
                success: true,
                data: {
                  entities: [
                    {
                      id: 'consent_gf',
                      type: 'Consent',
                      properties: {
                        integration_type: 'gmail',
                        granted: true,
                        scopes: ['read_emails'],
                        source: 'grandfathered',
                        granted_at: STAMP,
                        revoked_at: null,
                      },
                      created_at: STAMP,
                    },
                  ],
                  total: 1,
                  limit: 50,
                  offset: 0,
                },
              }
            : { success: false, error: 'disk I/O error' }
      );

      const repair = await consentService.grantConsent(
        'gmail',
        undefined,
        'grandfathered'
      );
      const history = await consentService.getConsentHistory('gmail');

      expect(repair.success).toBe(false);
      expect(history.success).toBe(false);
      expect(repair.error).toBe(
        'Consent audit query failed for gmail: disk I/O error'
      );
      expect(history.error).toBe(repair.error);
      expect(mockAuditLogService.logEvent).not.toHaveBeenCalled();
    });

    it.each([
      ['missing metadata', 'absent', {}],
      ['missing metadata', 'null', { metadata_json: null }],
      ['missing metadata', 'empty', { metadata_json: '' }],
      ['malformed metadata', 'not JSON', { metadata_json: '{not json' }],
      ['malformed metadata', 'JSON null', { metadata_json: 'null' }],
      ['malformed metadata', 'a JSON string', { metadata_json: '"grant"' }],
      ['malformed metadata', 'a JSON array', { metadata_json: '[]' }],
      [
        'malformed metadata',
        'a non-string value',
        { metadata_json: { action: 'grant', scopes: [] } },
      ],
      [
        'unknown action',
        'approve',
        { metadata_json: JSON.stringify({ action: 'approve', scopes: [] }) },
      ],
      [
        'unknown action',
        'no action key',
        { metadata_json: JSON.stringify({ scopes: ['read_emails'] }) },
      ],
      [
        'bad scopes',
        'scopes missing',
        { metadata_json: JSON.stringify({ action: 'grant' }) },
      ],
      [
        'bad scopes',
        'scopes not an array',
        { metadata_json: JSON.stringify({ action: 'revoke', scopes: 'x' }) },
      ],
      [
        'bad scopes',
        'a non-string scope',
        {
          metadata_json: JSON.stringify({
            action: 'grant',
            scopes: ['read_emails', 42],
          }),
        },
      ],
    ])(
      '%s (%s) comes back unreadable, never as a grant',
      async (_row, _variant, extra) => {
        returnAuditRows([auditRow('audit_bad', extra)]);

        const result = await consentService.getConsentHistory('gmail');

        expect(result.success).toBe(true);
        expect(result.data).toStrictEqual([unreadableEntry('audit_bad')]);
        expect(logger.warn).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledWith(
          expect.stringContaining(CORRUPT_CONSENT_AUDIT_MARKER),
          { audit_id: 'audit_bad', integration_type: 'gmail' }
        );
      }
    );

    it('keeps every row of a mixed history in query order, flagging only the corrupt ones', async () => {
      returnAuditRows([
        auditRow('audit_grant', {
          metadata_json: JSON.stringify({
            action: 'grant',
            scopes: ['read_emails'],
          }),
        }),
        auditRow('audit_corrupt_revoke', {
          metadata_json: JSON.stringify({
            action: 'revoked',
            scopes: ['RAW_METADATA_SENTINEL'],
          }),
        }),
        auditRow('audit_revoke', {
          metadata_json: JSON.stringify({ action: 'revoke', scopes: [] }),
        }),
        auditRow('audit_null', { metadata_json: null }),
      ]);

      const result = await consentService.getConsentHistory('gmail');

      expect(result.success).toBe(true);
      expect(result.data).toStrictEqual([
        {
          id: 'audit_grant',
          integration_type: 'gmail',
          action: 'grant',
          scopes: ['read_emails'],
          timestamp: STAMP,
        },
        unreadableEntry('audit_corrupt_revoke'),
        {
          id: 'audit_revoke',
          integration_type: 'gmail',
          action: 'revoke',
          scopes: [],
          timestamp: STAMP,
        },
        unreadableEntry('audit_null'),
      ]);
      // One warn per corrupt row, ids only — never the raw metadata content.
      expect(vi.mocked(logger.warn).mock.calls.map(([, meta]) => meta)).toEqual(
        [
          { audit_id: 'audit_corrupt_revoke', integration_type: 'gmail' },
          { audit_id: 'audit_null', integration_type: 'gmail' },
        ]
      );
      expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain(
        'RAW_METADATA_SENTINEL'
      );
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
    /** Make the next Consent lookup return one granted gmail row. */
    const withGrantedGmailRow = (): void => {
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
                granted_at: '2026-01-01T00:00:00.000Z',
                revoked_at: null,
              },
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        },
      });
    };

    it('fails the consent operation when audit logging throws', async () => {
      mockAuditLogService.logEvent.mockRejectedValueOnce(
        new Error('Audit log creation failed')
      );

      const result = await consentService.grantConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Audit log creation failed');
      expectRolledBack();
    });

    it('fails the consent operation when audit logging returns failure', async () => {
      mockAuditLogService.logEvent.mockResolvedValueOnce({
        success: false,
        error: 'audit unavailable',
      });

      const result = await consentService.grantConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain('audit unavailable');
      expectRolledBack();
    });

    it('fails mutation operations without an AuditLogService', async () => {
      const serviceWithoutAudit = new ConsentService(mockDb, mockEntityService);

      const result = await serviceWithoutAudit.grantConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain('AuditLogService is unavailable');
      expectRolledBack();
    });

    it('fails a revoke when audit logging returns failure', async () => {
      withGrantedGmailRow();
      mockAuditLogService.logEvent.mockResolvedValueOnce({
        success: false,
        error: 'audit unavailable',
      });

      const result = await consentService.revokeConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain('audit unavailable');
      expect(mockEntityService.updateEntity).toHaveBeenCalledTimes(1);
      expectRolledBack();
    });

    it('fails a revoke when audit logging throws', async () => {
      withGrantedGmailRow();
      mockAuditLogService.logEvent.mockRejectedValueOnce(
        new Error('Audit log creation failed')
      );

      const result = await consentService.revokeConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Audit log creation failed');
      expectRolledBack();
    });

    it('fails a revoke without an AuditLogService', async () => {
      withGrantedGmailRow();
      const serviceWithoutAudit = new ConsentService(mockDb, mockEntityService);

      const result = await serviceWithoutAudit.revokeConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain('AuditLogService is unavailable');
      expectRolledBack();
    });

    it('rolls back a grandfather audit repair whose audit write fails', async () => {
      // A grandfathered row left without its audit (pre-fix data): the
      // repair branch writes the audit inside the same transaction.
      const store = createFakeEntityStore([
        {
          id: 'grandfathered',
          type: 'Consent',
          properties: {
            integration_type: 'gmail',
            granted: true,
            scopes: ['read_emails'],
            source: 'grandfathered',
            granted_at: '2026-01-01T00:00:00.000Z',
            revoked_at: null,
          },
        },
      ]);
      mockAuditLogService.logEvent.mockResolvedValueOnce({
        success: false,
        error: 'audit unavailable',
      });
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );

      const result = await service.grantConsent(
        'gmail',
        undefined,
        'grandfathered'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('audit unavailable');
      expect(mockAuditLogService.logEvent).toHaveBeenCalledTimes(1);
      expectRolledBack();
    });

    it.each([
      ['grant', (service: ConsentService) => service.grantConsent('gmail')],
      ['revoke', (service: ConsentService) => service.revokeConsent('gmail')],
    ] as const)(
      'commits the %s and its audit in ONE transaction',
      async (_label, write) => {
        withGrantedGmailRow();

        const result = await write(consentService);

        expect(result.success).toBe(true);
        expect(mockTx.beginTransaction).toHaveBeenCalledTimes(1);
        expect(mockTx.commit).toHaveBeenCalledTimes(1);
        expect(mockTx.rollback).not.toHaveBeenCalled();
        // The lookup, the Consent write and the audit all sit between BEGIN
        // and COMMIT.
        const begunAt = mockTx.beginTransaction.mock.invocationCallOrder[0];
        const committedAt = mockTx.commit.mock.invocationCallOrder[0];
        const insideTransaction = [
          mockEntityService.queryEntities.mock.invocationCallOrder[0],
          mockEntityService.updateEntity.mock.invocationCallOrder[0],
          mockAuditLogService.logEvent.mock.invocationCallOrder[0],
        ];
        for (const order of insideTransaction) {
          expect(order).toBeGreaterThan(begunAt);
          expect(order).toBeLessThan(committedAt);
        }
      }
    );
  });

  // ==================== Story 62.1 — provenance + serialisation ==========

  describe('consent provenance (Story 62.1)', () => {
    it('defaults source to user_granted on the create branch', async () => {
      await consentService.grantConsent('gmail');

      expect(mockEntityService.createEntity).toHaveBeenCalledWith(
        'Consent',
        expect.objectContaining({ source: 'user_granted' })
      );
    });

    it('returns the source on the resulting IntegrationConsent', async () => {
      const result = await consentService.grantConsent('gmail');

      expect(result.success).toBe(true);
      expect(result.data!.source).toBe('user_granted');
    });

    it('persists source on the update branch when a user re-grants', async () => {
      const store = createFakeEntityStore([
        {
          id: 'existing',
          type: 'Consent',
          properties: {
            integration_type: 'gmail',
            granted: false,
            scopes: [],
            source: 'grandfathered',
            revoked_at: '2026-01-01T00:00:00.000Z',
          },
        },
      ]);
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );

      const result = await service.grantConsent(
        'gmail',
        undefined,
        'user_granted'
      );

      expect(result.success).toBe(true);
      expect(store.entityService.createEntity).not.toHaveBeenCalled();
      expect(store.entities).toHaveLength(1);
      expect(store.entities[0].properties.source).toBe('user_granted');
      expect(store.entities[0].properties.granted).toBe(true);
      expect(result.data!.source).toBe('user_granted');
    });

    it('writes source grandfathered when the backfill mints a record', async () => {
      const store = createFakeEntityStore();
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );

      const result = await service.grantConsent(
        'mac_contacts',
        undefined,
        'grandfathered'
      );

      expect(result.success).toBe(true);
      expect(result.data!.source).toBe('grandfathered');
      expect(store.entityService.createEntity).toHaveBeenCalledWith(
        'Consent',
        expect.objectContaining({
          integration_type: 'mac_contacts',
          granted: true,
          source: 'grandfathered',
        })
      );
    });

    // AC3 — the guard that stops the backfill restamping a genuine user grant.
    it('REFUSES to downgrade an existing record to grandfathered', async () => {
      const store = createFakeEntityStore([
        {
          id: 'user-grant',
          type: 'Consent',
          properties: {
            integration_type: 'gmail',
            granted: true,
            scopes: ['read_emails'],
            source: 'user_granted',
            granted_at: '2026-01-01T00:00:00.000Z',
            revoked_at: null,
          },
        },
      ]);
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );

      const result = await service.grantConsent(
        'gmail',
        undefined,
        'grandfathered'
      );

      // Reports success, writes nothing, leaves the record untouched.
      expect(result.success).toBe(true);
      expect(store.entityService.createEntity).not.toHaveBeenCalled();
      expect(store.entityService.updateEntity).not.toHaveBeenCalled();
      expect(store.entities).toHaveLength(1);
      expect(store.entities[0].properties).toMatchObject({
        source: 'user_granted',
        granted_at: '2026-01-01T00:00:00.000Z',
        scopes: ['read_emails'],
      });
      expect(result.data!.source).toBe('user_granted');
      // And no audit entry is fabricated for a grant that never happened.
      expect(mockAuditLogService.logEvent).not.toHaveBeenCalled();
    });

    // AC9 — idempotency comes from AC3 plus an audit existence check.
    it('leaves exactly one record when the backfill runs twice', async () => {
      const store = createFakeEntityStore();
      const auditLogService = new AuditLogService(
        mockDb as never,
        store.entityService as never
      );
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        auditLogService
      );

      await service.grantConsent('gmail', undefined, 'grandfathered');
      await service.grantConsent('gmail', undefined, 'grandfathered');

      expect(
        store.entities.filter((entity) => entity.type === 'Consent')
      ).toHaveLength(1);
      expect(
        store.entities.filter((entity) => entity.type === 'AuditLog')
      ).toHaveLength(1);
      expect(store.entityService.updateEntity).not.toHaveBeenCalled();
    });

    it('repairs a missing grandfather audit before a retry succeeds', async () => {
      const store = createFakeEntityStore();
      const realAuditLogService = new AuditLogService(
        mockDb as never,
        store.entityService as never
      );
      const auditLogService = {
        logEvent: vi
          .fn()
          .mockResolvedValueOnce({ success: false, error: 'audit unavailable' })
          .mockImplementation(
            (...args: Parameters<AuditLogService['logEvent']>) =>
              realAuditLogService.logEvent(...args)
          ),
      };
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        auditLogService as any
      );

      const first = await service.grantConsent(
        'gmail',
        undefined,
        'grandfathered'
      );
      const second = await service.grantConsent(
        'gmail',
        undefined,
        'grandfathered'
      );
      const third = await service.grantConsent(
        'gmail',
        undefined,
        'grandfathered'
      );

      expect(first.success).toBe(false);
      expect(second.success).toBe(true);
      expect(third.success).toBe(true);
      // The failed first attempt rolled back; the two successes committed.
      // The fake store cannot undo its write, so the second call still takes
      // the repair branch — on real SQLite the rollback removes the row and
      // the repair branch only meets pre-fix data (see
      // tests/integration/privacy/consent-audit-atomicity.test.ts).
      expect(mockTx.rollback).toHaveBeenCalledTimes(1);
      expect(mockTx.commit).toHaveBeenCalledTimes(2);
      expect(auditLogService.logEvent).toHaveBeenCalledTimes(2);
      expect(
        store.entities.filter((entity) => entity.type === 'Consent')
      ).toHaveLength(1);
      expect(
        store.entities.filter((entity) => entity.type === 'AuditLog')
      ).toHaveLength(1);
    });
  });

  // ==================== Story 62.2 — audit-only decline =================

  describe('recordDecline (Story 62.2 AC7)', () => {
    // Asserted against the rows the store actually holds. getConsentHistory
    // filters are allowlisted as of Story 62.6 AC7; the node-db proof lives in
    // tests/integration/privacy/audit-log-filter-allowlist.test.ts.
    it('writes one decline AuditLog row and no Consent entity', async () => {
      const store = createFakeEntityStore();
      const auditLogService = new AuditLogService(
        mockDb as never,
        store.entityService as never
      );
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        auditLogService
      );

      const result = await service.recordDecline('gmail', ['read_emails']);

      expect(result.success).toBe(true);
      expect(result.data!.integration_type).toBe('gmail');
      expect(result.data!.scopes).toEqual(['read_emails']);

      expect(store.entities.filter((e) => e.type === 'Consent')).toEqual([]);

      const auditRows = store.entities.filter((e) => e.type === 'AuditLog');
      expect(auditRows).toHaveLength(1);
      expect(auditRows[0].properties).toMatchObject({
        event_type: 'consent_change',
        integration: 'gmail',
        description: 'Consent declined for gmail',
        processed_locally: true,
      });
      expect(JSON.parse(auditRows[0].properties.metadata_json)).toEqual({
        action: 'decline',
        scopes: ['read_emails'],
      });
    });

    it('falls back to the integration default scopes', async () => {
      const store = createFakeEntityStore();
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        new AuditLogService(mockDb as never, store.entityService as never)
      );

      const result = await service.recordDecline('mac_contacts');

      expect(result.data!.scopes).toEqual(['read_contacts', 'write_contacts']);
      const auditRows = store.entities.filter((e) => e.type === 'AuditLog');
      expect(JSON.parse(auditRows[0].properties.metadata_json).scopes).toEqual([
        'read_contacts',
        'write_contacts',
      ]);
    });

    it('leaves hasConsent false — a decline is not a stored decision', async () => {
      const store = createFakeEntityStore();
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        new AuditLogService(mockDb as never, store.entityService as never)
      );

      await service.recordDecline('gmail');

      const consent = await service.getConsent('gmail');
      expect(consent.data!.granted).toBe(false);
      expect(consent.data!.granted_at).toBeNull();
      expect(consent.data!.revoked_at).toBeNull();
      expect((await service.hasConsent('gmail')).data).toBe(false);
    });

    it('fails when the audit write fails', async () => {
      mockAuditLogService.logEvent.mockResolvedValueOnce({
        success: false,
        error: 'Audit log creation failed',
      });

      const result = await consentService.recordDecline('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Audit log creation failed');
      expect(mockEntityService.createEntity).not.toHaveBeenCalled();
    });
  });

  describe('audit action union (Story 62.1 AC4/AC14)', () => {
    it('describes a grandfathered grant without mangling the verb', async () => {
      const store = createFakeEntityStore();
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );

      await service.grantConsent('gmail', undefined, 'grandfathered');

      expect(mockAuditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        'Consent grandfathered for gmail',
        expect.objectContaining({
          integration: 'gmail',
          metadata_json: expect.stringContaining('"action":"grandfather"'),
        })
      );
    });

    it('still describes a plain grant and revoke correctly', async () => {
      await consentService.grantConsent('gmail');
      expect(mockAuditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        'Consent granted for gmail',
        expect.anything()
      );

      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'existing_consent',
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
      await consentService.revokeConsent('gmail');
      expect(mockAuditLogService.logEvent).toHaveBeenCalledWith(
        'consent_change',
        'Consent revoked for gmail',
        expect.anything()
      );
    });

    it('reads a grandfather action back out of the history metadata', async () => {
      mockEntityService.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'audit-1',
              type: 'AuditLog',
              created_at: '2026-08-17T00:00:00.000Z',
              properties: {
                metadata_json: JSON.stringify({
                  action: 'grandfather',
                  scopes: ['read_emails'],
                }),
                timestamp: '2026-08-17T00:00:00.000Z',
              },
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        },
      });

      const result = await consentService.getConsentHistory('gmail');

      expect(result.success).toBe(true);
      expect(result.data![0].action).toBe('grandfather');
    });
  });

  // AC12 — the guard and the write must live in ONE critical section, and the
  // mutex must be module-level: ConsentService is constructed in three
  // independent places, so an instance field would serialise only one of them.
  describe('concurrent writes (Story 62.1 AC12)', () => {
    it('two concurrent grants for one integration produce exactly one record', async () => {
      const store = createFakeEntityStore();
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );

      await Promise.all([
        service.grantConsent('gmail'),
        service.grantConsent('gmail'),
      ]);

      expect(store.entities).toHaveLength(1);
      expect(store.entityService.createEntity).toHaveBeenCalledTimes(1);
    });

    it('serialises across INDEPENDENT ConsentService instances', async () => {
      const store = createFakeEntityStore();
      const serviceA = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );
      const serviceB = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );

      await Promise.all([
        serviceA.grantConsent('gmail'),
        serviceB.grantConsent('gmail', undefined, 'grandfathered'),
      ]);

      expect(store.entities).toHaveLength(1);
      // Whichever ordering wins, the grandfathered write can never overwrite
      // the user grant (AC3 is the second line of defence).
      expect(store.entities[0].properties.integration_type).toBe('gmail');
      expect(store.entities[0].properties.granted).toBe(true);
    });

    it('writes one record per integration for concurrent DIFFERENT-integration grants', async () => {
      const store = createFakeEntityStore();
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );

      await Promise.all([
        service.grantConsent('gmail'),
        service.grantConsent('mac_contacts'),
      ]);

      expect(store.entities).toHaveLength(2);
    });

    it('serialises a revoke behind an in-flight grant for the same integration', async () => {
      const store = createFakeEntityStore();
      const originalCreate =
        store.entityService.createEntity.getMockImplementation()!;
      let releaseCreate!: () => void;
      let signalCreateStarted!: () => void;
      const createStarted = new Promise<void>((resolve) => {
        signalCreateStarted = resolve;
      });
      const createMayFinish = new Promise<void>((resolve) => {
        releaseCreate = resolve;
      });
      store.entityService.createEntity.mockImplementationOnce(
        async (...args: unknown[]) => {
          signalCreateStarted();
          await createMayFinish;
          return originalCreate(...args);
        }
      );
      const service = new ConsentService(
        mockDb,
        store.entityService as any,
        mockAuditLogService
      );

      const grant = service.grantConsent('gmail');
      await createStarted;
      const revoke = service.revokeConsent('gmail');
      releaseCreate();
      const [grantResult, revokeResult] = await Promise.all([grant, revoke]);

      expect(grantResult.success).toBe(true);
      expect(revokeResult.success).toBe(true);
      expect(store.entities).toHaveLength(1);
      expect(store.entities[0].properties.granted).toBe(false);
      expect(store.entities[0].properties.revoked_at).toBeTruthy();
    });
  });

  /**
   * Story 62.3 AC12 (FR31) — `findConsentEntity` no longer passes
   * `{ limit: 1 }`, so duplicates become observable, get logged, and resolve by
   * newest stamp rather than by newest creation.
   *
   * The fixtures below always order `created_at` OPPOSITE to the stamps, so an
   * implementation that drops the limit but still returns `entities[0]` fails.
   */
  describe('findConsentEntity — duplicate Consent rows (AC12)', () => {
    /** Rows come back in `created_at DESC` order, as the query builder emits. */
    function returnRows(rows: any[]): void {
      mockEntityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: rows, total: rows.length, limit: 50, offset: 0 },
      });
    }

    const row = (
      id: string,
      properties: Record<string, unknown>,
      created_at: string
    ) => ({ id, type: 'Consent', properties, created_at });

    it('drops the limit so more than one row can be observed', async () => {
      returnRows([]);

      await consentService.getConsent('gmail');

      expect(mockEntityService.queryEntities).toHaveBeenCalledWith({
        type: 'Consent',
        properties: { integration_type: 'gmail' },
      });
    });

    it('picks the newest granted_at even when it is the oldest-created row', async () => {
      returnRows([
        row(
          'consent_newest_created',
          {
            integration_type: 'gmail',
            granted: true,
            scopes: ['oldest_stamp'],
            granted_at: '2026-01-15T00:00:00.000Z',
          },
          '2026-02-01T00:00:00.000Z'
        ),
        row(
          'consent_newest_stamp',
          {
            integration_type: 'gmail',
            granted: true,
            scopes: ['newest_stamp'],
            granted_at: '2026-03-01T00:00:00.000Z',
          },
          '2026-01-01T00:00:00.000Z'
        ),
      ]);

      const result = await consentService.getConsent('gmail');

      expect(result.data!.scopes).toEqual(['newest_stamp']);
      expect(result.data!.granted_at).toBe('2026-03-01T00:00:00.000Z');
    });

    it('coalesces a missing granted_at on a revoked row', async () => {
      // `revokeConsent` writes `revoked_at` with NO `granted_at`, so the
      // recency comparison legitimately sees a null there.
      returnRows([
        row(
          'consent_stale_grant',
          {
            integration_type: 'gmail',
            granted: true,
            scopes: ['stale'],
            granted_at: '2026-02-01T00:00:00.000Z',
          },
          '2026-03-01T00:00:00.000Z'
        ),
        row(
          'consent_revoked',
          {
            integration_type: 'gmail',
            granted: false,
            scopes: [],
            revoked_at: '2026-04-01T00:00:00.000Z',
          },
          '2026-01-01T00:00:00.000Z'
        ),
      ]);

      const result = await consentService.getConsent('gmail');

      expect(result.data!.granted).toBe(false);
      expect(result.data!.revoked_at).toBe('2026-04-01T00:00:00.000Z');
    });

    it('falls back to created_at when a row carries no stamp at all', async () => {
      returnRows([
        row(
          'consent_unstamped_old',
          { integration_type: 'gmail', granted: true, scopes: ['older'] },
          '2026-01-01T00:00:00.000Z'
        ),
        row(
          'consent_unstamped_new',
          { integration_type: 'gmail', granted: true, scopes: ['newer'] },
          '2026-05-01T00:00:00.000Z'
        ),
      ]);

      const result = await consentService.getConsent('gmail');

      expect(result.data!.scopes).toEqual(['newer']);
    });

    it('breaks an exact tie on id STRING comparison, deterministically', async () => {
      const stamp = '2026-03-01T00:00:00.000Z';
      returnRows([
        row(
          'consent_aaa',
          {
            integration_type: 'gmail',
            granted: true,
            scopes: ['a'],
            granted_at: stamp,
          },
          stamp
        ),
        row(
          'consent_zzz',
          {
            integration_type: 'gmail',
            granted: true,
            scopes: ['z'],
            granted_at: stamp,
          },
          stamp
        ),
      ]);

      const result = await consentService.getConsent('gmail');

      // Greatest id wins; `localeCompare` is locale-sensitive and would not be
      // reproducible across machines.
      expect(result.data!.scopes).toEqual(['z']);
    });

    it('logs the duplicate condition once, with a greppable marker and count', async () => {
      const { logger } = await import('../../../../src/utils/logger');
      returnRows([
        row(
          'consent_a',
          {
            integration_type: 'gmail',
            granted: true,
            granted_at: '2026-01-01T00:00:00.000Z',
          },
          '2026-01-01T00:00:00.000Z'
        ),
        row(
          'consent_b',
          {
            integration_type: 'gmail',
            granted: true,
            granted_at: '2026-02-01T00:00:00.000Z',
          },
          '2026-02-01T00:00:00.000Z'
        ),
      ]);

      await consentService.getConsent('gmail');

      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining(DUPLICATE_CONSENT_MARKER),
        { integration_type: 'gmail', duplicate_count: 2 }
      );
    });

    it('stays silent and byte-identical for the single-record case', async () => {
      const { logger } = await import('../../../../src/utils/logger');
      returnRows([
        row(
          'consent_only',
          {
            integration_type: 'gmail',
            granted: true,
            scopes: ['read_emails'],
            granted_at: '2026-02-16T00:00:00.000Z',
            revoked_at: null,
          },
          '2026-02-16T00:00:00.000Z'
        ),
      ]);

      const result = await consentService.getConsent('gmail');

      expect(result.data).toMatchObject({
        integration_type: 'gmail',
        granted: true,
        scopes: ['read_emails'],
        granted_at: '2026-02-16T00:00:00.000Z',
        revoked_at: null,
      });
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it('propagates a failed Consent query (AC5 — must not look like absent)', async () => {
      mockEntityService.queryEntities.mockResolvedValue({
        success: false,
        error: 'db locked',
      });

      const result = await consentService.getConsent('gmail');

      expect(result.success).toBe(false);
    });

    it('keeps an unparseable revoked_at when granted (FR30 fail-closed)', async () => {
      returnRows([
        row(
          'consent-corrupt',
          {
            integration_type: 'gmail',
            granted: true,
            scopes: ['read_emails'],
            granted_at: '2026-02-16T00:00:00.000Z',
            revoked_at: 'not-a-date',
          },
          '2026-02-16T00:00:00.000Z'
        ),
      ]);

      const result = await consentService.getConsent('gmail');

      expect(result.success).toBe(true);
      expect(result.data?.granted).toBe(true);
      expect(result.data?.revoked_at).not.toBeNull();
    });

    it.each(['', 42, { corrupt: true }])(
      'keeps a malformed non-null revoked_at when revoked (%j)',
      async (revokedAt) => {
        returnRows([
          row(
            'consent-corrupt-revocation',
            {
              integration_type: 'gmail',
              granted: false,
              scopes: [],
              revoked_at: revokedAt,
            },
            '2026-02-16T00:00:00.000Z'
          ),
        ]);

        const result = await consentService.getConsent('gmail');

        expect(result.success).toBe(true);
        expect(result.data?.granted).toBe(false);
        expect(result.data?.revoked_at).not.toBeNull();
      }
    );
  });
});
