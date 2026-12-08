// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Epic 62 retro, action item 20 — consent grant/revoke are ATOMIC with their
 * mandatory `consent_change` audit.
 *
 * Before the fix, `ConsentService.writeGrant` / `writeRevoke` committed the
 * Consent entity and only then wrote the audit. A failed audit reported
 * failure while the decision had already changed, so a later Connect could
 * skip disclosure after an apparently failed grant. Now the lookup, the
 * Consent create/update and the audit share one SQLite transaction.
 *
 * Only real SQLite proves the rollback: the unit suite's fake stores keep
 * their writes whatever `rollback()` does. Every assertion below reads the
 * persisted `entities` rows, through the real EntityServiceFacade stack.
 * The audit is failed via `vi.spyOn(auditLogService, 'logEvent')`, restored in
 * `afterEach` because node-db runs with `isolate: false`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';

// Story 89.1: the backfill retry below grandfathers Gmail, which the AD-31
// list hides; this suite pins the audit atomicity with the list inactive.
vi.mock('../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);
import { setHiddenSources } from '../../helpers/hiddenSourcesMock';
setHiddenSources([]);

import { ConsentService } from '../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';
import {
  runConsentBackfill,
  CONSENT_BACKFILL_SEAL_KEY,
} from '../../../src/electron/initialization/consent-backfill';
import {
  createEntityServiceFacade,
  createTransactionEnabledDatabaseWrapper,
} from '../../helpers/facade-factory';
import { KG_SCHEMA } from '../../setup/testSchema';

type EntityRow = Record<string, unknown>;

const AUDIT_FAILURE = 'audit store unavailable';

describe('Consent grant/revoke are atomic with their audit (Epic 62 retro #20)', () => {
  let db: Database.Database;
  let dbService: ReturnType<typeof createTransactionEnabledDatabaseWrapper>;
  let entityService: ReturnType<typeof createEntityServiceFacade>;
  let auditLogService: AuditLogService;
  let consentService: ConsentService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    // ONE depth-tracking savepoint wrapper shared by ConsentService and the
    // facade, like the production MainDatabaseService: the Consent
    // transaction is the outer BEGIN IMMEDIATE and the facade's own update
    // transaction nests inside it as a savepoint on the same depth counter.
    dbService = createTransactionEnabledDatabaseWrapper(db);
    entityService = createEntityServiceFacade(db, dbService);
    await entityService.initialize();

    auditLogService = new AuditLogService(dbService, entityService as never);
    consentService = new ConsentService(
      dbService,
      entityService as never,
      auditLogService
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    db.close();
  });

  /** Every Consent row, every column — the persisted state under test. */
  function consentRows(): EntityRow[] {
    return db
      .prepare(`SELECT * FROM entities WHERE type = 'Consent' ORDER BY id`)
      .all() as EntityRow[];
  }

  function onlyConsentProperties(): Record<string, unknown> {
    const rows = consentRows();
    expect(rows).toHaveLength(1);
    return JSON.parse(String(rows[0].properties));
  }

  /** `consent_change` audit actions for one integration, oldest first. */
  function auditActions(integration: string): string[] {
    const rows = db
      .prepare(
        `SELECT properties FROM entities WHERE type = 'AuditLog' ORDER BY rowid`
      )
      .all() as Array<{ properties: string }>;
    return rows
      .map((row) => JSON.parse(row.properties))
      .filter(
        (entry) =>
          entry.event_type === 'consent_change' &&
          entry.integration === integration
      )
      .map((entry) => JSON.parse(entry.metadata_json).action);
  }

  /** Current Consent properties keyed by integration_type. */
  function consentByIntegration(): Record<string, Record<string, unknown>> {
    return Object.fromEntries(
      consentRows().map((row) => {
        const properties = JSON.parse(String(row.properties));
        return [properties.integration_type, properties];
      })
    );
  }

  function failNextAudit(): void {
    vi.spyOn(auditLogService, 'logEvent').mockResolvedValueOnce({
      success: false,
      error: AUDIT_FAILURE,
    });
  }

  /** Fail every audit for ONE integration; others reach the real service. */
  function failAuditFor(integration: string): void {
    const logEvent = auditLogService.logEvent.bind(auditLogService);
    vi.spyOn(auditLogService, 'logEvent').mockImplementation(
      async (eventType, description, metadata) =>
        metadata?.integration === integration
          ? { success: false, error: AUDIT_FAILURE }
          : logEvent(eventType, description, metadata)
    );
  }

  /**
   * Reads share the writer's connection, which sees its own uncommitted
   * writes — so every outcome must also leave NO transaction open, or a
   * skipped COMMIT/ROLLBACK would pass unnoticed.
   */
  function expectNoOpenTransaction(): void {
    expect(db.inTransaction).toBe(false);
  }

  async function expectSucceeded(
    write: Promise<{ success: boolean; error?: string }>
  ): Promise<void> {
    const result = await write;
    expect(result.error).toBeUndefined();
    expect(result.success).toBe(true);
    expectNoOpenTransaction();
  }

  describe('a failed audit rolls the Consent mutation back', () => {
    it('grant with no record: leaves no Consent row', async () => {
      failNextAudit();

      const result = await consentService.grantConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain(AUDIT_FAILURE);
      expectNoOpenTransaction();
      expect(consentRows()).toEqual([]);
      expect(auditActions('gmail')).toEqual([]);
      // The gate a later Connect consults must not see a grant.
      expect((await consentService.hasConsent('gmail')).data).toBe(false);
    });

    it('grant over a revoked record: the revoked row is left exactly as it was', async () => {
      // Grandfathered then revoked, so a leaked user grant would also be
      // visible as a provenance change.
      await expectSucceeded(
        consentService.grantConsent('gmail', undefined, 'grandfathered')
      );
      await expectSucceeded(consentService.revokeConsent('gmail'));
      const before = consentRows();
      const revoked = onlyConsentProperties();
      expect(revoked).toMatchObject({
        granted: false,
        source: 'grandfathered',
      });
      expect(revoked.revoked_at).toEqual(expect.any(String));
      expect(revoked.granted_at).toEqual(expect.any(String));
      failNextAudit();

      const result = await consentService.grantConsent('gmail', [
        'read_emails',
      ]);

      expect(result.success).toBe(false);
      expect(result.error).toContain(AUDIT_FAILURE);
      expectNoOpenTransaction();
      expect(consentRows()).toEqual(before);
      expect(onlyConsentProperties()).toEqual(revoked);
      expect(auditActions('gmail')).toEqual(['grandfather', 'revoke']);
      expect((await consentService.hasConsent('gmail')).data).toBe(false);
    });

    it('revoke: the granted row is left exactly as it was', async () => {
      await expectSucceeded(
        consentService.grantConsent('gmail', ['read_emails', 'read_contacts'])
      );
      const before = consentRows();
      failNextAudit();

      const result = await consentService.revokeConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain(AUDIT_FAILURE);
      expectNoOpenTransaction();
      expect(consentRows()).toEqual(before);
      const properties = onlyConsentProperties();
      expect(properties).toMatchObject({
        granted: true,
        scopes: ['read_emails', 'read_contacts'],
        source: 'user_granted',
      });
      // The entity layer stores a null property as absent.
      expect(properties.revoked_at ?? null).toBeNull();
      expect(auditActions('gmail')).toEqual(['grant']);
      expect((await consentService.hasConsent('gmail')).data).toBe(true);
    });

    it('grandfather create: leaves no Consent row', async () => {
      failNextAudit();

      const result = await consentService.grantConsent(
        'mac_contacts',
        undefined,
        'grandfathered'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain(AUDIT_FAILURE);
      expectNoOpenTransaction();
      expect(consentRows()).toEqual([]);
      expect(auditActions('mac_contacts')).toEqual([]);
    });
  });

  describe('audit service absent', () => {
    it('fails a grant and writes no Consent row', async () => {
      const withoutAudit = new ConsentService(
        dbService,
        entityService as never
      );

      const result = await withoutAudit.grantConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain('AuditLogService is unavailable');
      expectNoOpenTransaction();
      expect(consentRows()).toEqual([]);
    });

    it('fails a revoke and leaves the granted row unchanged', async () => {
      await expectSucceeded(consentService.grantConsent('gmail'));
      const before = consentRows();
      const withoutAudit = new ConsentService(
        dbService,
        entityService as never
      );

      const result = await withoutAudit.revokeConsent('gmail');

      expect(result.success).toBe(false);
      expect(result.error).toContain('AuditLogService is unavailable');
      expectNoOpenTransaction();
      expect(consentRows()).toEqual(before);
      expect(onlyConsentProperties()).toMatchObject({ granted: true });
    });
  });

  describe('retry after a failed audit', () => {
    it('a user grant retried with a healthy audit leaves one row and one audit', async () => {
      failNextAudit();
      expect((await consentService.grantConsent('gmail')).success).toBe(false);
      expectNoOpenTransaction();

      await expectSucceeded(consentService.grantConsent('gmail'));

      expect(onlyConsentProperties()).toMatchObject({
        integration_type: 'gmail',
        granted: true,
        source: 'user_granted',
      });
      expect(auditActions('gmail')).toEqual(['grant']);
    });

    it('a backfill retried after a failed grandfather audit leaves one grandfathered row and one grandfather audit', async () => {
      const connected = await entityService.createEntity('Integration', {
        provider: 'gmail',
        status: 'connected',
      });
      expect(connected.success).toBe(true);
      const settingsStore = new Map<string, unknown>();
      const deps = {
        entityService: entityService as never,
        consentService,
        settingsService: {
          getSetting: async (key: string) => ({
            success: true,
            data: settingsStore.has(key) ? settingsStore.get(key) : null,
          }),
          setSetting: async (options: { key: string; value: unknown }) => {
            settingsStore.set(options.key, options.value);
            return { success: true, data: { key: options.key } };
          },
        },
      };

      failNextAudit();
      await runConsentBackfill(deps);

      expect(settingsStore.has(CONSENT_BACKFILL_SEAL_KEY)).toBe(false);
      expectNoOpenTransaction();
      expect(consentRows()).toEqual([]);
      expect(auditActions('gmail')).toEqual([]);

      await runConsentBackfill(deps);

      expect(settingsStore.get(CONSENT_BACKFILL_SEAL_KEY)).toBe(true);
      expect(onlyConsentProperties()).toMatchObject({
        integration_type: 'gmail',
        granted: true,
        source: 'grandfathered',
      });
      expect(auditActions('gmail')).toEqual(['grandfather']);
    });
  });

  // Transaction depth is per CONNECTION, not per integration: without the
  // global consent transaction key, a concurrent write for another
  // integration nests as a savepoint inside the failing one, and the two
  // calls pop each other's savepoint — a failed gmail grant gets committed by
  // mac's COMMIT, or a successful mac write is undone by gmail's ROLLBACK.
  describe('concurrent writes for DIFFERENT integrations', () => {
    it('a failed gmail grant alongside a mac_contacts grant: each outcome matches its rows', async () => {
      failAuditFor('gmail');

      const [gmail, mac] = await Promise.all([
        consentService.grantConsent('gmail'),
        consentService.grantConsent('mac_contacts'),
      ]);

      expectNoOpenTransaction();
      expect(gmail.success).toBe(false);
      expect(gmail.error).toContain(AUDIT_FAILURE);
      expect(mac.error).toBeUndefined();
      expect(mac.success).toBe(true);
      const persisted = consentByIntegration();
      expect(Object.keys(persisted)).toEqual(['mac_contacts']);
      expect(persisted.mac_contacts).toMatchObject({
        granted: true,
        source: 'user_granted',
      });
      expect(auditActions('gmail')).toEqual([]);
      expect(auditActions('mac_contacts')).toEqual(['grant']);
    });

    it('a failed gmail grant alongside a mac_contacts revoke: each outcome matches its rows', async () => {
      await expectSucceeded(consentService.grantConsent('mac_contacts'));
      failAuditFor('gmail');

      const [gmail, mac] = await Promise.all([
        consentService.grantConsent('gmail'),
        consentService.revokeConsent('mac_contacts'),
      ]);

      expectNoOpenTransaction();
      expect(gmail.success).toBe(false);
      expect(gmail.error).toContain(AUDIT_FAILURE);
      expect(mac.error).toBeUndefined();
      expect(mac.success).toBe(true);
      const persisted = consentByIntegration();
      expect(Object.keys(persisted)).toEqual(['mac_contacts']);
      expect(persisted.mac_contacts).toMatchObject({
        granted: false,
        scopes: [],
      });
      expect(persisted.mac_contacts.revoked_at).toEqual(expect.any(String));
      expect(auditActions('gmail')).toEqual([]);
      expect(auditActions('mac_contacts')).toEqual(['grant', 'revoke']);
    });

    it('a failed gmail revoke alongside a mac_contacts grant: each outcome matches its rows', async () => {
      await expectSucceeded(
        consentService.grantConsent('gmail', ['read_emails'])
      );
      failAuditFor('gmail');

      const [gmail, mac] = await Promise.all([
        consentService.revokeConsent('gmail'),
        consentService.grantConsent('mac_contacts'),
      ]);

      expectNoOpenTransaction();
      expect(gmail.success).toBe(false);
      expect(gmail.error).toContain(AUDIT_FAILURE);
      expect(mac.error).toBeUndefined();
      expect(mac.success).toBe(true);
      const persisted = consentByIntegration();
      expect(Object.keys(persisted).sort()).toEqual(['gmail', 'mac_contacts']);
      expect(persisted.gmail).toMatchObject({
        granted: true,
        scopes: ['read_emails'],
        source: 'user_granted',
      });
      expect(persisted.gmail.revoked_at ?? null).toBeNull();
      expect(persisted.mac_contacts).toMatchObject({
        granted: true,
        source: 'user_granted',
      });
      expect(auditActions('gmail')).toEqual(['grant']);
      expect(auditActions('mac_contacts')).toEqual(['grant']);
      expect((await consentService.hasConsent('gmail')).data).toBe(true);
      expect((await consentService.hasConsent('mac_contacts')).data).toBe(true);
    });
  });

  describe('happy paths are unchanged', () => {
    it('grant, revoke and regrant update one row and audit each step', async () => {
      await expectSucceeded(consentService.grantConsent('gmail'));
      const [{ id }] = consentRows();

      await expectSucceeded(consentService.revokeConsent('gmail'));
      expect(onlyConsentProperties()).toMatchObject({
        granted: false,
        scopes: [],
      });

      await expectSucceeded(consentService.grantConsent('gmail'));

      expect(consentRows().map((row) => row.id)).toEqual([id]);
      const regranted = onlyConsentProperties();
      expect(regranted).toMatchObject({
        granted: true,
        source: 'user_granted',
      });
      expect(regranted.revoked_at ?? null).toBeNull();
      expect(auditActions('gmail')).toEqual(['grant', 'revoke', 'grant']);
    });

    it('a grandfather write never downgrades a user grant and audits nothing', async () => {
      await expectSucceeded(
        consentService.grantConsent('gmail', ['read_emails'])
      );
      const before = consentRows();

      const result = await consentService.grantConsent(
        'gmail',
        undefined,
        'grandfathered'
      );

      expect(result.success).toBe(true);
      expect(result.data!.source).toBe('user_granted');
      expect(consentRows()).toEqual(before);
      expect(auditActions('gmail')).toEqual(['grant']);
    });

    it('repairs the missing audit of a grandfathered row committed before the fix', async () => {
      // The pre-fix failure state: Consent committed, audit never written.
      const legacy = await entityService.createEntity('Consent', {
        integration_type: 'gmail',
        granted: true,
        scopes: ['read_emails'],
        granted_at: '2026-08-01T00:00:00.000Z',
        revoked_at: null,
        source: 'grandfathered',
      });
      expect(legacy.success).toBe(true);
      const before = consentRows();

      await expectSucceeded(
        consentService.grantConsent('gmail', undefined, 'grandfathered')
      );
      await expectSucceeded(
        consentService.grantConsent('gmail', undefined, 'grandfathered')
      );

      expect(consentRows()).toEqual(before);
      expect(auditActions('gmail')).toEqual(['grandfather']);
    });
  });
});
