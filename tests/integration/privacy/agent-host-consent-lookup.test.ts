// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3 — Assistant Host consents on real SQLite.
 *
 * - No widening: the host lookup keys on `(agent_host, host_id)`. With
 *   `host_id` missing from EntityQueryBuilder's `ALLOWED_JSON_PATHS`, the
 *   filter would be dropped silently and one host's grant would enable every
 *   other host. Only the real builder can show that.
 * - The writer end to end: AgentHostGrantService rows + Consent + audit
 *   commit together, and a failed audit rolls back both the Consent and the
 *   `agent_host_grants` row (one connection, one transaction).
 * - `getAllConsents` never lists an `agent_host` row.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';

import { ConsentService } from '../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';
import { AgentHostGrantService } from '../../../src/services/kg/privacy/AgentHostGrantService';
import { AgentHostGrantRepository } from '../../../src/repositories/AgentHostGrantRepository';
import { up as createGrantsTable } from '../../../src/database/migrations/20261118000000-add-agent-host-grants';
import { AGENT_CATALOG } from '../../../src/mcp/catalog';
import {
  createEntityServiceFacade,
  createTransactionEnabledDatabaseWrapper,
} from '../../helpers/facade-factory';
import { KG_SCHEMA } from '../../setup/testSchema';

describe('Assistant Host consents on real SQLite (Story 71.3)', () => {
  let db: Database.Database;
  let auditLogService: AuditLogService;
  let consentService: ConsentService;
  let grants: AgentHostGrantService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    createGrantsTable(db as never);
    const dbService = createTransactionEnabledDatabaseWrapper(db);
    const entityService = createEntityServiceFacade(db, dbService);
    await entityService.initialize();
    auditLogService = new AuditLogService(dbService, entityService as never);
    consentService = new ConsentService(
      dbService,
      entityService as never,
      auditLogService
    );
    grants = new AgentHostGrantService({
      repository: new AgentHostGrantRepository(dbService as never),
      consentService,
      auditLogService,
      tools: AGENT_CATALOG.map((e) => ({ name: e.name, class: e.class })),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
  });

  it('one host granted does not make another host granted (no widening)', async () => {
    expect((await consentService.grantHostConsent('claude-code')).success).toBe(
      true
    );
    const other = await consentService.getHostConsent('cursor');
    expect(other.success).toBe(true);
    expect(other.data).toMatchObject({ granted: false, revoked_at: null });

    await consentService.grantHostConsent('cursor');
    await consentService.revokeHostConsent('cursor');
    expect(
      (await consentService.getHostConsent('claude-code')).data
    ).toMatchObject({ granted: true, revoked_at: null });
    const consents = db
      .prepare(`SELECT COUNT(*) AS n FROM entities WHERE type = 'Consent'`)
      .get() as { n: number };
    expect(consents.n).toBe(2);
  });

  it('two hosts, one revoked: states stay per host', async () => {
    await grants.enableHost('claude-code');
    await grants.enableHost('cursor');
    await grants.revokeHost('cursor');
    expect((await grants.loadState('cursor')).state).toBe('revoked');
    expect((await grants.loadState('claude-code')).state).toBe('enabled');
    expect((await grants.loadState('goose')).state).toBe('none');
  });

  it('a failed audit rolls back the Consent and the grant row together', async () => {
    vi.spyOn(auditLogService, 'logEvent').mockResolvedValueOnce({
      success: false,
      error: 'audit store unavailable',
    });
    const result = await grants.enableLegacyOnAgentAccess();
    expect(result.success).toBe(false);
    expect(db.prepare(`SELECT * FROM agent_host_grants`).all()).toEqual([]);
    expect(
      db.prepare(`SELECT * FROM entities WHERE type = 'Consent'`).all()
    ).toEqual([]);
    expect(db.inTransaction).toBe(false);

    // The next on-write retries and succeeds.
    expect((await grants.enableLegacyOnAgentAccess()).data).toBe('created');
    expect((await grants.loadState('legacy-unnamed')).state).toBe('enabled');
  });

  it('getAllConsents lists no agent_host row', async () => {
    await grants.enableHost('claude-code');
    const all = await consentService.getAllConsents();
    expect(all.success).toBe(true);
    expect(all.data?.some((c) => c.integration_type === 'agent_host')).toBe(
      false
    );
  });
});
