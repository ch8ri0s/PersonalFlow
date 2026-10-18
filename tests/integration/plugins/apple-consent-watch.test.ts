// @vitest-environment node
// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * DW-260 / DW-262 -- the Apple change-history watch follows a mac_contacts
 * grant or revoke within the session.
 *
 * The plugin has no consent event of its own. The design rests on one claim:
 * a `ConsentService` write reaches a plugin through `ctx.onEntityChange`,
 * because the decision is stored as a KG Consent entity through the host
 * EntityService. This pins that claim over real SQLite and the real stack
 * (EntityServiceFacade -> PluginContextFactory fan-out -> ConsentService ->
 * appleConsentGate). Only the native bridge is a double.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Mock } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';

import { ConsentService } from '../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';
import { CONSENT_BACKFILL_SEAL_KEY } from '../../../src/services/kg/privacy/consentInterlock';
import { SettingsService } from '../../../src/services/kg/SettingsService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { createPluginContext } from '../../../src/plugins/core/PluginContextFactory';
import {
  evaluateMacContactsConsent,
  readConsentSeal,
} from '../../../src/plugins/apple-contacts/services/appleConsentGate';
import {
  AppleChangeWatch,
  subscribeMacContactsConsentChanges,
} from '../../../src/plugins/apple-contacts/sync/AppleChangeWatch';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
} from '../../helpers/facade-factory';
import { KG_SCHEMA } from '../../setup/testSchema';

describe('Apple change watch follows mac_contacts consent (DW-260/DW-262)', () => {
  const originalPlatform = process.platform;
  let db: Database.Database;
  let consentService: ConsentService;
  let unsubscribe: () => void;
  let bridge: {
    enable: Mock<() => Promise<void>>;
    stopWatching: Mock<() => Promise<void>>;
  };
  let watch: AppleChangeWatch;
  let reconciles: Array<Promise<string>>;

  beforeEach(async () => {
    Object.defineProperty(process, 'platform', {
      value: 'darwin',
      writable: true,
      configurable: true,
    });
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    const baseWrapper = createDatabaseWrapper(db);
    const dbService = {
      ...baseWrapper,
      prepare: (sql: string) => db.prepare(sql),
      beginTransaction: baseWrapper.beginTransaction,
      commitTransaction: baseWrapper.commit,
      rollbackTransaction: baseWrapper.rollback,
    };
    const entityService = createEntityServiceFacade(db);
    await entityService.initialize();
    const settingsService = new SettingsService(dbService, entityService);
    await settingsService.initialize();
    // Sealed store: an ABSENT record refuses, so only a grant allows.
    const sealed = await settingsService.setSetting({
      key: CONSENT_BACKFILL_SEAL_KEY,
      value: true,
      category: 'privacy',
    });
    expect(sealed.success).toBe(true);
    consentService = new ConsentService(
      dbService,
      entityService as any,
      new AuditLogService(dbService, entityService as any)
    );

    const ctx = createPluginContext('apple-contacts', {
      entityService: entityService as any,
      relationshipService: {} as any,
      searchService: {} as any,
      settingsService,
      transactionManager: new TransactionManager(dbService),
    });

    bridge = {
      enable: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
      stopWatching: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
    };
    watch = new AppleChangeWatch({
      bridge,
      checkMacContactsConsent: () =>
        evaluateMacContactsConsent(consentService, () =>
          readConsentSeal(settingsService)
        ),
      getPermissionStatus: async () => ({
        success: true,
        data: { status: 'authorized' },
      }),
    });
    reconciles = [];
    unsubscribe = subscribeMacContactsConsentChanges(
      ctx.onEntityChange,
      () => reconciles.push(watch.reconcile()),
      10
    );
  });

  afterEach(() => {
    unsubscribe();
    db.close();
    Object.defineProperty(process, 'platform', {
      value: originalPlatform,
      writable: true,
      configurable: true,
    });
  });

  async function settled(count: number): Promise<string> {
    await vi.waitFor(() => expect(reconciles).toHaveLength(count));
    return reconciles[count - 1];
  }

  it('a grant starts the watch, a revoke stops it, and a re-grant restarts it', async () => {
    expect((await consentService.grantConsent('mac_contacts')).success).toBe(
      true
    );
    expect(await settled(1)).toBe('allow');
    expect(bridge.enable).toHaveBeenCalledTimes(1);
    expect(watch.isRunning()).toBe(true);

    expect((await consentService.revokeConsent('mac_contacts')).success).toBe(
      true
    );
    // The re-read sees the COMMITTED revoke, not a pre-write state.
    expect(await settled(2)).toBe('CONSENT_REQUIRED');
    expect(bridge.stopWatching).toHaveBeenCalledTimes(1);
    expect(watch.isRunning()).toBe(false);

    await consentService.grantConsent('mac_contacts');
    expect(await settled(3)).toBe('allow');
    expect(bridge.enable).toHaveBeenCalledTimes(2);
  });

  it('a decision for another integration does not touch the watch', async () => {
    await consentService.grantConsent('gmail');
    await consentService.revokeConsent('gmail');
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(reconciles).toHaveLength(0);
    expect(bridge.enable).not.toHaveBeenCalled();
  });
});
