/**
 * Privacy IPC Handlers Unit Tests
 * Story 6-4: Manage Consent Per Integration
 * Story 6-5: View Integration Data Access Descriptions
 * Story 6-6: View Audit Log
 * Story 6-11: No Third-Party Data Transmission
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerPrivacyHandlers } from '../../../src/electron/handlers/migrated/privacyHandlers';
import type { Services } from '../../../src/types/serviceManager';
import { ConsentService } from '../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';
import { schemas } from '../../../src/electron/validation/schemas';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Story 71.4: a revoke tells the ledger to notify the host's live sessions.
const { mockLedgerRevokeHost, mockLedgerRestoreHost } = vi.hoisted(() => ({
  mockLedgerRevokeHost: vi.fn((_host: string) => 0),
  mockLedgerRestoreHost: vi.fn((_host: string) => 0),
}));
vi.mock('../../../src/electron/main/agentLedger', () => ({
  revokeHost: (host: string) => mockLedgerRevokeHost(host),
  restoreHost: (host: string) => mockLedgerRestoreHost(host),
}));

describe('Privacy IPC Handlers', () => {
  let mockFactory: any;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory: mockFactory, registeredHandlers } = makeMockFactory());

    const db = {
      isConnected: vi.fn().mockReturnValue(true),
      // grant/revoke run inside TransactionManager.withTransaction.
      beginTransaction: vi.fn(),
      commit: vi.fn(),
      rollback: vi.fn(),
    };
    const kgEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'consent_1', type: 'Consent', properties: {} },
      }),
      updateEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'consent_1', type: 'Consent', properties: {} },
      }),
      queryEntities: vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [], total: 0, limit: 50, offset: 0 },
      }),
    };
    const auditLogService = new AuditLogService(
      db as never,
      kgEntityService as never
    );
    const consentService = new ConsentService(
      db as never,
      kgEntityService as never,
      auditLogService
    );

    mockServices = {
      db,
      kgEntityService,
      consentService,
      auditLogService,
      secureConfigService: null,
    } as any;

    registerPrivacyHandlers(mockFactory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(mockFactory, [
        'kg:privacy:getConsents',
        'kg:privacy:grantConsent',
        'kg:privacy:revokeConsent',
        'kg:privacy:getAgentHostGrant',
        'kg:privacy:listAgentHostGrants',
        'kg:privacy:updateAgentHostGrant',
        'kg:privacy:declineConsent',
        'kg:privacy:getConsent',
        'kg:privacy:getConsentHistory',
        'kg:privacy:hasConsent',
        'kg:privacy:getIntegrationManifest',
        'kg:privacy:getIntegrationManifests',
        'kg:privacy:getAuditLog',
        'kg:privacy:getAgentActivity',
        'kg:privacy:getAgentActivityCounter',
        'kg:privacy:exportAuditLog',
        'kg:privacy:getTelemetryStatus',
        'kg:privacy:setTelemetryEnabled',
        'kg:privacy:getTelemetryDataDescription',
        'kg:privacy:getNetworkAllowlist',
        'kg:privacy:verifyRequest',
      ]);
    });
  });

  describe('Handler Execution', () => {
    it('should call getAllConsents on getConsents handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getConsents');

      // Mock the queryEntities to return data for all 3 integrations
      const mockEntity = mockServices.kgEntityService as any;
      mockEntity.queryEntities
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [], total: 0, limit: 50, offset: 0 },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [], total: 0, limit: 50, offset: 0 },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [], total: 0, limit: 50, offset: 0 },
        });

      const result = await handler.handler({});
      expect(result.success).toBe(true);
      // gmail, mac_contacts, linkedin, outlook (Story 54.1) + 3 ai_cloud_*
      expect(result.data).toHaveLength(7);
    });

    it('getConsents still succeeds when one stored row is unreadable, flagging only that row (retro item 23)', async () => {
      // Dropping the row would make it look absent and failing the list would
      // make every healthy integration look unknown, so the one bad
      // integration travels as `unreadable: true` and the renderer maps only
      // that card and Settings row to CONSENT_UNAVAILABLE.
      const handler = registeredHandlers.get('kg:privacy:getConsents');
      const mockEntity = mockServices.kgEntityService as any;
      mockEntity.queryEntities.mockResolvedValueOnce({
        success: true,
        data: {
          entities: [
            {
              id: 'consent_corrupt',
              type: 'Consent',
              properties: { integration_type: 'gmail', granted: 'true' },
            },
          ],
          total: 1,
          limit: 50,
          offset: 0,
        },
      });

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(7);
      expect(result.data[0]).toMatchObject({
        integration_type: 'gmail',
        granted: false,
        revoked_at: null,
        unreadable: true,
      });
      expect(
        result.data
          .slice(1)
          .some((row: { unreadable?: boolean }) => row.unreadable === true)
      ).toBe(false);
    });

    it('should call grantConsent on grantConsent handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:grantConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
        scopes: ['read_emails'],
      });

      expect(result.success).toBe(true);
      expect(result.data.granted).toBe(true);
    });

    it.each([
      'grantConsent',
      'declineConsent',
      'revokeConsent',
      'getConsent',
      'getConsentHistory',
      'hasConsent',
      'getIntegrationManifest',
    ] as const)(
      'accepts an outlook payload on the %s schema (Story 54.1)',
      (name) => {
        const parsed = schemas.privacy[name].safeParse({
          integration_type: 'outlook',
        });
        expect(parsed.success).toBe(true);
      }
    );

    it('derives user_granted provenance instead of trusting renderer input', async () => {
      const parsed = schemas.privacy.grantConsent.parse({
        integration_type: 'gmail',
        source: 'grandfathered',
      });
      expect(parsed).not.toHaveProperty('source');

      const consentService = mockServices.consentService as ConsentService;
      const grantSpy = vi.spyOn(consentService, 'grantConsent');
      const handler = registeredHandlers.get('kg:privacy:grantConsent');

      await handler.handler({
        integration_type: 'gmail',
        source: 'grandfathered',
      });

      expect(grantSpy).toHaveBeenCalledWith('gmail', undefined, 'user_granted');
    });

    it('should call revokeConsent on revokeConsent handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:revokeConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(result.data.granted).toBe(false);
    });

    // Story 62.2 (FR20) — a decline is audit-only. The handler must not
    // produce a Consent entity, so nothing can later read it as a decision.
    it('should record a decline without writing a Consent entity', async () => {
      const handler = registeredHandlers.get('kg:privacy:declineConsent');
      const mockEntity = mockServices.kgEntityService as any;

      const result = await handler.handler({
        integration_type: 'gmail',
        scopes: ['read_emails'],
      });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('gmail');
      expect(result.data.scopes).toEqual(['read_emails']);

      const createdTypes = mockEntity.createEntity.mock.calls.map(
        ([type]: [string]) => type
      );
      expect(createdTypes).not.toContain('Consent');
      expect(createdTypes).toContain('AuditLog');
      expect(mockEntity.updateEntity).not.toHaveBeenCalled();
    });

    it('should call getConsent on getConsent handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('gmail');
    });

    it('should call getConsentHistory on getConsentHistory handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getConsentHistory');

      const result = await handler.handler({
        integration_type: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    // DW-181 — a failed AuditLog query must not resolve to "no audit trail".
    it('rejects getConsentHistory with the audit-query error when the query fails', async () => {
      const handler = registeredHandlers.get('kg:privacy:getConsentHistory');
      (mockServices.kgEntityService as any).queryEntities.mockResolvedValueOnce(
        { success: false, error: 'disk I/O error' }
      );

      await expect(
        handler.handler({ integration_type: 'gmail' })
      ).rejects.toThrow('Consent audit query failed for gmail: disk I/O error');
    });

    // DW-183 — a corrupt audit row is flagged, never reported as a grant.
    it('returns a corrupt audit row as unreadable next to the healthy one', async () => {
      const handler = registeredHandlers.get('kg:privacy:getConsentHistory');
      const stamp = '2026-02-16T00:00:00.000Z';
      (mockServices.kgEntityService as any).queryEntities.mockResolvedValueOnce(
        {
          success: true,
          data: {
            entities: [
              {
                id: 'audit_ok',
                type: 'AuditLog',
                properties: {
                  metadata_json: JSON.stringify({
                    action: 'revoke',
                    scopes: ['read_emails'],
                  }),
                  timestamp: stamp,
                },
                created_at: stamp,
              },
              {
                id: 'audit_corrupt',
                type: 'AuditLog',
                properties: { metadata_json: '{not json', timestamp: stamp },
                created_at: stamp,
              },
            ],
            total: 2,
            limit: 50,
            offset: 0,
          },
        }
      );

      const result = await handler.handler({ integration_type: 'gmail' });

      expect(result.success).toBe(true);
      expect(result.data).toStrictEqual([
        {
          id: 'audit_ok',
          integration_type: 'gmail',
          action: 'revoke',
          scopes: ['read_emails'],
          timestamp: stamp,
        },
        {
          id: 'audit_corrupt',
          integration_type: 'gmail',
          action: null,
          scopes: [],
          timestamp: stamp,
          unreadable: true,
        },
      ]);
    });

    it('should call hasConsent on hasConsent handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:hasConsent');

      const result = await handler.handler({
        integration_type: 'gmail',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBe(false);
    });
  });

  describe('Integration Manifest Handlers (Story 6-5)', () => {
    it('should return manifest for gmail', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      const result = await handler.handler({ integration_type: 'gmail' });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('gmail');
      expect(result.data.accessed_data).toBeDefined();
      expect(result.data.not_accessed_data).toBeDefined();
      expect(result.data.sync_direction).toBe('read_only');
    });

    it('should return manifest for mac_contacts', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      const result = await handler.handler({
        integration_type: 'mac_contacts',
      });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('mac_contacts');
      expect(result.data.sync_direction).toBe('read_write');
    });

    it('should return the read-only manifest for outlook', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      const result = await handler.handler({ integration_type: 'outlook' });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('outlook');
      expect(result.data.sync_direction).toBe('read_only');
    });

    it('should return manifest for linkedin', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      const result = await handler.handler({ integration_type: 'linkedin' });

      expect(result.success).toBe(true);
      expect(result.data.integration_type).toBe('linkedin');
    });

    it('should return error for unknown integration type', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifest'
      );
      const result = await handler.handler({
        integration_type: 'unknown' as any,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Unknown integration type');
    });

    it('should return all manifests', async () => {
      const handler = registeredHandlers.get(
        'kg:privacy:getIntegrationManifests'
      );
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(6);
      const types = result.data.map((m: any) => m.integration_type);
      expect(types).toContain('agent_host');
      expect(types).toContain('gmail');
      expect(types).toContain('mac_contacts');
      expect(types).toContain('linkedin');
      expect(types).toContain('outlook');
      expect(types).toContain('mcp');
    });
  });

  describe('Audit Log Handlers (Story 6-6)', () => {
    it('should return audit log entries on getAuditLog handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getAuditLog');

      // Mock entity service for audit log queries
      const mockEntity = mockServices.kgEntityService as any;
      mockEntity.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [], total: 0, limit: 51, offset: 0 },
      });
      mockEntity.countEntities = vi.fn().mockResolvedValueOnce({
        success: true,
        data: 0,
      });

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data.entries).toEqual([]);
      expect(result.data.total).toBe(0);
    });

    it('should pass filters to getAuditLog handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getAuditLog');

      const mockEntity = mockServices.kgEntityService as any;
      mockEntity.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [], total: 0, limit: 51, offset: 0 },
      });
      mockEntity.countEntities = vi.fn().mockResolvedValueOnce({
        success: true,
        data: 0,
      });

      const result = await handler.handler({
        filters: { event_type: 'import' },
        pagination: { limit: 10, offset: 0 },
      });

      expect(result.success).toBe(true);
    });

    it('should export audit log as JSON on exportAuditLog handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:exportAuditLog');

      const mockEntity = mockServices.kgEntityService as any;
      mockEntity.queryEntities.mockResolvedValueOnce({
        success: true,
        data: { entities: [], total: 0, limit: 10001, offset: 0 },
      });
      mockEntity.countEntities = vi.fn().mockResolvedValueOnce({
        success: true,
        data: 0,
      });

      const result = await handler.handler({ format: 'json' });

      expect(result.success).toBe(true);
      expect(result.data).toBe('[]');
    });
  });

  describe('Agent Activity (Story 71.6)', () => {
    const ENTRY = {
      id: 'a-1',
      at: '2026-11-25T10:00:00.000Z',
      host_id: 'cursor',
      session_id: 's',
      tool: 'find-contacts',
      outcome: 'refused',
      reason: 'TOOL_OFF',
      entity_ids_returned: [],
      coalesced: null,
    };
    let audit: Record<string, ReturnType<typeof vi.fn>>;
    let grants: Record<string, ReturnType<typeof vi.fn>>;

    function register(withGrants = true) {
      ({ factory: mockFactory, registeredHandlers } = makeMockFactory());
      registerPrivacyHandlers(mockFactory, {
        ...mockServices,
        auditLogService: audit as any,
        agentHostGrantService: withGrants ? (grants as any) : undefined,
      } as any);
    }

    const call = (channel: string, params: unknown) => {
      const registered = registeredHandlers.get(channel);
      return registered.handler(registered.schema.parse(params));
    };

    beforeEach(() => {
      audit = {
        getAgentActivity: vi.fn().mockResolvedValue({
          success: true,
          data: { entries: [ENTRY], total: 1, limit: 50, offset: 0 },
        }),
        countSucceededAgentCalls: vi.fn().mockResolvedValue({
          success: true,
          data: [
            { tool: 'find-contacts', count: 3 },
            { tool: 'get-contact', count: 2 },
            { tool: 'add-contact', count: 2 },
          ],
        }),
      };
      grants = {
        listGrants: vi.fn().mockResolvedValue({
          success: true,
          data: [
            { host_id: 'claude-desktop', state: 'enabled' },
            { host_id: 'lm-studio', state: 'enabled' },
          ],
        }),
      };
      register();
    });

    it('getAgentActivity forwards the chip filters and paging to the reader', async () => {
      const result = await call('kg:privacy:getAgentActivity', {
        filters: { host_id: 'cursor', outcome: 'refused' },
        pagination: { limit: 50, offset: 50 },
      });
      expect(audit.getAgentActivity).toHaveBeenCalledWith(
        { host_id: 'cursor', outcome: 'refused' },
        { limit: 50, offset: 50 }
      );
      expect(result.data.entries).toEqual([ENTRY]);
      expect(result.data.total).toBe(1);
    });

    it('getAgentActivity takes no params and refuses unknown hosts, outcomes and keys', () => {
      const schema = schemas.privacy.getAgentActivity;
      expect(schema.safeParse(undefined).success).toBe(true);
      expect(schema.safeParse({ filters: { host_id: 'nobody' } }).success).toBe(
        false
      );
      expect(schema.safeParse({ filters: { outcome: 'maybe' } }).success).toBe(
        false
      );
      expect(schema.safeParse({ filters: { tool: 'x' } }).success).toBe(false);
    });

    it('getAgentActivity throws on a failed read (the factory answers an error)', async () => {
      audit.getAgentActivity.mockResolvedValueOnce({
        success: false,
        error: 'db',
      });
      await expect(call('kg:privacy:getAgentActivity', {})).rejects.toThrow(
        'db'
      );
    });

    it('the counter: 5 questions, 2 proposals, cloud host yes', async () => {
      const result = await call('kg:privacy:getAgentActivityCounter', {});
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        questions_answered: 5,
        proposals_made: 2,
        cloud_host_enabled: true,
      });
      const since = audit.countSucceededAgentCalls.mock.calls[0][0] as string;
      const days = (Date.now() - Date.parse(since)) / 86_400_000;
      expect(days).toBeGreaterThan(6.99);
      expect(days).toBeLessThan(7.01);
    });

    it('the counter fails when either source fails', async () => {
      audit.countSucceededAgentCalls.mockResolvedValueOnce({
        success: false,
        error: 'x',
      });
      await expect(
        call('kg:privacy:getAgentActivityCounter', {})
      ).rejects.toThrow();
      grants.listGrants.mockResolvedValueOnce({ success: false, error: 'y' });
      await expect(
        call('kg:privacy:getAgentActivityCounter', {})
      ).rejects.toThrow();
      register(false);
      const unavailable = await call('kg:privacy:getAgentActivityCounter', {});
      expect(unavailable).toMatchObject({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('Network Allowlist Handlers (Story 6-11)', () => {
    it('should return allowed domains on getNetworkAllowlist handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:getNetworkAllowlist');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
      expect(result.data.length).toBeGreaterThan(0);
    });

    it('should return frozen allowlist data', async () => {
      const handler = registeredHandlers.get('kg:privacy:getNetworkAllowlist');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(Object.isFrozen(result.data)).toBe(true);
    });

    it('should verify allowed URLs on verifyRequest handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:verifyRequest');
      const result = await handler.handler({
        url: 'https://gmail.googleapis.com/api',
      });

      expect(result.success).toBe(true);
      expect(result.data.url).toBe('https://gmail.googleapis.com/api');
      expect(result.data.allowed).toBe(true);
    });

    it('should reject blocked URLs on verifyRequest handler', async () => {
      const handler = registeredHandlers.get('kg:privacy:verifyRequest');
      const result = await handler.handler({
        url: 'https://evil.example.com/steal',
      });

      expect(result.success).toBe(true);
      expect(result.data.allowed).toBe(false);
    });
  });

  describe('Assistant Host grants (Story 71.3)', () => {
    let grants: Record<string, ReturnType<typeof vi.fn>>;

    const VIEW = {
      host_id: 'claude-code',
      state: 'enabled',
      display_name: null,
      tool_modes: [
        { tool: 'find-contacts', mode: 'on', tool_class: 'read' },
        { tool: 'add-note', mode: 'propose', tool_class: 'write' },
      ],
      merge_mode: 'off',
      redacted_fields: ['email'],
      summaries_only: false,
    };

    beforeEach(() => {
      grants = {
        enableHost: vi.fn().mockResolvedValue({ success: true, data: VIEW }),
        revokeHost: vi.fn().mockResolvedValue({
          success: true,
          data: { ...VIEW, state: 'revoked' },
        }),
        getGrant: vi.fn().mockResolvedValue({ success: true, data: VIEW }),
        listGrants: vi.fn().mockResolvedValue({
          success: true,
          data: [VIEW, { ...VIEW, host_id: 'codex-cli', state: 'pending' }],
        }),
        updateGrant: vi.fn().mockResolvedValue({ success: true, data: VIEW }),
      };
      ({ factory: mockFactory, registeredHandlers } = makeMockFactory());
      registerPrivacyHandlers(mockFactory, {
        ...mockServices,
        agentHostGrantService: grants as any,
      } as any);
    });

    const call = (channel: string, params: unknown) => {
      const registered = registeredHandlers.get(channel);
      return registered.handler(registered.schema.parse(params));
    };

    it('the schemas require host_id for agent_host and refuse it elsewhere', () => {
      const grant = schemas.privacy.grantConsent;
      expect(grant.safeParse({ integration_type: 'agent_host' }).success).toBe(
        false
      );
      expect(
        grant.safeParse({ integration_type: 'agent_host', host_id: 'cursor' })
          .success
      ).toBe(true);
      expect(
        grant.safeParse({ integration_type: 'gmail', host_id: 'cursor' })
          .success
      ).toBe(false);
      expect(
        schemas.privacy.revokeConsent.safeParse({
          integration_type: 'agent_host',
          host_id: 'not-a-host',
        }).success
      ).toBe(false);
    });

    it('grantConsent / revokeConsent for agent_host route to the grant writer', async () => {
      const granted = await call('kg:privacy:grantConsent', {
        integration_type: 'agent_host',
        host_id: 'claude-code',
      });
      expect(grants.enableHost).toHaveBeenCalledWith('claude-code');
      expect(granted.data.state).toBe('enabled');

      const revoked = await call('kg:privacy:revokeConsent', {
        integration_type: 'agent_host',
        host_id: 'claude-code',
      });
      expect(grants.revokeHost).toHaveBeenCalledWith('claude-code');
      expect(revoked.data.state).toBe('revoked');
      expect(
        (mockServices.kgEntityService as any).createEntity
      ).not.toHaveBeenCalled();
    });

    it('a failed host write throws like the other consent writes', async () => {
      grants.enableHost.mockResolvedValueOnce({ success: false, error: 'x' });
      await expect(
        call('kg:privacy:grantConsent', {
          integration_type: 'agent_host',
          host_id: 'cursor',
        })
      ).rejects.toThrow('x');
    });

    it('getAgentHostGrant returns tool modes as an array, never a tool-keyed map', async () => {
      const result = await call('kg:privacy:getAgentHostGrant', {
        host_id: 'claude-code',
      });
      expect(grants.getGrant).toHaveBeenCalledWith('claude-code');
      expect(Array.isArray(result.data.tool_modes)).toBe(true);
      expect(result.data.tool_modes[0]).toEqual({
        tool: 'find-contacts',
        mode: 'on',
        tool_class: 'read',
      });
    });

    it('updateAgentHostGrant takes an array of { tool, mode } and refuses a map', async () => {
      const params = {
        host_id: 'claude-code',
        tool_modes: [{ tool: 'add-note', mode: 'off' }],
      };
      await call('kg:privacy:updateAgentHostGrant', params);
      expect(grants.updateGrant).toHaveBeenCalledWith(params);
      const schema = schemas.privacy.updateAgentHostGrant;
      expect(
        schema.safeParse({
          host_id: 'claude-code',
          tool_modes: { 'add-note': 'off' },
        }).success
      ).toBe(false);
      expect(
        schema.safeParse({ host_id: 'claude-code', merge_mode: 'direct' })
          .success
      ).toBe(false);
    });

    it('updateAgentHostGrant accepts only the redaction vocabulary (72.4)', () => {
      const schema = schemas.privacy.updateAgentHostGrant;
      expect(
        schema.safeParse({
          host_id: 'claude-code',
          redacted_fields: ['email', 'observations'],
        }).success
      ).toBe(true);
      expect(
        schema.safeParse({ host_id: 'claude-code', redacted_fields: [] })
          .success
      ).toBe(true);
      expect(
        schema.safeParse({
          host_id: 'claude-code',
          redacted_fields: ['email', 'linkedin'],
        }).success
      ).toBe(false);
      expect(
        schema.safeParse({
          host_id: 'claude-code',
          redacted_fields: ['email', 'email'],
        }).success
      ).toBe(false);
    });

    describe('Story 71.4: the host matrix', () => {
      beforeEach(() => {
        mockLedgerRevokeHost.mockReset();
        mockLedgerRevokeHost.mockReturnValue(2);
        mockLedgerRestoreHost.mockReset();
        mockLedgerRestoreHost.mockReturnValue(1);
      });

      it("an enable clears the sticky revoke on that host's live sessions only", async () => {
        await call('kg:privacy:grantConsent', {
          integration_type: 'agent_host',
          host_id: 'cursor',
        });
        expect(mockLedgerRestoreHost).toHaveBeenCalledTimes(1);
        expect(mockLedgerRestoreHost).toHaveBeenCalledWith('cursor');
        expect(grants.enableHost.mock.invocationCallOrder[0]).toBeLessThan(
          mockLedgerRestoreHost.mock.invocationCallOrder[0]
        );
      });

      it('a failed enable restores no session', async () => {
        grants.enableHost.mockResolvedValueOnce({
          success: false,
          error: 'nope',
        });
        await expect(
          call('kg:privacy:grantConsent', {
            integration_type: 'agent_host',
            host_id: 'cursor',
          })
        ).rejects.toThrow('nope');
        expect(mockLedgerRestoreHost).not.toHaveBeenCalled();
      });

      it('a ledger failure never fails the committed enable', async () => {
        mockLedgerRestoreHost.mockImplementationOnce(() => {
          throw new Error('socket gone');
        });
        const result = await call('kg:privacy:grantConsent', {
          integration_type: 'agent_host',
          host_id: 'cursor',
        });
        expect(result.success).toBe(true);
      });

      it('a revoke restores no session', async () => {
        await call('kg:privacy:revokeConsent', {
          integration_type: 'agent_host',
          host_id: 'cursor',
        });
        expect(mockLedgerRestoreHost).not.toHaveBeenCalled();
      });

      it('listAgentHostGrants returns every host, tool modes as arrays', async () => {
        const result = await call('kg:privacy:listAgentHostGrants', {});
        expect(grants.listGrants).toHaveBeenCalledTimes(1);
        expect(result.data.map((g: { host_id: string }) => g.host_id)).toEqual([
          'claude-code',
          'codex-cli',
        ]);
        expect(Array.isArray(result.data[0].tool_modes)).toBe(true);
        expect(
          schemas.privacy.listAgentHostGrants.safeParse(undefined).success
        ).toBe(true);
      });

      it('enabling a pending host goes through the writer and notifies no session', async () => {
        await call('kg:privacy:grantConsent', {
          integration_type: 'agent_host',
          host_id: 'codex-cli',
        });
        expect(grants.enableHost).toHaveBeenCalledWith('codex-cli');
        expect(mockLedgerRevokeHost).not.toHaveBeenCalled();
      });

      it("a revoke tells the ledger to notify that host's live sessions, only that host", async () => {
        const result = await call('kg:privacy:revokeConsent', {
          integration_type: 'agent_host',
          host_id: 'cursor',
        });
        expect(result.success).toBe(true);
        expect(grants.revokeHost).toHaveBeenCalledWith('cursor');
        expect(mockLedgerRevokeHost).toHaveBeenCalledTimes(1);
        expect(mockLedgerRevokeHost).toHaveBeenCalledWith('cursor');
        // The writer committed before the ledger was told.
        expect(grants.revokeHost.mock.invocationCallOrder[0]).toBeLessThan(
          mockLedgerRevokeHost.mock.invocationCallOrder[0]
        );
      });

      it('a failed revoke notifies no session', async () => {
        grants.revokeHost.mockResolvedValueOnce({
          success: false,
          error: 'nope',
        });
        await expect(
          call('kg:privacy:revokeConsent', {
            integration_type: 'agent_host',
            host_id: 'cursor',
          })
        ).rejects.toThrow('nope');
        expect(mockLedgerRevokeHost).not.toHaveBeenCalled();
      });

      it('a ledger failure never fails the committed revoke', async () => {
        mockLedgerRevokeHost.mockImplementationOnce(() => {
          throw new Error('socket gone');
        });
        const result = await call('kg:privacy:revokeConsent', {
          integration_type: 'agent_host',
          host_id: 'cursor',
        });
        expect(result.success).toBe(true);
      });

      it('a generic revoke (not agent_host) never reaches the ledger', async () => {
        await call('kg:privacy:revokeConsent', { integration_type: 'gmail' });
        expect(mockLedgerRevokeHost).not.toHaveBeenCalled();
      });
    });

    it('without the grant writer the grant channels are unavailable', async () => {
      ({ factory: mockFactory, registeredHandlers } = makeMockFactory());
      registerPrivacyHandlers(mockFactory, mockServices);
      const result = await call('kg:privacy:getAgentHostGrant', {
        host_id: 'claude-code',
      });
      expect(result.success).toBe(false);
      const listed = await call('kg:privacy:listAgentHostGrants', {});
      expect(listed.success).toBe(false);
      const grant = await call('kg:privacy:grantConsent', {
        integration_type: 'agent_host',
        host_id: 'claude-code',
      });
      expect(grant).toMatchObject({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });
});
