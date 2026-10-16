// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * A Consent row whose `properties` is not JSON at all must not take every
 * other integration down with it.
 *
 * Consent lookups filter on `json_extract(properties, '$.integration_type')`,
 * and SQLite's JSON functions RAISE on malformed input, so one such row made
 * every Consent query throw: all integrations read as unreadable, Allow and
 * Revoke failed, and the startup backfill never sealed. EntityQueryBuilder
 * now treats a malformed row as matching no property filter. The decision
 * (2026-10-16) was to skip the row: that integration reads as absent, which
 * fails closed (consent required), and a user grant writes a fresh record.
 *
 * Runs against real SQLite through the real EntityServiceFacade stack; the
 * corruption is raw SQL, the way an older build or a manual edit would leave
 * it, because the service write paths only store valid JSON.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';

import { ConsentService } from '../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';
import {
  createEntityServiceFacade,
  createTransactionEnabledDatabaseWrapper,
} from '../../helpers/facade-factory';
import { KG_SCHEMA } from '../../setup/testSchema';

describe('A Consent row with malformed properties JSON', () => {
  let db: Database.Database;
  let consentService: ConsentService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    const dbService = createTransactionEnabledDatabaseWrapper(db);
    const entityService = createEntityServiceFacade(db, dbService);
    await entityService.initialize();

    const auditLogService = new AuditLogService(
      dbService,
      entityService as never
    );
    consentService = new ConsentService(
      dbService,
      entityService as never,
      auditLogService
    );

    expect((await consentService.grantConsent('gmail')).success).toBe(true);
    expect((await consentService.grantConsent('mac_contacts')).success).toBe(
      true
    );
    const changed = db
      .prepare(
        `UPDATE entities SET properties = 'not json {'
         WHERE type = 'Consent'
           AND json_extract(properties, '$.integration_type') = 'gmail'`
      )
      .run().changes;
    expect(changed).toBe(1);
  });

  afterEach(() => {
    db.close();
  });

  it('leaves the other integrations readable', async () => {
    const mac = await consentService.getConsent('mac_contacts');

    expect(mac.success).toBe(true);
    expect(mac.data).toMatchObject({
      integration_type: 'mac_contacts',
      granted: true,
    });
  });

  it('reads the corrupt integration as absent, so it fails closed', async () => {
    const gmail = await consentService.getConsent('gmail');

    expect(gmail.success).toBe(true);
    expect(gmail.data).toMatchObject({
      integration_type: 'gmail',
      granted: false,
      granted_at: null,
    });

    const list = await consentService.getAllConsents();
    expect(list.success).toBe(true);
    expect(
      list.data!.find((row) => row.integration_type === 'gmail')
    ).toMatchObject({ granted: false });
    expect(
      list.data!.find((row) => row.integration_type === 'mac_contacts')
    ).toMatchObject({ granted: true });
  });

  it('a user grant writes a fresh, readable record', async () => {
    const grant = await consentService.grantConsent('gmail');

    expect(grant.success).toBe(true);
    const read = await consentService.getConsent('gmail');
    expect(read.success).toBe(true);
    expect(read.data).toMatchObject({
      integration_type: 'gmail',
      granted: true,
      revoked_at: null,
    });
  });
});
