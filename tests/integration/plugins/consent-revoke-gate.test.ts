// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Test — consent-revoke gate for the mac_contacts connector
 * (closes GAP #11 of the 2026-08-07 gap review, 2026-08-08 MED section).
 *
 * Behavior classes pinned, all in the MAIN process over real SQLite and the
 * real service stack (EntityServiceFacade, SettingsService,
 * AppleContactsSyncService, ConsentService, AuditLogService); ONLY the
 * native `MacContactsBridge` boundary is mocked:
 *
 *   1. ConsentService round-trip: `grantConsent` / `revokeConsent` (the
 *      services behind `kg:privacy:grantConsent` / `kg:privacy:revokeConsent`,
 *      `src/electron/handlers/migrated/privacyHandlers.ts`) persist the
 *      decision as a KG Consent entity that a FRESH service instance reads
 *      back, with a grant+revoke audit trail.
 *   2. The connector's live-write consent gate: with
 *      `macContacts.writeBackEnabled` granted through the REAL
 *      SettingsService, the write-back queue drains to the (mocked native)
 *      bridge; once revoked, the SAME main-process operation is rejected
 *      with the exact rejection shape, the bridge is never touched, and the
 *      queue entry is not even dequeued — enforcement lives in the service
 *      (`AppleContactsWriteBack.processWriteBackQueue` /
 *      `syncContactToApple`), not only in the IPC handler or the UI.
 *   3. Story 6-4 privacy-consent gate (GAP #11, fixed): revoking the
 *      `mac_contacts` privacy consent via the real ConsentService rejects the
 *      main-process write path at CALL time with the queue left intact, and
 *      re-granting consent resumes the drain cleanly.
 *
 * The Story 62.5 block additionally drives a REAL `GmailService` (real
 * constructor → real `GmailOAuthService` → real token store). Its only extra
 * seams are the Electron `OAuthRedirectHandler` singleton (loopback server),
 * an in-memory `SecureStorage` standing in for the OS keychain, and a stubbed
 * global `fetch` standing in for Google's token endpoint.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

// The ONLY mocked seam: the native AppleScript/JXA contacts bridge.
const bridgeMocks = vi.hoisted(() => ({
  getStatus: vi.fn(),
  getById: vi.fn(),
  update: vi.fn(),
  list: vi.fn(),
}));
vi.mock('../../../src/plugins/apple-contacts/native/MacContactsBridge', () => ({
  MacContactsBridge: {
    getInstance: () => bridgeMocks,
  },
}));
// node-db runs with isolate:false (shared module registry across files), and
// other integration files vi.mock the SAME module path with different
// factories — whichever file runs first wins the registry, so this factory
// alone is order-dependent. The beforeEach below re-points getInstance at
// bridgeMocks on whatever module object actually won, making the file
// order-proof (same class of trap as the node-db-isolated gmail carve-out).
import { MacContactsBridge } from '../../../src/plugins/apple-contacts/native/MacContactsBridge';

// Story 62.5 — `GmailOAuthService`'s constructor grabs the Electron loopback
// redirect singleton. Safe to mock per-file: this file runs in the
// node-db-isolated project (own module registry).
const redirectHandlerMocks = vi.hoisted(() => ({
  startLoopbackServer: vi.fn(),
  registerCallback: vi.fn(),
  unregisterCallback: vi.fn(),
  stopLoopbackServer: vi.fn(),
}));
vi.mock('../../../src/electron/oauth/OAuthRedirectHandler', () => ({
  OAuthRedirectHandler: {
    getInstance: () => redirectHandlerMocks,
  },
}));

import { AppleContactsSyncService } from '../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import { WriteBackQueueService } from '../../../src/plugins/apple-contacts/services/WriteBackQueueService';
import { WriteBackQueueRepository } from '../../../src/plugins/apple-contacts/repositories/WriteBackQueueRepository';
import { AppleSyncStateRepository } from '../../../src/plugins/apple-contacts/repositories/AppleSyncStateRepository';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { SettingsService } from '../../../src/services/kg/SettingsService';
import {
  ConsentService,
  DUPLICATE_CONSENT_MARKER,
} from '../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';
import { GmailService } from '../../../src/plugins/gmail/services/GmailService';
import { createGmailConsentGate } from '../../../src/plugins/gmail/services/gmailConsentGate';
import { logger } from '../../../src/utils/logger';
import { MockPlatformChecker } from '../../../src/utils/PlatformChecker';
import type { AppleContact } from '../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
  ensureMigratedContactListCacheTable,
  ensureMigratedContactSourceRecordsTable,
  ensureMigratedContactFieldPinsTable,
} from '../../helpers/facade-factory';
import { KG_SCHEMA } from '../../setup/testSchema';
import {
  runConsentBackfill,
  CONSENT_BACKFILL_SEAL_KEY,
} from '../../../src/electron/initialization/consent-backfill';
import { getExtensionCaptureConsent } from '../../../src/plugins/linkedin/extensionCaptureConsent';
import { buildLinkedInConsentProperties } from '../../../src/plugins/linkedin/services/LinkedInService';
import { buildOpikConsentProperties } from '../../../src/services/kg/integrations/OpikService';
import type { SecureStorage } from '../../../src/plugins/core/types';

import { up as upAppleSyncState } from '../../../src/database/migrations/20251004120000-create-apple-sync-state-table';
import { up as upWriteBackQueue } from '../../../src/database/migrations/20260309000000-create-write-back-queue-table';
import { up as upContactSourceRecords } from '../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upSyncStatus } from '../../../src/database/migrations/20260712000000-sync-status';
import { up as upSyncConflicts } from '../../../src/database/migrations/20260713000000-sync-conflicts';

const WRITE_BACK_SETTING_KEY = 'macContacts.writeBackEnabled';
const LAST_IMPORT_SETTING_KEY = 'macContacts.lastImportAt';
/** The Apple read-gate refusal message (Story 62.4, DW-164). */
const REQUIRED_ERROR =
  'Privacy consent for mac_contacts is missing or has been withdrawn';

describe('Consent-revoke gate — mac_contacts connector (GAP #11)', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: ReturnType<typeof createEntityServiceFacade>;
  let settingsService: SettingsService;
  let syncService: AppleContactsSyncService;
  let writeBackQueueService: WriteBackQueueService;
  let writeBackRepo: WriteBackQueueRepository;

  beforeEach(async () => {
    bridgeMocks.getStatus.mockReset();
    bridgeMocks.getById.mockReset();
    bridgeMocks.update.mockReset();
    bridgeMocks.list.mockReset();
    bridgeMocks.getStatus.mockResolvedValue({ authorized: true });
    // Story 62.4 reads the READ direction too; an empty Apple store keeps the
    // allowed path cheap while still proving the gate let it through.
    bridgeMocks.list.mockResolvedValue([]);
    // Order-proofing under isolate:false — see the comment at the vi.mock.
    vi.spyOn(MacContactsBridge, 'getInstance').mockReturnValue(
      bridgeMocks as unknown as ReturnType<typeof MacContactsBridge.getInstance>
    );

    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    ensureMigratedContactListCacheTable(db);
    ensureMigratedContactSourceRecordsTable(db);
    ensureMigratedContactFieldPinsTable(db);
    // Migrations are typed against better-sqlite3-multiple-ciphers; the plain
    // better-sqlite3 handle is runtime-compatible (same API surface).
    const migrationDb = db as unknown as Parameters<typeof upSyncStatus>[0];
    await upAppleSyncState(migrationDb);
    await upWriteBackQueue(migrationDb);
    await upContactSourceRecords(migrationDb);
    await upSourceOnContactSourceRecords(migrationDb);
    await upSyncStatus(migrationDb);
    await upSyncConflicts(migrationDb);

    const baseWrapper = createDatabaseWrapper(db);
    dbService = {
      ...baseWrapper,
      prepare: (sql: string) => db.prepare(sql),
      beginTransaction: baseWrapper.beginTransaction,
      commitTransaction: baseWrapper.commit,
      rollbackTransaction: baseWrapper.rollback,
    };

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();
    const relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();
    const searchService = createSearchServiceFacade(db);
    await searchService.initialize();
    const transactionManager = new TransactionManager(dbService);

    settingsService = new SettingsService(dbService, entityService);
    await settingsService.initialize();

    syncService = new AppleContactsSyncService(
      dbService,
      entityService,
      relationshipService,
      searchService,
      transactionManager,
      new MockPlatformChecker('darwin'),
      makeConsentService()
    );
    (syncService as any).generateId = () => randomUUID();
    await syncService.initialize();
    syncService.setSettingsService(settingsService);

    const syncStateRepo = new AppleSyncStateRepository(dbService);
    writeBackRepo = new WriteBackQueueRepository(dbService);
    syncService.setWriteBackRepo(writeBackRepo);
    writeBackQueueService = new WriteBackQueueService(
      writeBackRepo,
      syncStateRepo
    );
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  function makeConsentService(): ConsentService {
    return new ConsentService(
      dbService,
      entityService as any,
      new AuditLogService(dbService, entityService as any)
    );
  }

  /** Import one Apple contact (real mapAppleContact -> real entity +
   * apple_sync_state row), then enqueue a job_title edit for write-back.
   * `familyName` (default `Dupont`) keeps several imports distinct. */
  async function importAndEnqueueEdit(options: {
    identifier: string;
    newJobTitle: string;
    familyName?: string;
  }): Promise<string> {
    const appleContact: AppleContact = {
      identifier: options.identifier,
      givenName: 'Marie',
      familyName: options.familyName ?? 'Dupont',
      jobTitle: 'Researcher',
    };
    const imported = await syncService.mapAppleContact(appleContact);
    expect(imported.success).toBe(true);
    const contactId = imported.data!.id;

    const updated = await entityService.updateEntity(contactId, {
      job_title: options.newJobTitle,
    });
    expect(updated.success).toBe(true);

    const entryId = await writeBackQueueService.enqueue(
      contactId,
      'job_title',
      'Researcher',
      options.newJobTitle
    );
    expect(entryId).toBeTruthy();
    return contactId;
  }

  async function setWriteBackEnabled(value: boolean): Promise<void> {
    const result = await settingsService.setSetting({
      key: WRITE_BACK_SETTING_KEY,
      value,
      category: 'macContacts',
    });
    expect(result.success).toBe(true);
  }

  it('persists grantConsent/revokeConsent as a KG Consent entity readable by a fresh service instance, with a grant+revoke audit trail', async () => {
    const consentService = makeConsentService();

    // Grant — exact persisted-shape assertion (Story 6-4 default scopes).
    const granted = await consentService.grantConsent('mac_contacts');
    expect(granted.success).toBe(true);
    expect(granted.data).toMatchObject({
      integration_type: 'mac_contacts',
      granted: true,
      scopes: ['read_contacts', 'write_contacts'],
      revoked_at: null,
    });
    expect(typeof granted.data!.granted_at).toBe('string');

    // Read back through a FRESH instance — persisted value, not an in-memory echo.
    const freshAfterGrant = makeConsentService();
    const readBack = await freshAfterGrant.getConsent('mac_contacts');
    expect(readBack.success).toBe(true);
    expect(readBack.data).toMatchObject({
      integration_type: 'mac_contacts',
      granted: true,
      scopes: ['read_contacts', 'write_contacts'],
    });
    const hasAfterGrant = await freshAfterGrant.hasConsent('mac_contacts');
    expect(hasAfterGrant.success).toBe(true);
    expect(hasAfterGrant.data).toBe(true);

    // Revoke — granted flips false, scopes cleared, revoked_at stamped.
    const revoked = await consentService.revokeConsent('mac_contacts');
    expect(revoked.success).toBe(true);
    expect(revoked.data).toMatchObject({
      integration_type: 'mac_contacts',
      granted: false,
      scopes: [],
    });
    expect(typeof revoked.data!.revoked_at).toBe('string');

    const freshAfterRevoke = makeConsentService();
    const readBackRevoked = await freshAfterRevoke.getConsent('mac_contacts');
    expect(readBackRevoked.success).toBe(true);
    expect(readBackRevoked.data!.granted).toBe(false);
    expect(readBackRevoked.data!.scopes).toEqual([]);
    expect(typeof readBackRevoked.data!.revoked_at).toBe('string');
    const hasAfterRevoke = await freshAfterRevoke.hasConsent('mac_contacts');
    expect(hasAfterRevoke.success).toBe(true);
    expect(hasAfterRevoke.data).toBe(false);

    // Audit trail: one grant + one revoke entry, scopes recorded on the grant.
    const history = await freshAfterRevoke.getConsentHistory('mac_contacts');
    expect(history.success).toBe(true);
    const actions = history.data!.map((entry) => entry.action).sort();
    expect(actions).toEqual(['grant', 'revoke']);
    const grantEntry = history.data!.find((entry) => entry.action === 'grant');
    expect(grantEntry!.scopes).toEqual(['read_contacts', 'write_contacts']);
  });

  it('drains the write-back queue to the native bridge while macContacts.writeBackEnabled consent is granted', async () => {
    const contactId = await importAndEnqueueEdit({
      identifier: 'apple-consent-grant-1',
      newJobTitle: 'Directrice',
    });
    await setWriteBackEnabled(true);

    // The Apple side still carries the old value -> a real field diff.
    bridgeMocks.getById.mockResolvedValue({
      id: 'apple-consent-grant-1',
      first_name: 'Marie',
      last_name: 'Dupont',
      job_title: 'Researcher',
    });
    bridgeMocks.update.mockResolvedValue({ id: 'apple-consent-grant-1' });

    const result = await syncService.processWriteBackQueue();

    expect(result).toEqual({
      success: true,
      data: { processed: 1, succeeded: 1, failed: 0, deferred: 0 },
    });

    // Exactly one native write, carrying exactly the diffed field.
    expect(bridgeMocks.update).toHaveBeenCalledTimes(1);
    expect(bridgeMocks.update).toHaveBeenCalledWith('apple-consent-grant-1', {
      job_title: 'Directrice',
    });

    // Persisted queue state read back from the DB: completed, stamped.
    const row = db
      .prepare(
        `SELECT status, processed_at FROM write_back_queue WHERE contact_id = ?`
      )
      .get(contactId) as { status: string; processed_at: string | null };
    expect(row.status).toBe('completed');
    expect(row.processed_at).not.toBeNull();
  });

  it('rejects the SAME main-process operations once writeBackEnabled consent is revoked — bridge untouched, queue entry not dequeued', async () => {
    const contactId = await importAndEnqueueEdit({
      identifier: 'apple-consent-revoke-1',
      newJobTitle: 'Présidente',
    });
    bridgeMocks.getById.mockResolvedValue({
      id: 'apple-consent-revoke-1',
      first_name: 'Marie',
      last_name: 'Dupont',
      job_title: 'Researcher',
    });
    bridgeMocks.update.mockResolvedValue({ id: 'apple-consent-revoke-1' });

    // Consent granted, then REVOKED through the same real settings path the
    // renderer toggle uses (`useAppleSync` -> kg:settings -> SettingsService).
    await setWriteBackEnabled(true);
    await setWriteBackEnabled(false);

    // Queue drain: exact rejection shape from the main-process service gate
    // (AppleContactsWriteBack.processWriteBackQueue, first thing, before any
    // dequeue or native access).
    const drain = await syncService.processWriteBackQueue();
    expect(drain).toEqual({
      success: false,
      error: 'Write-back is not enabled',
    });

    // Single-contact write-back: same gate, same shape
    // (AppleContactsWriteBack.syncContactToApple).
    const single = await syncService.syncContactToApple(contactId);
    expect(single).toEqual({
      success: false,
      error: 'Write-back is not enabled',
    });

    // The native bridge was never touched — not even a read.
    expect(bridgeMocks.update).not.toHaveBeenCalled();
    expect(bridgeMocks.getById).not.toHaveBeenCalled();

    // The queue entry was not consumed: still pending, untouched, retryable
    // once consent is granted again.
    const row = db
      .prepare(
        `SELECT status, processed_at, retry_count FROM write_back_queue WHERE contact_id = ?`
      )
      .get(contactId) as {
      status: string;
      processed_at: string | null;
      retry_count: number;
    };
    expect(row.status).toBe('pending');
    expect(row.processed_at).toBeNull();
    expect(row.retry_count).toBe(0);
  });

  /* FIXED (GAP #11): the Story 6-4 privacy-consent revocation is now enforced
   * in the main process — `checkMacContactsConsent()` / `evaluateMacContactsConsent`
   * consult the persisted Consent entity + seal at CALL time and gate the
   * write-back queue drain, single-contact write-back, and the import/sync +
   * engine-run entrypoints. */
  it('revoking the Story 6-4 privacy consent for mac_contacts rejects the main-process write-back operation', async () => {
    const contactId = await importAndEnqueueEdit({
      identifier: 'apple-consent-privacy-1',
      newJobTitle: 'Ministre',
    });
    await setWriteBackEnabled(true);

    bridgeMocks.getById.mockResolvedValue({
      id: 'apple-consent-privacy-1',
      first_name: 'Marie',
      last_name: 'Dupont',
      job_title: 'Researcher',
    });
    bridgeMocks.update.mockResolvedValue({ id: 'apple-consent-privacy-1' });

    // Grant, then REVOKE the Story 6-4 privacy consent (the Privacy panel /
    // kg:privacy:revokeConsent path) — and prove the revocation persisted.
    const consentService = makeConsentService();
    await consentService.grantConsent('mac_contacts');
    const revoked = await consentService.revokeConsent('mac_contacts');
    expect(revoked.success).toBe(true);
    const hasConsent = await makeConsentService().hasConsent('mac_contacts');
    expect(hasConsent.data).toBe(false);

    // With privacy consent revoked, the main-process write path refuses to
    // perform a live native write regardless of the (stale) writeBackEnabled
    // toggle — exact rejection shape, same style as the writeBackEnabled gate.
    const drain = await syncService.processWriteBackQueue();
    expect(drain).toEqual({
      success: false,
      error:
        'Privacy consent for mac_contacts is missing or has been withdrawn',
      code: 'CONSENT_REQUIRED',
    });

    // Single-contact write-back and the import/sync entrypoints are gated by
    // the same call-time consent check.
    const single = await syncService.syncContactToApple(contactId);
    expect(single).toEqual({
      success: false,
      error:
        'Privacy consent for mac_contacts is missing or has been withdrawn',
      code: 'CONSENT_REQUIRED',
    });
    const importRun = await syncService.syncFromApple({});
    expect(importRun).toEqual({
      success: false,
      error:
        'Privacy consent for mac_contacts is missing or has been withdrawn',
      code: 'CONSENT_REQUIRED',
    });

    // ...and the native bridge must never be touched.
    expect(bridgeMocks.update).not.toHaveBeenCalled();
    expect(bridgeMocks.getById).not.toHaveBeenCalled();

    // Guard against a false-positive pass: the queue genuinely had work to
    // do (an operation that no-ops for lack of work would also "not call the
    // bridge"). The entry is NOT dequeued — it must survive the rejection.
    const row = db
      .prepare(
        `SELECT status, processed_at, retry_count FROM write_back_queue WHERE contact_id = ?`
      )
      .get(contactId) as {
      status: string;
      processed_at: string | null;
      retry_count: number;
    };
    expect(row.status).toBe('pending');
    expect(row.processed_at).toBeNull();
    expect(row.retry_count).toBe(0);
  });

  it('re-granting the privacy consent resumes cleanly: the intact queue entry drains on the next processWriteBackQueue call', async () => {
    const contactId = await importAndEnqueueEdit({
      identifier: 'apple-consent-regrant-1',
      newJobTitle: 'Ambassadrice',
    });
    await setWriteBackEnabled(true);

    bridgeMocks.getById.mockResolvedValue({
      id: 'apple-consent-regrant-1',
      first_name: 'Marie',
      last_name: 'Dupont',
      job_title: 'Researcher',
    });
    bridgeMocks.update.mockResolvedValue({ id: 'apple-consent-regrant-1' });

    // Grant -> revoke -> the drain is rejected and the queue stays intact.
    const consentService = makeConsentService();
    await consentService.grantConsent('mac_contacts');
    await consentService.revokeConsent('mac_contacts');
    const rejected = await syncService.processWriteBackQueue();
    expect(rejected.success).toBe(false);
    expect(bridgeMocks.update).not.toHaveBeenCalled();

    // Re-grant through the SAME persisted path — the gate reads consent at
    // call time, so the very next drain succeeds with the preserved entry.
    const regranted = await consentService.grantConsent('mac_contacts');
    expect(regranted.success).toBe(true);

    const drain = await syncService.processWriteBackQueue();
    expect(drain).toEqual({
      success: true,
      data: { processed: 1, succeeded: 1, failed: 0, deferred: 0 },
    });
    expect(bridgeMocks.update).toHaveBeenCalledTimes(1);
    expect(bridgeMocks.update).toHaveBeenCalledWith('apple-consent-regrant-1', {
      job_title: 'Ambassadrice',
    });

    const row = db
      .prepare(
        `SELECT status, processed_at FROM write_back_queue WHERE contact_id = ?`
      )
      .get(contactId) as { status: string; processed_at: string | null };
    expect(row.status).toBe('completed');
    expect(row.processed_at).not.toBeNull();
  });

  // ==================== Story 62.1 ======================================
  //
  // Real SQLite, real EntityServiceFacade, real SettingsService — the layer
  // where the ALLOWED_JSON_PATHS defect lived. A hand-rolled entity double
  // cannot reproduce any of this.

  describe('Story 62.1 — per-integration Consent lookup', () => {
    it('reads the gmail record even when a mac_contacts record is newer', async () => {
      const consentService = makeConsentService();

      await consentService.grantConsent('gmail', ['read_emails']);
      await consentService.grantConsent('mac_contacts');

      const fresh = makeConsentService();
      const gmail = await fresh.getConsent('gmail');
      expect(gmail.success).toBe(true);
      expect(gmail.data).toMatchObject({
        integration_type: 'gmail',
        granted: true,
        scopes: ['read_emails'],
      });

      const mac = await fresh.getConsent('mac_contacts');
      expect(mac.data).toMatchObject({
        integration_type: 'mac_contacts',
        scopes: ['read_contacts', 'write_contacts'],
      });

      // Revoking one must not report the other as revoked.
      await consentService.revokeConsent('mac_contacts');
      const gmailAfter = await makeConsentService().hasConsent('gmail');
      expect(gmailAfter.data).toBe(true);
    });

    it('does NOT open the LinkedIn extension capture gate (the fail-open this story closes)', async () => {
      // A mac_contacts consent used to satisfy getExtensionCaptureConsent,
      // whose hardcoded granted:true is the sole authorisation for the
      // extension's local HTTP capture routes.
      await makeConsentService().grantConsent('mac_contacts');

      await expect(
        getExtensionCaptureConsent(entityService as any)
      ).resolves.toBeNull();
    });
  });

  describe('Story 62.1 — end-to-end grandfathering over real SQLite', () => {
    const backfillDeps = () => ({
      entityService: entityService as any,
      settingsService: settingsService as any,
      consentService: makeConsentService() as any,
    });

    async function seedConnectedGmail(): Promise<void> {
      const created = await entityService.createEntity('Integration', {
        provider: 'gmail',
        status: 'connected',
      });
      expect(created.success).toBe(true);
    }

    /** A recorded Mac Contacts import: the only mac_contacts evidence (DW-164). */
    async function seedMacImport(): Promise<void> {
      const result = await settingsService.setSetting({
        key: LAST_IMPORT_SETTING_KEY,
        value: '2026-08-01T00:00:00.000Z',
        category: 'macContacts',
      });
      expect(result.success).toBe(true);
    }

    /** Every row of the type, current or not. */
    function countRows(type: 'Consent' | 'AuditLog'): number {
      const row = db
        .prepare(`SELECT COUNT(*) as count FROM entities WHERE type = ?`)
        .get(type) as { count: number };
      return row.count;
    }

    it('grandfathers both integrations, seals, and audits them as grandfathered', async () => {
      await seedConnectedGmail();
      await seedMacImport();

      await runConsentBackfill(backfillDeps());

      const fresh = makeConsentService();
      const gmail = await fresh.getConsent('gmail');
      expect(gmail.data).toMatchObject({
        integration_type: 'gmail',
        granted: true,
        source: 'grandfathered',
      });
      const mac = await fresh.getConsent('mac_contacts');
      expect(mac.data).toMatchObject({
        integration_type: 'mac_contacts',
        granted: true,
        source: 'grandfathered',
      });

      const seal = await settingsService.getSetting(CONSENT_BACKFILL_SEAL_KEY);
      expect(seal.success).toBe(true);
      expect(seal.data).toBe(true);

      // AC14 — the audit entry says grandfather, not grant.
      //
      // getConsentHistory filters on event_type + integration are allowlisted
      // as of Story 62.6 AC7 (see audit-log-filter-allowlist.test.ts). This
      // assertion still reads raw rows to pin grandfather provenance directly.
      const auditRows = db
        .prepare(
          `SELECT properties FROM entities WHERE type = 'AuditLog' AND is_current = 1`
        )
        .all() as Array<{ properties: string }>;
      const auditEntries = auditRows.map((row) => JSON.parse(row.properties));
      const byIntegration = new Map(
        auditEntries.map((entry) => [
          entry.integration,
          JSON.parse(entry.metadata_json).action,
        ])
      );
      expect(byIntegration.get('gmail')).toBe('grandfather');
      expect(byIntegration.get('mac_contacts')).toBe('grandfather');
      expect(auditEntries).toHaveLength(2);
    });

    it('grandfathers an unconnected user into nothing, and still seals', async () => {
      await runConsentBackfill(backfillDeps());

      const fresh = makeConsentService();
      expect((await fresh.getConsent('gmail')).data!.granted).toBe(false);
      expect((await fresh.getConsent('mac_contacts')).data!.granted).toBe(
        false
      );

      const consentRows = db
        .prepare(
          `SELECT COUNT(*) as count FROM entities WHERE type = 'Consent'`
        )
        .get() as { count: number };
      expect(consentRows.count).toBe(0);

      const seal = await settingsService.getSetting(CONSENT_BACKFILL_SEAL_KEY);
      expect(seal.data).toBe(true);
    });

    // DW-164 (epic FR32b) — the write toggle is not evidence of READ consent.
    // A toggle-only user gets no record, the store seals, and the sealed gate
    // sends them through the activation disclosure on their next use.
    it('DW-164: a write-toggle-only user gets no record, is sealed, and the next syncFromApple is refused', async () => {
      await setWriteBackEnabled(true);

      await runConsentBackfill(backfillDeps());

      expect(countRows('Consent')).toBe(0);
      expect(countRows('AuditLog')).toBe(0);

      const seal = await settingsService.getSetting(CONSENT_BACKFILL_SEAL_KEY);
      expect(seal.success).toBe(true);
      expect(seal.data).toBe(true);

      // The backfill never touches the toggle itself.
      const toggle = await settingsService.getSetting(WRITE_BACK_SETTING_KEY);
      expect(toggle.data).toBe(true);

      expect(await syncService.syncFromApple({})).toEqual({
        success: false,
        error: REQUIRED_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      expect(bridgeMocks.list).not.toHaveBeenCalled();
    });

    it('is a no-op on the second run, and never downgrades a user grant', async () => {
      await seedConnectedGmail();
      // The user genuinely granted gmail before the backfill ever ran.
      const granted = await makeConsentService().grantConsent('gmail', [
        'read_emails',
      ]);
      expect(granted.data!.source).toBe('user_granted');

      await runConsentBackfill(backfillDeps());
      await runConsentBackfill(backfillDeps());

      const rows = db
        .prepare(
          `SELECT properties FROM entities WHERE type = 'Consent' AND is_current = 1`
        )
        .all() as Array<{ properties: string }>;
      expect(rows).toHaveLength(1);
      expect(JSON.parse(rows[0].properties)).toMatchObject({
        integration_type: 'gmail',
        source: 'user_granted',
        scopes: ['read_emails'],
      });
    });
  });

  // ==================== Story 62.3 ======================================
  //
  // The Gmail gate over the REAL ConsentService and the REAL SettingsService.
  // Both halves of the interlock's input — the persisted Consent row and the
  // backfill seal — are exercised against SQLite, which is the only place the
  // duplicate-row condition of AC12 can exist at all.

  describe('Story 62.3 — the gmail consent gate over real services', () => {
    function makeGate() {
      return createGmailConsentGate({
        consentService: makeConsentService(),
        settingsService: settingsService as any,
      });
    }

    async function seal(): Promise<void> {
      const result = await settingsService.setSetting({
        key: CONSENT_BACKFILL_SEAL_KEY,
        value: true,
        category: 'privacy',
      });
      expect(result.success).toBe(true);
    }

    it('AC3: allows while the store is unsealed and no gmail consent exists', async () => {
      await expect(makeGate()()).resolves.toBeNull();
    });

    it('AC2: refuses with CONSENT_REQUIRED once sealed with no gmail consent', async () => {
      await seal();

      await expect(makeGate()()).resolves.toMatchObject({
        code: 'CONSENT_REQUIRED',
      });
    });

    it('AC8: a grant then a revocation bind on the very next call, same gate instance', async () => {
      await seal();
      const gate = makeGate();
      const consentService = makeConsentService();

      await consentService.grantConsent('gmail', ['read_emails']);
      await expect(gate()).resolves.toBeNull();

      await consentService.revokeConsent('gmail');
      await expect(gate()).resolves.toMatchObject({
        code: 'CONSENT_REQUIRED',
      });

      // Re-granting resumes on the next call — no restart, no cache to clear.
      await consentService.grantConsent('gmail', ['read_emails']);
      await expect(gate()).resolves.toBeNull();
    });

    it('AC4: revoking mac_contacts does not refuse gmail', async () => {
      await seal();
      const consentService = makeConsentService();
      await consentService.grantConsent('gmail', ['read_emails']);
      await consentService.grantConsent('mac_contacts');
      await consentService.revokeConsent('mac_contacts');

      await expect(makeGate()()).resolves.toBeNull();
    });
  });

  // ==================== Story 62.4 ======================================
  //
  // The Apple gate over the REAL ConsentService and the REAL SettingsService.
  // The seal is a genuine `Setting` row here, so the sealed/unsealed branches
  // are exercised through the same read path production uses — the one place
  // a "sealed" fixture cannot accidentally coincide with the write-back flag.

  describe('Story 62.4 — the mac_contacts consent gate over real services', () => {
    async function seal(): Promise<void> {
      const result = await settingsService.setSetting({
        key: CONSENT_BACKFILL_SEAL_KEY,
        value: true,
        category: 'privacy',
      });
      expect(result.success).toBe(true);
    }

    async function unseal(): Promise<void> {
      const result = await settingsService.setSetting({
        key: CONSENT_BACKFILL_SEAL_KEY,
        value: false,
        category: 'privacy',
      });
      expect(result.success).toBe(true);
    }

    it('AC4: a SEALED store with no mac_contacts record refuses syncFromApple with CONSENT_REQUIRED', async () => {
      await seal();

      expect(await syncService.syncFromApple({})).toEqual({
        success: false,
        error: REQUIRED_ERROR,
        code: 'CONSENT_REQUIRED',
      });
      // Not a single Apple read got through.
      expect(bridgeMocks.list).not.toHaveBeenCalled();
    });

    it('AC4: an UNSEALED store with no mac_contacts record still allows syncFromApple', async () => {
      // The backfill is fire-and-forget and runs AFTER handler registration,
      // so the first tick of a session can legitimately see an unset seal.
      await unseal();

      const result = await syncService.syncFromApple({});

      expect(result.success).toBe(true);
      expect(result.code).toBeUndefined();
      expect(bridgeMocks.list).toHaveBeenCalled();
    });

    it('AC8: the SEAL is re-read per call — flipping it mid-session refuses the very next call, same instance', async () => {
      await unseal();
      expect((await syncService.syncFromApple({})).success).toBe(true);

      await seal();
      expect(await syncService.syncFromApple({})).toEqual({
        success: false,
        error: REQUIRED_ERROR,
        code: 'CONSENT_REQUIRED',
      });
    });

    it('AC5: an explicit revocation refuses on BOTH seal branches', async () => {
      const consentService = makeConsentService();
      await consentService.grantConsent('mac_contacts');
      await consentService.revokeConsent('mac_contacts');

      await seal();
      expect((await syncService.syncFromApple({})).code).toBe(
        'CONSENT_REQUIRED'
      );

      await unseal();
      expect((await syncService.syncFromApple({})).code).toBe(
        'CONSENT_REQUIRED'
      );
    });

    describe('AC6 — the four-combination write-back table, end to end', () => {
      const WRITE_BACK_OFF = {
        success: false,
        error: 'Write-back is not enabled',
      };

      async function seedQueuedEdit(identifier: string): Promise<string> {
        const contactId = await importAndEnqueueEdit({
          identifier,
          newJobTitle: 'Directrice',
        });
        bridgeMocks.getById.mockResolvedValue({
          id: identifier,
          first_name: 'Marie',
          last_name: 'Dupont',
          job_title: 'Researcher',
        });
        bridgeMocks.update.mockResolvedValue({ id: identifier });
        return contactId;
      }

      it('row 1 — granted + writeBackEnabled true: the drain proceeds', async () => {
        await seal();
        await seedQueuedEdit('ac6-row1');
        await makeConsentService().grantConsent('mac_contacts');
        await setWriteBackEnabled(true);

        expect(await syncService.processWriteBackQueue()).toEqual({
          success: true,
          data: { processed: 1, succeeded: 1, failed: 0, deferred: 0 },
        });
        expect(bridgeMocks.update).toHaveBeenCalledTimes(1);
      });

      it('row 2 — granted + writeBackEnabled false: the write-back error, no consent code', async () => {
        await seal();
        const contactId = await seedQueuedEdit('ac6-row2');
        await makeConsentService().grantConsent('mac_contacts');
        await setWriteBackEnabled(false);

        const drain = await syncService.processWriteBackQueue();
        expect(drain).toEqual(WRITE_BACK_OFF);
        expect(drain).not.toHaveProperty('code');
        expect(await syncService.syncContactToApple(contactId)).toEqual(
          WRITE_BACK_OFF
        );

        // FR33: disabling write-back must not disable IMPORT.
        const read = await syncService.syncFromApple({});
        expect(read.success).toBe(true);
        expect(bridgeMocks.update).not.toHaveBeenCalled();
      });

      it('row 3 — sealed + absent consent + writeBackEnabled true: CONSENT_REQUIRED', async () => {
        await seal();
        const contactId = await seedQueuedEdit('ac6-row3');
        await setWriteBackEnabled(true);

        const expected = {
          success: false,
          error: REQUIRED_ERROR,
          code: 'CONSENT_REQUIRED',
        };
        expect(await syncService.processWriteBackQueue()).toEqual(expected);
        expect(await syncService.syncContactToApple(contactId)).toEqual(
          expected
        );
        expect(bridgeMocks.update).not.toHaveBeenCalled();

        // The queue entry survives the refusal — a re-grant resumes cleanly.
        const row = db
          .prepare(
            `SELECT status, retry_count FROM write_back_queue WHERE contact_id = ?`
          )
          .get(contactId) as { status: string; retry_count: number };
        expect(row.status).toBe('pending');
        expect(row.retry_count).toBe(0);
      });

      it('row 4 — sealed + absent consent + writeBackEnabled false: the write-back error wins', async () => {
        // The trap row: `success === false` alone proves nothing here, because
        // the write-back flag on its own already produces it. The refusal
        // IDENTITY is what pins `isWriteBackEnabled`-first ordering.
        await seal();
        const contactId = await seedQueuedEdit('ac6-row4');
        await setWriteBackEnabled(false);

        const drain = await syncService.processWriteBackQueue();
        expect(drain).toEqual(WRITE_BACK_OFF);
        expect(drain).not.toHaveProperty('code');
        expect(await syncService.syncContactToApple(contactId)).toEqual(
          WRITE_BACK_OFF
        );
      });
    });

    it('AC7: revoking mac_contacts consent leaves macContacts.writeBackEnabled exactly as it was', async () => {
      // Revocation must not permanently disable write-back behind the user's
      // back — the failure 62.5's revoke flow would otherwise inherit.
      await setWriteBackEnabled(true);
      const before = await settingsService.getSetting(WRITE_BACK_SETTING_KEY);
      expect(before.data).toBe(true);

      const consentService = makeConsentService();
      await consentService.grantConsent('mac_contacts');
      await consentService.revokeConsent('mac_contacts');

      const after = await settingsService.getSetting(WRITE_BACK_SETTING_KEY);
      expect(after.success).toBe(before.success);
      expect(after.data).toBe(before.data);
    });

    it('DW-169 / PR #966: a revocation landing mid-drain requeues the unwritten entry (pending, no retry burned) — it is never written to Apple', async () => {
      const familyNames: Record<string, string> = {
        'dw169-dupont': 'Dupont',
        'dw169-martin': 'Martin',
      };
      const contactIds: Record<string, string> = {};
      for (const [identifier, familyName] of Object.entries(familyNames)) {
        contactIds[identifier] = await importAndEnqueueEdit({
          identifier,
          newJobTitle: 'Directrice',
          familyName,
        });
      }
      expect(contactIds['dw169-dupont']).not.toBe(contactIds['dw169-martin']);

      const consentService = makeConsentService();
      await consentService.grantConsent('mac_contacts');
      await setWriteBackEnabled(true);

      bridgeMocks.getById.mockImplementation(async (ident: string) => ({
        id: ident,
        first_name: 'Marie',
        last_name: familyNames[ident],
        job_title: 'Researcher',
      }));
      // The user withdraws consent (kg:privacy:revokeConsent) while the first
      // native write is still in flight.
      bridgeMocks.update.mockImplementation(async (ident: string) => {
        await consentService.revokeConsent('mac_contacts');
        return { id: ident };
      });

      expect(await syncService.processWriteBackQueue()).toEqual({
        success: true,
        data: { processed: 2, succeeded: 1, failed: 0, deferred: 1 },
      });
      expect(bridgeMocks.update).toHaveBeenCalledTimes(1);
      expect((await makeConsentService().hasConsent('mac_contacts')).data).toBe(
        false
      );

      // `queued_at` can tie, so the written contact is read off the write.
      const writtenIdent = bridgeMocks.update.mock.calls[0][0] as string;
      const [unwrittenIdent] = Object.keys(familyNames).filter(
        (identifier) => identifier !== writtenIdent
      );
      const queueRow = (identifier: string) =>
        db
          .prepare(
            `SELECT status, error_message, retry_count FROM write_back_queue WHERE contact_id = ?`
          )
          .get(contactIds[identifier]) as {
          status: string;
          error_message: string | null;
          retry_count: number;
        };
      expect(queueRow(writtenIdent).status).toBe('completed');
      // Queued until allowed (D2): it replays once consent is granted again.
      expect(queueRow(unwrittenIdent)).toEqual({
        status: 'pending',
        error_message: null,
        retry_count: 0,
      });
      // The unwritten contact was not even read from Apple.
      expect(bridgeMocks.getById.mock.calls.map(([ident]) => ident)).toEqual([
        writtenIdent,
      ]);

      // Re-granting consent replays the deferred entry on the next drain.
      await consentService.grantConsent('mac_contacts');
      bridgeMocks.update.mockImplementation(async (ident: string) => ({
        id: ident,
      }));
      expect(await syncService.processWriteBackQueue()).toEqual({
        success: true,
        data: { processed: 1, succeeded: 1, failed: 0, deferred: 0 },
      });
      expect(bridgeMocks.update).toHaveBeenLastCalledWith(
        unwrittenIdent,
        expect.anything()
      );
      expect(queueRow(unwrittenIdent).status).toBe('completed');
    });
  });

  describe('Story 62.3 AC12 — duplicate Consent rows resolve by newest stamp', () => {
    /**
     * `grantConsent` updates in place and so can never mint a duplicate — the
     * fixture has to bypass ConsentService and create both entities directly.
     *
     * Created order is forced OPPOSITE to stamp order: the row with the newer
     * `granted_at` is given the OLDER `created_at`, so the builder's default
     * `ORDER BY created_at DESC` puts the WRONG row at index 0. An
     * implementation that merely drops `limit: 1` and still returns
     * `entities[0]` fails here, which a same-order fixture would not catch.
     */
    async function seedInvertedDuplicates(): Promise<{
      newestStampId: string;
      newestCreatedId: string;
    }> {
      const newestStamp = await entityService.createEntity('Consent', {
        integration_type: 'gmail',
        granted: true,
        scopes: ['newest_stamp'],
        granted_at: '2026-03-01T00:00:00.000Z',
        revoked_at: null,
        source: 'user_granted',
      });
      const newestCreated = await entityService.createEntity('Consent', {
        integration_type: 'gmail',
        granted: true,
        scopes: ['oldest_stamp'],
        granted_at: '2026-01-15T00:00:00.000Z',
        revoked_at: null,
        source: 'user_granted',
      });
      expect(newestStamp.success).toBe(true);
      expect(newestCreated.success).toBe(true);

      // Pin created_at explicitly: two creates in the same millisecond would
      // otherwise leave `created_at DESC` undefined and the fixture toothless.
      // The four timestamps are all distinct so no tiebreak is exercised here —
      // `max(revoked_at, granted_at, created_at)` alone has to pick the winner:
      //   newestStamp:  granted_at 03-01, created_at 01-01 -> 03-01  (wins)
      //   newestCreated: granted_at 01-15, created_at 02-01 -> 02-01
      // while `created_at DESC` ranks newestCreated first.
      const setCreatedAt = db.prepare(
        `UPDATE entities SET created_at = ? WHERE id = ?`
      );
      setCreatedAt.run('2026-01-01T00:00:00.000Z', newestStamp.data!.id);
      setCreatedAt.run('2026-02-01T00:00:00.000Z', newestCreated.data!.id);

      return {
        newestStampId: newestStamp.data!.id,
        newestCreatedId: newestCreated.data!.id,
      };
    }

    it('returns the most recently STAMPED record, not the most recently created', async () => {
      const { newestStampId, newestCreatedId } = await seedInvertedDuplicates();

      // Guard against a false-positive pass: prove created_at DESC really does
      // rank the wrong row first, so the assertion below has something to fail.
      const ordered = db
        .prepare(
          `SELECT id FROM entities WHERE type = 'Consent' AND is_current = 1
             ORDER BY created_at DESC`
        )
        .all() as Array<{ id: string }>;
      expect(ordered).toHaveLength(2);
      expect(ordered[0].id).toBe(newestCreatedId);

      const consent = await makeConsentService().getConsent('gmail');

      expect(consent.success).toBe(true);
      // Identity of the chosen record, not merely "something came back".
      expect(consent.data!.scopes).toEqual(['newest_stamp']);
      expect(newestStampId).not.toBe(newestCreatedId);
    });

    it('logs the duplicate condition with a greppable marker and the count', async () => {
      await seedInvertedDuplicates();
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

      await makeConsentService().getConsent('gmail');

      const marked = warn.mock.calls.filter((call) =>
        String(call[0]).includes(DUPLICATE_CONSENT_MARKER)
      );
      expect(marked).toHaveLength(1);
      expect(marked[0][1]).toMatchObject({
        integration_type: 'gmail',
        duplicate_count: 2,
      });
    });

    it('leaves the single-record case byte-identical to today, warning included', async () => {
      const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
      await makeConsentService().grantConsent('gmail', ['read_emails']);

      const consent = await makeConsentService().getConsent('gmail');

      expect(consent.data).toEqual({
        integration_type: 'gmail',
        granted: true,
        scopes: ['read_emails'],
        granted_at: expect.any(String),
        revoked_at: null,
        source: 'user_granted',
      });
      expect(
        warn.mock.calls.filter((call) =>
          String(call[0]).includes(DUPLICATE_CONSENT_MARKER)
        )
      ).toHaveLength(0);
    });

    it('picks a revoked duplicate when its revoked_at is the newest stamp', async () => {
      // `revokeConsent` writes no `granted_at`, so the recency comparison must
      // coalesce rather than trip over the null.
      const revoked = await entityService.createEntity('Consent', {
        integration_type: 'gmail',
        granted: false,
        scopes: [],
        revoked_at: '2026-04-01T00:00:00.000Z',
        source: 'user_granted',
      });
      const stale = await entityService.createEntity('Consent', {
        integration_type: 'gmail',
        granted: true,
        scopes: ['stale_grant'],
        granted_at: '2026-02-01T00:00:00.000Z',
        revoked_at: null,
        source: 'user_granted',
      });
      const setCreatedAt = db.prepare(
        `UPDATE entities SET created_at = ? WHERE id = ?`
      );
      // Again inverted: the stale grant is the newest-CREATED row, so
      // `entities[0]` would pick it, while the revoked row carries the newest
      // stamp and must win.
      setCreatedAt.run('2026-01-01T00:00:00.000Z', revoked.data!.id);
      setCreatedAt.run('2026-03-01T00:00:00.000Z', stale.data!.id);

      const consent = await makeConsentService().getConsent('gmail');

      expect(consent.data!.granted).toBe(false);
      expect(consent.data!.revoked_at).toBe('2026-04-01T00:00:00.000Z');

      // ...and the gate refuses on that record, sealed or not.
      await expect(
        createGmailConsentGate({
          consentService: makeConsentService(),
          settingsService: settingsService as any,
        })()
      ).resolves.toMatchObject({ code: 'CONSENT_REQUIRED' });
    });
  });

  // ==================== Story 62.5 ======================================
  //
  // Appended beside 62.3/62.4 blocks — do not fold or reorder them.
  // AC5 re-grant stamp + FR22 (revoke leaves the gmail Integration row and
  // keychain credential untouched), AC9(c) feature writers (fed by the
  // production property-bag builders), AC10 revoke→refuse→resume on a
  // really-constructed GmailService, plus retention of Contact rows.

  describe('Story 62.5 — withdraw consent without disconnecting', () => {
    const GMAIL_TOKEN_SERVICE = 'personalflow-gmail-oauth';
    const GMAIL_CLIENT_SECRET_SERVICE = 'personalflow-gmail-client-secret';

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    async function seal(): Promise<void> {
      const result = await settingsService.setSetting({
        key: CONSENT_BACKFILL_SEAL_KEY,
        value: true,
        category: 'privacy',
      });
      expect(result.success).toBe(true);
    }

    /** In-memory OS keychain with spied accessors. */
    function makeKeychain(): SecureStorage & {
      entries: Map<string, string>;
      getPassword: ReturnType<typeof vi.fn>;
      setPassword: ReturnType<typeof vi.fn>;
      deletePassword: ReturnType<typeof vi.fn>;
    } {
      const entries = new Map<string, string>();
      const key = (service: string, account: string): string =>
        `${service}::${account}`;
      return {
        entries,
        getPassword: vi.fn(
          async (service: string, account: string) =>
            entries.get(key(service, account)) ?? null
        ),
        setPassword: vi.fn(
          async (service: string, account: string, password: string) => {
            entries.set(key(service, account), password);
          }
        ),
        deletePassword: vi.fn(async (service: string, account: string) =>
          entries.delete(key(service, account))
        ),
      };
    }

    /**
     * Seed the minimal connected gmail Integration entity that
     * GmailOAuthService reads (`client_id`, `status`) — NOT a mirror of the
     * production `createIntegrationEntity` + callback shape — plus its
     * keychain credentials, then build a REAL GmailService over them.
     */
    async function seedConnectedGmail(consentService: ConsentService) {
      const integration = await entityService.createEntity('Integration', {
        integration_type: 'gmail',
        provider: 'gmail',
        client_id: 'test-client-id',
        redirect_uri: 'http://127.0.0.1:54321/callback',
        status: 'connected',
        email: 'owner@example.com',
      });
      expect(integration.success).toBe(true);
      const integrationId = integration.data!.id;

      const keychain = makeKeychain();
      await keychain.setPassword(
        GMAIL_TOKEN_SERVICE,
        integrationId,
        JSON.stringify({
          access_token: 'ya29.stored-access-token',
          refresh_token: '1//stored-refresh-token',
          token_type: 'Bearer',
          expires_in: 3600,
          expires_at: new Date(Date.now() + 3600 * 1000),
          scope: 'https://www.googleapis.com/auth/gmail.metadata',
        })
      );
      await keychain.setPassword(
        GMAIL_CLIENT_SECRET_SERVICE,
        integrationId,
        'test-client-secret'
      );
      keychain.getPassword.mockClear();
      keychain.setPassword.mockClear();

      const gmailService = new GmailService(
        entityService as any,
        settingsService,
        keychain,
        createGmailConsentGate({
          consentService,
          settingsService: settingsService as any,
        })
      );
      return { integrationId, keychain, gmailService };
    }

    function stubGoogleTokenEndpoint(): ReturnType<typeof vi.fn> {
      let n = 0;
      const fetchMock = vi.fn(async () => {
        n += 1;
        return {
          ok: true,
          json: async () => ({
            access_token: `ya29.refreshed-${n}`,
            expires_in: 3600,
            token_type: 'Bearer',
          }),
          text: async () => '',
        };
      });
      vi.stubGlobal('fetch', fetchMock);
      return fetchMock;
    }

    function readIntegrationRow(id: string): {
      is_current: number;
      properties: string;
    } {
      return db
        .prepare(`SELECT is_current, properties FROM entities WHERE id = ?`)
        .get(id) as { is_current: number; properties: string };
    }

    it('AC5: grant → revoke → re-grant clears the revocation stamp via getConsent', async () => {
      const consentService = makeConsentService();
      await consentService.grantConsent('gmail', ['read_emails']);
      await consentService.revokeConsent('gmail');
      await consentService.grantConsent('gmail', ['read_emails']);

      const after = await consentService.getConsent('gmail');
      expect(after.success).toBe(true);
      expect(after.data).toMatchObject({
        granted: true,
        revoked_at: null,
      });
    });

    it('FR22: revoke leaves the gmail Integration row and keychain credential untouched', async () => {
      const consentService = makeConsentService();
      const { integrationId, keychain } =
        await seedConnectedGmail(consentService);
      await consentService.grantConsent('gmail', ['read_emails']);

      const rowBefore = readIntegrationRow(integrationId);
      const keychainBefore = new Map(keychain.entries);

      const revoked = await consentService.revokeConsent('gmail');
      expect(revoked.success).toBe(true);

      const rowAfter = readIntegrationRow(integrationId);
      expect(rowAfter.is_current).toBe(1);
      expect(rowAfter.is_current).toBe(rowBefore.is_current);
      expect(rowAfter.properties).toBe(rowBefore.properties);
      expect(JSON.parse(rowAfter.properties)).toMatchObject({
        status: 'connected',
      });

      // The Integration-row assertions above are the real negative. The
      // keychain ones below hold by construction today: ConsentService is
      // never handed a SecureStorage. They only bind once a revoke path is
      // wired with SecureStorage — such wiring must pass THIS keychain so
      // they become real.
      expect(keychain.entries).toEqual(keychainBefore);
      expect(
        keychain.entries.get(`${GMAIL_TOKEN_SERVICE}::${integrationId}`)
      ).toBeDefined();
      expect(keychain.deletePassword).not.toHaveBeenCalled();
      expect(keychain.setPassword).not.toHaveBeenCalled();
    });

    it('AC9(c): feature writers must not set activation gmail/mac_contacts granted', async () => {
      const { createConsentEntity } =
        await import('../../../src/plugins/gmail/services/oauth/gmailOAuthEntities');
      const { grantExtensionCaptureConsent } =
        await import('../../../src/plugins/linkedin/extensionCaptureConsent');
      const { createDmaConsentEntity } =
        await import('../../../src/plugins/linkedin/dma/dmaConsent');
      const { GdprConsentService } =
        await import('../../../src/services/kg/settings/gdpr/GdprConsentService');

      await createConsentEntity(entityService as any, ['gmail.readonly']);
      await grantExtensionCaptureConsent(entityService as any);
      await createDmaConsentEntity(entityService as any, {
        grantedScopes: ['r_dma_portability_3rd_party'],
      });

      // LinkedInService / OpikService private writers delegate to these
      // exported builders — the test writes exactly what production writes.
      await entityService.createEntity(
        'Consent',
        buildLinkedInConsentProperties(['openid'])
      );
      await entityService.createEntity('Consent', buildOpikConsentProperties());

      const gdpr = new GdprConsentService(dbService, {
        entityService: entityService as any,
      });
      await gdpr.recordConsent({
        consent_type: 'essential_functionality',
        granted: true,
        purpose: 'Enable core application functionality',
        user_id: 'user-ac9c',
      });

      const gmail = await makeConsentService().getConsent('gmail');
      const mac = await makeConsentService().getConsent('mac_contacts');
      expect(gmail.data?.granted).toBe(false);
      expect(mac.data?.granted).toBe(false);
    });

    it('AC10 Gmail: revoke refuses getValidAccessToken/refreshTokens; re-grant resumes without OAuth', async () => {
      await seal();
      const consentService = makeConsentService();
      const { integrationId, keychain, gmailService } =
        await seedConnectedGmail(consentService);
      const fetchMock = stubGoogleTokenEndpoint();
      const tokenKey = `${GMAIL_TOKEN_SERVICE}::${integrationId}`;
      const storedAccessToken = (): string =>
        JSON.parse(keychain.entries.get(tokenKey)!).access_token;

      // Granted — valid stored token handed out without a network call; an
      // explicit refresh POSTs once and persists the new token.
      await consentService.grantConsent('gmail', ['read_emails']);
      await expect(
        gmailService.getValidAccessToken(integrationId)
      ).resolves.toEqual({ success: true, data: 'ya29.stored-access-token' });
      expect(fetchMock).not.toHaveBeenCalled();

      const refreshed = await gmailService.refreshTokens(integrationId);
      expect(refreshed.success).toBe(true);
      expect(refreshed.data!.access_token).toBe('ya29.refreshed-1');
      expect(refreshed.data!.refresh_token).toBe('1//stored-refresh-token');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        'https://oauth2.googleapis.com/token',
        expect.objectContaining({ method: 'POST' })
      );
      const refreshBody = new URLSearchParams(
        (fetchMock.mock.calls[0] as unknown as [string, { body: string }])[1]
          .body
      );
      expect(Object.fromEntries(refreshBody)).toEqual({
        refresh_token: '1//stored-refresh-token',
        client_id: 'test-client-id',
        client_secret: 'test-client-secret',
        grant_type: 'refresh_token',
      });
      expect(storedAccessToken()).toBe('ya29.refreshed-1');

      // Revoked — both refuse at the gate: no fetch, no keychain read/write.
      await consentService.revokeConsent('gmail');
      fetchMock.mockClear();
      keychain.getPassword.mockClear();
      keychain.setPassword.mockClear();
      const keychainAtRevoke = new Map(keychain.entries);

      await expect(
        gmailService.getValidAccessToken(integrationId)
      ).resolves.toMatchObject({ success: false, code: 'CONSENT_REQUIRED' });
      await expect(
        gmailService.refreshTokens(integrationId)
      ).resolves.toMatchObject({ success: false, code: 'CONSENT_REQUIRED' });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(keychain.getPassword).not.toHaveBeenCalled();
      expect(keychain.setPassword).not.toHaveBeenCalled();
      expect(keychain.deletePassword).not.toHaveBeenCalled();
      expect(keychain.entries).toEqual(keychainAtRevoke);

      // Re-granted — resumes from the preserved keychain blob, no OAuth start.
      await consentService.grantConsent('gmail', ['read_emails']);
      await expect(
        gmailService.getValidAccessToken(integrationId)
      ).resolves.toEqual({ success: true, data: 'ya29.refreshed-1' });
      expect(fetchMock).not.toHaveBeenCalled();

      const resumed = await gmailService.refreshTokens(integrationId);
      expect(resumed.success).toBe(true);
      expect(resumed.data!.access_token).toBe('ya29.refreshed-2');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(storedAccessToken()).toBe('ya29.refreshed-2');
    });

    it('AC10 Mac: revoke refuses syncFromApple; re-grant resumes with seal present', async () => {
      await seal();
      const consentService = makeConsentService();
      await consentService.grantConsent('mac_contacts');

      bridgeMocks.list.mockClear();
      await expect(syncService.syncFromApple({})).resolves.toMatchObject({
        success: true,
      });
      expect(bridgeMocks.list).toHaveBeenCalled();

      await consentService.revokeConsent('mac_contacts');
      bridgeMocks.list.mockClear();
      const refused = await syncService.syncFromApple({});
      expect(refused.success).toBe(false);
      expect(refused.code).toBe('CONSENT_REQUIRED');
      expect(bridgeMocks.list).not.toHaveBeenCalled();

      await consentService.grantConsent('mac_contacts');
      bridgeMocks.list.mockClear();
      await expect(syncService.syncFromApple({})).resolves.toMatchObject({
        success: true,
      });
      expect(bridgeMocks.list).toHaveBeenCalled();
    });

    it('AC10 retention: Contact rows survive revoke with unchanged properties', async () => {
      const seeded = await entityService.createEntity('Contact', {
        first_name: 'Retain',
        last_name: 'Me',
        email: 'retain@example.com',
      });
      expect(seeded.success).toBe(true);
      const contactId = seeded.data!.id;
      const before = db
        .prepare(`SELECT is_current, properties FROM entities WHERE id = ?`)
        .get(contactId) as { is_current: number; properties: string };

      const consentService = makeConsentService();
      await consentService.grantConsent('gmail', ['read_emails']);
      await consentService.revokeConsent('gmail');

      const after = db
        .prepare(`SELECT is_current, properties FROM entities WHERE id = ?`)
        .get(contactId) as { is_current: number; properties: string };

      expect(after.is_current).toBe(1);
      expect(after.properties).toBe(before.properties);

      const stillCurrent = db
        .prepare(
          `SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact' AND is_current = 1 AND id = ?`
        )
        .get(contactId) as { n: number };
      expect(stillCurrent.n).toBe(1);
    });
  });

  // ==================== Story 62.6 AC5 ==================================
  // Preferred form (i): real ConsentService revoke → getConsent derivation
  // input, paired with renderer mapping in consentBlocked.test.ts.

  describe('Story 62.6 AC5 — Apple consentBlocked derivation input', () => {
    it('revoked mac_contacts yields granted:false with revoked_at stamped', async () => {
      const consentService = makeConsentService();
      await consentService.grantConsent('mac_contacts');
      await consentService.revokeConsent('mac_contacts');

      const after = await makeConsentService().getConsent('mac_contacts');
      expect(after.success).toBe(true);
      expect(after.data!.granted).toBe(false);
      expect(after.data!.revoked_at).toBeTruthy();

      // Absence (never granted) must NOT look like an explicit revocation.
      const absent = await makeConsentService().getConsent('gmail');
      expect(absent.data!.granted).toBe(false);
      expect(absent.data!.revoked_at).toBeNull();
    });
  });
});
