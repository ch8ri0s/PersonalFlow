// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3: AgentHostGrantService (the single writer) and the shared state
 * reader. A real `agent_host_grants` table on in-memory SQLite, a real
 * ConsentService over a filtering fake entity store, and BEGIN / COMMIT /
 * ROLLBACK on the same SQLite handle, so a rolled-back row is really gone.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
import Database from 'better-sqlite3';

import { AgentHostGrantRepository } from '../../../../../src/repositories/AgentHostGrantRepository';
import { up } from '../../../../../src/database/migrations/20261118000000-add-agent-host-grants';
import { ConsentService } from '../../../../../src/services/kg/privacy/ConsentService';
import { AgentHostGrantService } from '../../../../../src/services/kg/privacy/AgentHostGrantService';
import { loadAgentHostGrantState } from '../../../../../src/services/kg/privacy/agentHostGrantState';
import { AGENT_CATALOG } from '../../../../../src/mcp/catalog';
import { decodeConsentAuditMetadata } from '../../../../../src/services/kg/privacy/consentAuditMetadata';
import {
  createFakeEntityStore,
  type FakeEntityStore,
} from '../../../../helpers/fakeEntityStore';

const TOOLS = AGENT_CATALOG.map((e) => ({ name: e.name, class: e.class }));

describe('AgentHostGrantService', () => {
  let raw: Database.Database;
  let repo: AgentHostGrantRepository;
  let store: FakeEntityStore;
  let audit: { logEvent: ReturnType<typeof vi.fn> };
  let service: AgentHostGrantService;
  let changes: string[];

  beforeEach(() => {
    raw = new Database(':memory:');
    up(raw as never);
    const db = {
      isConnected: () => true,
      prepare: (sql: string) => raw.prepare(sql),
      beginTransaction: () => raw.exec('BEGIN'),
      commit: () => raw.exec('COMMIT'),
      rollback: () => raw.exec('ROLLBACK'),
    };
    repo = new AgentHostGrantRepository(db as never);
    store = createFakeEntityStore();
    audit = { logEvent: vi.fn().mockResolvedValue({ success: true }) };
    const consentService = new ConsentService(
      db as any,
      store.entityService as any,
      audit as any
    );
    service = new AgentHostGrantService({
      repository: repo,
      consentService,
      auditLogService: audit as any,
      tools: TOOLS,
      now: () => '2026-11-19T10:00:00.000Z',
    });
    changes = [];
    service.onChange((host) => changes.push(host));
  });
  afterEach(() => raw.close());

  const rows = () => raw.prepare(`SELECT * FROM agent_host_grants`).all();
  const state = async (
    host: Parameters<AgentHostGrantService['loadState']>[0]
  ) => (await service.loadState(host)).state;

  it('getGrant of an unknown host: state none, every tool at its default, as an array', async () => {
    const grant = await service.getGrant('cursor');
    expect(grant.data?.state).toBe('none');
    expect(grant.data?.tool_modes).toHaveLength(TOOLS.length);
    expect(grant.data?.tool_modes[0]).toEqual({
      tool: TOOLS[0].name,
      mode: TOOLS[0].class === 'read' ? 'on' : 'propose',
      tool_class: TOOLS[0].class,
    });
    expect(grant.data?.redacted_fields).toEqual([
      'email',
      'phone',
      'notes',
      'observations',
    ]);
  });

  it('enableHost: a row with the enabled-host defaults plus a granted Consent; notifies', async () => {
    const grant = await service.enableHost('claude-code');
    expect(grant.data).toMatchObject({
      host_id: 'claude-code',
      state: 'enabled',
      merge_mode: 'off',
      summaries_only: false,
    });
    const modeOf = (tool: string) =>
      grant.data?.tool_modes.find((t) => t.tool === tool)?.mode;
    expect(modeOf('add-note')).toBe('propose');
    expect(modeOf('find-contacts')).toBe('on');
    // IG1: ending relationships is off on every new grant.
    expect(modeOf('remove-relation')).toBe('off');
    expect(grant.data?.display_name).toBeNull();
    expect(rows()).toHaveLength(1);
    expect(changes).toEqual(['claude-code']);
  });

  it('a pending row also resolves remove-relation off', async () => {
    await service.ensurePendingGrant('codex-cli');
    const grant = await service.getGrant('codex-cli');
    expect(
      grant.data?.tool_modes.find((t) => t.tool === 'remove-relation')?.mode
    ).toBe('off');
  });

  it('the End relationships switch turns remove-relation on', async () => {
    await service.enableHost('claude-code');
    const grant = await service.updateGrant({
      host_id: 'claude-code',
      tool_modes: [{ tool: 'remove-relation', mode: 'propose' }],
    });
    expect(
      grant.data?.tool_modes.find((t) => t.tool === 'remove-relation')?.mode
    ).toBe('propose');
  });

  it('has no upgrade path (green field)', () => {
    expect('upgradeLegacy' in service).toBe(false);
  });

  it('enableHost keeps an existing pending row and its configuration', async () => {
    await service.ensurePendingGrant('cursor');
    await service.updateGrant({
      host_id: 'cursor',
      tool_modes: [{ tool: 'find-contacts', mode: 'off' }],
    });
    await service.enableHost('cursor');
    const grant = await service.getGrant('cursor');
    expect(grant.data?.state).toBe('enabled');
    expect(
      grant.data?.tool_modes.find((t) => t.tool === 'find-contacts')?.mode
    ).toBe('off');
  });

  it('a failed enable rolls the new row back with the Consent', async () => {
    audit.logEvent.mockResolvedValueOnce({ success: false, error: 'disk' });
    const result = await service.enableHost('goose');
    expect(result.success).toBe(false);
    expect(rows()).toEqual([]);
    expect(await state('goose')).toBe('none');
    expect(changes).toEqual([]);
  });

  it('revokeHost: revoked on the next read; another host is untouched', async () => {
    await service.enableHost('claude-code');
    await service.enableHost('cursor');
    await service.revokeHost('cursor');
    expect(await state('cursor')).toBe('revoked');
    expect(await state('claude-code')).toBe('enabled');
    expect(changes).toEqual(['claude-code', 'cursor', 'cursor']);
  });

  it('re-enabling a revoked host enables it again', async () => {
    await service.enableHost('cursor');
    await service.revokeHost('cursor');
    await service.enableHost('cursor');
    expect(await state('cursor')).toBe('enabled');
  });

  it('ensurePendingGrant: one disabled pending row, never a second, never touching it', async () => {
    await service.ensurePendingGrant('codex-cli');
    expect(await state('codex-cli')).toBe('pending');
    await service.ensurePendingGrant('codex-cli');
    expect(rows()).toHaveLength(1);
    expect(changes).toEqual(['codex-cli']);
    expect(audit.logEvent).not.toHaveBeenCalled();
  });

  describe('Story 71.4: the host matrix', () => {
    it('listGrants: every row as a view, ordered by host_id, with its state', async () => {
      await service.enableHost('claude-code');
      await service.ensurePendingGrant('codex-cli');
      await service.enableHost('cursor');
      await service.revokeHost('cursor');
      const listed = await service.listGrants();
      expect(listed.success).toBe(true);
      expect(listed.data?.map((g) => [g.host_id, g.state])).toEqual([
        ['claude-code', 'enabled'],
        ['codex-cli', 'pending'],
        ['cursor', 'revoked'],
      ]);
      // Tool modes stay an array on the bridge.
      expect(Array.isArray(listed.data?.[0].tool_modes)).toBe(true);
      expect(listed.data?.[0].tool_modes).toHaveLength(TOOLS.length);
    });

    it('listGrants: no rows → empty list; a row with an unknown host id is skipped', async () => {
      expect((await service.listGrants()).data).toEqual([]);
      raw
        .prepare(
          `INSERT INTO agent_host_grants (host_id, display_name, tool_modes, merge_mode, redacted_fields, summaries_only, created_at, updated_at)
           VALUES ('not-a-host', NULL, '{}', 'off', '[]', 0, 'x', 'x')`
        )
        .run();
      await service.enableHost('goose');
      expect((await service.listGrants()).data?.map((g) => g.host_id)).toEqual([
        'goose',
      ]);
    });

    it('listGrants fails (no partial list) when the store cannot be read', async () => {
      raw.exec('DROP TABLE agent_host_grants');
      const listed = await service.listGrants();
      expect(listed.success).toBe(false);
    });

    it('listGrants writes nothing', async () => {
      await service.ensurePendingGrant('codex-cli');
      audit.logEvent.mockClear();
      changes = [];
      await service.listGrants();
      expect(audit.logEvent).not.toHaveBeenCalled();
      expect(changes).toEqual([]);
    });

    it('enable a pending host: enabled, audited grant, keeps its row', async () => {
      await service.ensurePendingGrant('codex-cli');
      audit.logEvent.mockClear();
      const grant = await service.enableHost('codex-cli');
      expect(grant.data?.state).toBe('enabled');
      expect(rows()).toHaveLength(1);
      const [eventType, , meta] = audit.logEvent.mock.calls[0];
      expect(eventType).toBe('consent_change');
      expect(JSON.parse(meta.metadata_json)).toMatchObject({
        action: 'grant',
        host_id: 'codex-cli',
      });
    });

    it('revoke (or Ignore) a pending host records a revoked Consent, audited; Enable undoes it', async () => {
      await service.ensurePendingGrant('codex-cli');
      audit.logEvent.mockClear();
      changes = [];
      const revoked = await service.revokeHost('codex-cli');
      expect(revoked.success).toBe(true);
      expect(revoked.data?.state).toBe('revoked');
      expect(await state('codex-cli')).toBe('revoked');
      expect(changes).toEqual(['codex-cli']);
      expect(audit.logEvent).toHaveBeenCalledTimes(1);
      const [eventType, , meta] = audit.logEvent.mock.calls[0];
      expect(eventType).toBe('consent_change');
      expect(meta.integration).toBe('agent_host');
      expect(JSON.parse(meta.metadata_json)).toEqual({
        action: 'revoke',
        scopes: [],
        host_id: 'codex-cli',
      });
      // One Consent for the host, never a second on Enable.
      await service.enableHost('codex-cli');
      expect(await state('codex-cli')).toBe('enabled');
      expect(store.entities.filter((e) => e.type === 'Consent')).toHaveLength(
        1
      );
    });

    it('revoking a host without a row is refused and writes nothing', async () => {
      const result = await service.revokeHost('hermes');
      expect(result).toMatchObject({ success: false, code: 'NOT_FOUND' });
      expect(audit.logEvent).not.toHaveBeenCalled();
      expect(changes).toEqual([]);
      expect(await state('hermes')).toBe('none');
    });

    it('revoking one host leaves another host working', async () => {
      await service.enableHost('claude-code');
      await service.enableHost('cursor');
      await service.revokeHost('cursor');
      expect(await state('claude-code')).toBe('enabled');
      expect((await service.getGrant('claude-code')).data?.tool_modes).toEqual(
        (await service.getGrant('cursor')).data?.tool_modes
      );
    });

    it('every matrix change is audited as a decodable consent_change', async () => {
      await service.ensurePendingGrant('codex-cli');
      await service.enableHost('codex-cli');
      await service.updateGrant({
        host_id: 'codex-cli',
        tool_modes: [{ tool: 'add-contact', mode: 'off' }],
      });
      await service.updateGrant({
        host_id: 'codex-cli',
        merge_mode: 'propose',
      });
      await service.updateGrant({
        host_id: 'codex-cli',
        redacted_fields: ['email'],
        summaries_only: true,
      });
      await service.revokeHost('codex-cli');
      const audited = audit.logEvent.mock.calls.map(([type, , meta]) => ({
        type,
        decoded: decodeConsentAuditMetadata(meta.metadata_json),
      }));
      expect(audited.map((a) => a.type)).toEqual(
        Array(5).fill('consent_change')
      );
      expect(audited.map((a) => a.decoded?.action)).toEqual([
        'grant',
        'update',
        'update',
        'update',
        'revoke',
      ]);
    });
  });

  describe('Story 92.5: connectHost', () => {
    const rowOf = (host: string) =>
      raw
        .prepare(`SELECT * FROM agent_host_grants WHERE host_id = ?`)
        .get(host);
    const consents = () => store.entities.filter((e) => e.type === 'Consent');
    const grantAudits = () =>
      audit.logEvent.mock.calls.filter(
        ([type, , meta]) =>
          type === 'consent_change' &&
          JSON.parse(meta.metadata_json).action === 'grant'
      );

    it('no row: the default row plus a granted Consent → created; no legacy-unnamed; notifies', async () => {
      const result = await service.connectHost('claude-desktop');
      expect(result).toEqual({ success: true, data: 'created' });
      expect(await state('claude-desktop')).toBe('enabled');
      expect(rows().map((row) => (row as { host_id: string }).host_id)).toEqual(
        ['claude-desktop']
      );
      expect(rowOf('legacy-unnamed')).toBeUndefined();
      const grant = await service.getGrant('claude-desktop');
      expect(grant.data).toMatchObject({
        merge_mode: 'off',
        summaries_only: false,
        display_name: null,
        redacted_fields: ['email', 'phone', 'notes', 'observations'],
      });
      expect(grantAudits()).toHaveLength(1);
      expect(changes).toEqual(['claude-desktop']);
    });

    it('pending: the row is kept as it is and the Consent granted → created', async () => {
      await service.ensurePendingGrant('codex-cli');
      await service.updateGrant({
        host_id: 'codex-cli',
        tool_modes: [{ tool: 'find-contacts', mode: 'off' }],
      });
      const before = rowOf('codex-cli');
      audit.logEvent.mockClear();
      changes = [];
      const result = await service.connectHost('codex-cli');
      expect(result).toEqual({ success: true, data: 'created' });
      expect(await state('codex-cli')).toBe('enabled');
      expect(rowOf('codex-cli')).toEqual(before);
      expect(grantAudits()).toHaveLength(1);
      expect(changes).toEqual(['codex-cli']);
    });

    it('enabled: nothing is written or audited and the row stays byte-identical → kept', async () => {
      await service.enableHost('claude-desktop');
      await service.updateGrant({
        host_id: 'claude-desktop',
        merge_mode: 'propose',
        redacted_fields: ['email'],
        summaries_only: true,
      });
      const before = rowOf('claude-desktop');
      const consentBefore = JSON.stringify(consents());
      audit.logEvent.mockClear();
      changes = [];
      const result = await service.connectHost('claude-desktop');
      expect(result).toEqual({ success: true, data: 'kept' });
      expect(rowOf('claude-desktop')).toEqual(before);
      expect(JSON.stringify(consents())).toBe(consentBefore);
      expect(audit.logEvent).not.toHaveBeenCalled();
      expect(changes).toEqual([]);
    });

    it('revoked: the row is reset to the defaults and the Consent granted again → renewed', async () => {
      await service.enableHost('codex-cli');
      await service.updateGrant({
        host_id: 'codex-cli',
        tool_modes: [{ tool: 'add-note', mode: 'off' }],
        merge_mode: 'propose',
        redacted_fields: ['email'],
        summaries_only: true,
      });
      await service.revokeHost('codex-cli');
      const createdAt = (rowOf('codex-cli') as { created_at: string })
        .created_at;
      audit.logEvent.mockClear();
      changes = [];
      const result = await service.connectHost('codex-cli');
      expect(result).toEqual({ success: true, data: 'renewed' });
      expect(await state('codex-cli')).toBe('enabled');
      expect(rowOf('codex-cli')).toMatchObject({
        tool_modes: '{}',
        merge_mode: 'off',
        redacted_fields: JSON.stringify([
          'email',
          'phone',
          'notes',
          'observations',
        ]),
        summaries_only: 0,
        display_name: null,
        created_at: createdAt,
      });
      const consent = consents();
      expect(consent).toHaveLength(1);
      expect(consent[0].properties).toMatchObject({
        granted: true,
        revoked_at: null,
      });
      expect(grantAudits()).toHaveLength(1);
      expect(changes).toEqual(['codex-cli']);
    });

    it('a failed grant rolls the new row back and notifies nothing', async () => {
      audit.logEvent.mockResolvedValueOnce({ success: false, error: 'disk' });
      const result = await service.connectHost('claude-desktop');
      expect(result.success).toBe(false);
      expect(rows()).toEqual([]);
      expect(changes).toEqual([]);
    });

    it('a failed grant rolls the reset of a revoked row back', async () => {
      await service.enableHost('codex-cli');
      await service.updateGrant({
        host_id: 'codex-cli',
        merge_mode: 'propose',
      });
      await service.revokeHost('codex-cli');
      const before = rowOf('codex-cli');
      changes = [];
      audit.logEvent.mockResolvedValueOnce({ success: false, error: 'disk' });
      const result = await service.connectHost('codex-cli');
      expect(result.success).toBe(false);
      // The row is SQLite and rolls back; the fake entity store is not
      // transactional, so the Consent half is not asserted here.
      expect(rowOf('codex-cli')).toEqual(before);
      expect(changes).toEqual([]);
    });

    it('refuses when a row appears between the state read and the insert', async () => {
      vi.spyOn(repo, 'insertPending').mockReturnValueOnce(false);
      const result = await service.connectHost('claude-desktop');
      expect(result.success).toBe(false);
      expect(consents()).toEqual([]);
      expect(grantAudits()).toEqual([]);
      expect(changes).toEqual([]);
    });

    it('fails without writing when the state cannot be read', async () => {
      raw.exec('DROP TABLE agent_host_grants');
      const result = await service.connectHost('claude-desktop');
      expect(result.success).toBe(false);
      expect(audit.logEvent).not.toHaveBeenCalled();
      expect(changes).toEqual([]);
    });
  });

  describe('updateGrant', () => {
    beforeEach(async () => {
      await service.enableHost('claude-code');
      audit.logEvent.mockClear();
      changes = [];
    });

    it('merges tool modes and settings, audits a PII-free consent_change, notifies', async () => {
      const result = await service.updateGrant({
        host_id: 'claude-code',
        tool_modes: [{ tool: 'add-note', mode: 'off' }],
        merge_mode: 'propose',
        summaries_only: true,
      });
      expect(result.success).toBe(true);
      expect(repo.get('claude-code')).toMatchObject({
        tool_modes: { 'add-note': 'off' },
        merge_mode: 'propose',
        summaries_only: true,
      });
      const [eventType, , meta] = audit.logEvent.mock.calls[0];
      expect(eventType).toBe('consent_change');
      expect(meta.integration).toBe('agent_host');
      expect(JSON.parse(meta.metadata_json)).toEqual({
        action: 'update',
        host_id: 'claude-code',
        tool_modes: [{ tool: 'add-note', mode: 'off' }],
        merge_mode: 'propose',
        summaries_only: true,
      });
      expect(changes).toEqual(['claude-code']);
    });

    it.each([
      [{ tool: 'no-such-tool', mode: 'off' }, 'Unknown tool'],
      [{ tool: 'find-contacts', mode: 'propose' }, 'Invalid mode'],
      [{ tool: 'add-note', mode: 'direct' }, 'Direct mode'],
    ])('refuses %o', async (toolMode, message) => {
      const result = await service.updateGrant({
        host_id: 'claude-code',
        tool_modes: [toolMode],
      });
      expect(result.success).toBe(false);
      expect(result.error).toContain(message);
      expect(repo.get('claude-code')?.tool_modes).toEqual({});
    });

    it('refuses a malformed input and an unknown host', async () => {
      expect(
        (await service.updateGrant({ host_id: 'claude-code', extra: 1 }))
          .success
      ).toBe(false);
      const unknown = await service.updateGrant({
        host_id: 'hermes',
        summaries_only: true,
      });
      expect(unknown).toMatchObject({ success: false, code: 'NOT_FOUND' });
    });

    // Story 72.4: the closed redaction vocabulary.
    it.each([[['emails']], [['email', 'foo']], [['']], [['phone', 'phone']]])(
      'refuses redacted_fields outside the vocabulary (%o)',
      async (fields) => {
        const result = await service.updateGrant({
          host_id: 'claude-code',
          redacted_fields: fields,
        });
        expect(result).toMatchObject({
          success: false,
          code: 'VALIDATION_ERROR',
        });
        expect(repo.get('claude-code')?.redacted_fields).toEqual([
          'email',
          'phone',
          'notes',
          'observations',
        ]);
        expect(audit.logEvent).not.toHaveBeenCalled();
      }
    );

    it('stores a valid redaction change and audits it', async () => {
      const result = await service.updateGrant({
        host_id: 'claude-code',
        redacted_fields: ['phone', 'email'],
      });
      expect(result.data?.redacted_fields).toEqual(['email', 'phone']);
      expect(repo.get('claude-code')?.redacted_fields).toEqual([
        'email',
        'phone',
      ]);
      expect(audit.logEvent).toHaveBeenCalledWith(
        'consent_change',
        expect.any(String),
        expect.objectContaining({ integration: 'agent_host' })
      );
    });

    it('shows malformed stored values as what they resolve to (D7)', async () => {
      raw
        .prepare(
          `UPDATE agent_host_grants SET redacted_fields = 'x', summaries_only = 7`
        )
        .run();
      const view = await service.getGrant('claude-code');
      expect(view.data?.redacted_fields).toEqual([
        'email',
        'phone',
        'notes',
        'observations',
      ]);
      expect(view.data?.summaries_only).toBe(true);
    });

    it('an unrelated update rewrites malformed columns as their strict resolution', async () => {
      raw
        .prepare(
          `UPDATE agent_host_grants SET redacted_fields = '["email","foo"]', summaries_only = 7`
        )
        .run();
      await service.updateGrant({ host_id: 'claude-code', merge_mode: 'off' });
      expect(repo.get('claude-code')).toMatchObject({
        redacted_fields: ['email', 'phone', 'notes', 'observations'],
        summaries_only: true,
      });
      // The audit names the repaired columns (never their values).
      const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
      expect(meta.repaired).toEqual(['redacted_fields', 'summaries_only']);
    });

    it('a column the update sets is not reported as repaired', async () => {
      raw.prepare(`UPDATE agent_host_grants SET summaries_only = 7`).run();
      await service.updateGrant({
        host_id: 'claude-code',
        summaries_only: false,
      });
      expect(repo.get('claude-code')?.summaries_only).toBe(false);
      const meta = JSON.parse(audit.logEvent.mock.calls[0][2].metadata_json);
      expect(meta.repaired).toBeUndefined();
    });

    it('a failed audit rolls the row change back', async () => {
      audit.logEvent.mockResolvedValueOnce({ success: false });
      const result = await service.updateGrant({
        host_id: 'claude-code',
        tool_modes: [{ tool: 'add-note', mode: 'off' }],
      });
      expect(result.success).toBe(false);
      expect(repo.get('claude-code')?.tool_modes).toEqual({});
      expect(changes).toEqual([]);
    });
  });

  describe('legacy-unnamed', () => {
    it('enableLegacyOnAgentAccess: creates the grant with the defaults, audited', async () => {
      const result = await service.enableLegacyOnAgentAccess();
      expect(result.data).toBe('created');
      expect(repo.get('legacy-unnamed')).toMatchObject({
        display_name: null,
        tool_modes: {},
        merge_mode: 'off',
        redacted_fields: ['email', 'phone', 'notes', 'observations'],
        summaries_only: false,
      });
      expect(await state('legacy-unnamed')).toBe('enabled');
      const view = await service.getGrant('legacy-unnamed');
      expect(view.data?.display_name).toBeNull();
      expect(
        view.data?.tool_modes.find((t) => t.tool === 'remove-relation')?.mode
      ).toBe('off');
      expect(audit.logEvent).toHaveBeenCalledWith(
        'consent_change',
        expect.any(String),
        expect.objectContaining({ integration: 'agent_host' })
      );
    });

    it.each(['pending', 'revoked'] as const)(
      'enableLegacyOnAgentAccess never touches an existing %s row',
      async (existing) => {
        if (existing === 'pending') {
          await service.ensurePendingGrant('legacy-unnamed');
        } else {
          await service.enableLegacyOnAgentAccess();
          await service.revokeHost('legacy-unnamed');
        }
        audit.logEvent.mockClear();
        const result = await service.enableLegacyOnAgentAccess();
        expect(result.data).toBe('exists');
        expect(await state('legacy-unnamed')).toBe(existing);
        expect(audit.logEvent).not.toHaveBeenCalled();
      }
    );

    it('a store that cannot be read fails, writing nothing', async () => {
      raw.exec('DROP TABLE agent_host_grants');
      const result = await service.enableLegacyOnAgentAccess();
      expect(result.success).toBe(false);
      expect(store.entities).toEqual([]);
    });
  });
});

