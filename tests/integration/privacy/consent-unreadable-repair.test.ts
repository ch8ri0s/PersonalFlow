// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Epic 62 retro, action item 23 — an unreadable Consent row is repaired by a
 * user grant or revoke, and only by those.
 *
 * `getConsent` fails a stored row whose `granted` is not a boolean, and
 * `getAllConsents` lists that integration flagged `unreadable`, so Settings
 * offers both Revoke and Review-and-allow on it. This suite proves, against
 * real SQLite through the real EntityServiceFacade stack, that either action
 * rewrites `granted` as a boolean and makes the next read succeed. The unit
 * suite's fake store merges properties with `Object.assign`, which cannot
 * show that the real update path overwrites the corrupt value.
 *
 * The corruption is written with raw SQL, the way an older build or a manual
 * edit would leave it, because the service write paths only ever store a
 * boolean.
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

/** SQL `properties` rewrites that leave `granted` unreadable. */
const CORRUPTIONS: Array<[label: string, sql: string]> = [
  ['a string', `json_set(properties, '$.granted', 'true')`],
  ['a number', `json_set(properties, '$.granted', 1)`],
  ['absent', `json_remove(properties, '$.granted')`],
];

describe('An unreadable Consent row is repaired by a user grant or revoke (Epic 62 retro #23)', () => {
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
  });

  afterEach(() => {
    db.close();
  });

  /** Grant `gmail`, then corrupt its stored `granted` in place. */
  async function seedCorruptGmailRow(corruption: string): Promise<void> {
    const granted = await consentService.grantConsent('gmail');
    expect(granted.success).toBe(true);
    const changed = db
      .prepare(
        `UPDATE entities SET properties = ${corruption}
         WHERE type = 'Consent' AND json_extract(properties, '$.integration_type') = 'gmail'`
      )
      .run().changes;
    expect(changed).toBe(1);
  }

  async function expectUnreadable(): Promise<void> {
    const read = await consentService.getConsent('gmail');
    expect(read.success).toBe(false);
    expect(read.error).toContain('gmail');

    const list = await consentService.getAllConsents();
    expect(list.success).toBe(true);
    expect(list.data).toHaveLength(7);
    expect(
      list.data!.find((row) => row.integration_type === 'gmail')
    ).toMatchObject({ granted: false, unreadable: true });
  }

  /** Every listed row is readable: no integration carries the marker. */
  async function expectListReadable(): Promise<void> {
    const list = await consentService.getAllConsents();
    expect(list.success).toBe(true);
    expect(list.data!.some((row) => row.unreadable === true)).toBe(false);
  }

  it.each(CORRUPTIONS)(
    'a user grant over a row whose granted is %s makes getConsent readable and granted',
    async (_label, corruption) => {
      await seedCorruptGmailRow(corruption);
      await expectUnreadable();

      const grant = await consentService.grantConsent('gmail');

      expect(grant.success).toBe(true);
      const read = await consentService.getConsent('gmail');
      expect(read.success).toBe(true);
      expect(read.data).toMatchObject({
        integration_type: 'gmail',
        granted: true,
        revoked_at: null,
        source: 'user_granted',
      });
      await expectListReadable();
    }
  );

  it.each(CORRUPTIONS)(
    'a revoke over a row whose granted is %s makes getConsent readable and revoked with a stamp',
    async (_label, corruption) => {
      await seedCorruptGmailRow(corruption);
      await expectUnreadable();

      const revoke = await consentService.revokeConsent('gmail');

      expect(revoke.success).toBe(true);
      const read = await consentService.getConsent('gmail');
      expect(read.success).toBe(true);
      expect(read.data).toMatchObject({
        integration_type: 'gmail',
        granted: false,
        scopes: [],
      });
      expect(read.data!.revoked_at).toEqual(expect.any(String));
      await expectListReadable();
    }
  );

  it('the grandfather backfill path does NOT repair a corrupt row', async () => {
    // `writeGrant`'s grandfather branch stays lenient so one bad row cannot
    // block the seal; it must also leave the row untouched, so the only
    // repair is a decision the user makes.
    await seedCorruptGmailRow(CORRUPTIONS[0][1]);

    const grandfather = await consentService.grantConsent(
      'gmail',
      undefined,
      'grandfathered'
    );

    expect(grandfather.success).toBe(true);
    await expectUnreadable();
  });
});