describe('loadAgentHostGrantState', () => {
  const row = { host_id: 'cursor' } as any;
  const consent = (data: Record<string, unknown> | null, success = true) =>
    vi.fn(async () => ({ success, data }) as any);

  it('no row → none, without reading the Consent', async () => {
    const getHostConsent = consent({});
    const snapshot = await loadAgentHostGrantState(
      { getRow: () => null, getHostConsent },
      'cursor'
    );
    expect(snapshot).toEqual({ state: 'none', row: null });
    expect(getHostConsent).not.toHaveBeenCalled();
  });

  it.each([
    [{ granted: false, revoked_at: null }, 'pending'],
    [{ granted: true, revoked_at: null }, 'enabled'],
    [{ granted: false, revoked_at: '2026-11-19T10:00:00Z' }, 'revoked'],
    [{ granted: true, revoked_at: 'INVALID_REVOKED_AT' }, 'revoked'],
  ])('%o → %s', async (data, expected) => {
    const snapshot = await loadAgentHostGrantState(
      { getRow: () => row, getHostConsent: consent(data) },
      'cursor'
    );
    expect(snapshot.state).toBe(expected);
  });

  it('throws when the Consent or the row cannot be read', async () => {
    await expect(
      loadAgentHostGrantState(
        { getRow: () => row, getHostConsent: consent(null, false) },
        'cursor'
      )
    ).rejects.toThrow(/could not be read/);
    await expect(
      loadAgentHostGrantState(
        {
          getRow: () => {
            throw new Error('no such table');
          },
          getHostConsent: consent({}),
        },
        'cursor'
      )
    ).rejects.toThrow('no such table');
  });
});
