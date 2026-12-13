// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — vCard import on real SQLite, through the real bulk-import
 * engine and ContactRelationService, with a recording GraphChangePort wrapped
 * for after-commit delivery (as the Electron composition wraps it).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  getAllEntitiesByType,
  getAllRelationsForEntity,
  type KGTestEnvironment,
} from './kg/helpers/kg-test-setup';
import {
  createRecordingGraphChangePort,
  withAfterCommitDelivery,
  type RecordingGraphChangePort,
} from '../../src/services/kg/graphChange';
import { importVCardFiles } from '../../src/services/kg/workflows/vcard/VCardImportService';

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');
const card = (...lines: string[]) =>
  ['BEGIN:VCARD', 'VERSION:3.0', ...lines, 'END:VCARD'].join('\r\n') + '\r\n';

describe('vCard import (real SQLite)', () => {
  let env: KGTestEnvironment;
  let recording: RecordingGraphChangePort;

  beforeEach(async () => {
    recording = createRecordingGraphChangePort();
    env = await setupKGTestEnvironment({
      graphChangePort: withAfterCommitDelivery(recording),
    });
    env.bulkImportService.setContactRelationService(env.contactRelationService);
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  it('two files with the same person make one contact with E.164 phones, announced as created', async () => {
    const report = await importVCardFiles(env.bulkImportService, {
      files: [
        {
          name: 'phone.vcf',
          content_base64: b64(
            card(
              'N:Lovelace;Ada;;;',
              'FN:Ada Lovelace',
              'EMAIL;TYPE=work:ada@example.com',
              'TEL;TYPE=cell:+44 20 7946 0958',
              'ORG:Analytical Engines',
              'ADR;TYPE=home:;;12 St James Square;London;;SW1Y 4JH;UK'
            )
          ),
        },
        {
          name: 'laptop.vcf',
          content_base64: b64(
            card(
              'FN:Ada L.',
              'EMAIL:ADA@example.com',
              'TEL;TYPE=work:+1 (415) 555-0132'
            )
          ),
        },
      ],
      duplicate_handling: 'skip',
    });

    expect(report).toMatchObject({ added: 1, merged: 1, skipped: 0 });
    expect(report.not_imported).toEqual([]);

    const contacts = getAllEntitiesByType(env.db, 'Contact');
    expect(contacts).toHaveLength(1);
    const contact = contacts[0];
    const properties = JSON.parse(contact.properties);
    expect(properties).toMatchObject({
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@example.com',
      company: 'Analytical Engines',
      location: 'London, UK',
      addresses: [
        {
          type: 'home',
          street: '12 St James Square',
          city: 'London',
          postal_code: 'SW1Y 4JH',
          country: 'UK',
        },
      ],
    });

    const phoneIds = getAllRelationsForEntity(env.db, contact.id)
      .filter((r) => r.relation_type === 'has_phone')
      .map((r) => r.to_entity_id);
    const phoneNumbers = getAllEntitiesByType(env.db, 'Phone')
      .filter((p) => phoneIds.includes(p.id))
      .map((p) => JSON.parse(p.properties).number)
      .sort();
    expect(phoneNumbers).toEqual(['+14155550132', '+442079460958']);

    const emailRelations = getAllRelationsForEntity(env.db, contact.id).filter(
      (r) => r.relation_type === 'has_email'
    );
    expect(emailRelations).toHaveLength(1);

    // Matrix row 1: the ORG line becomes a Company the contact works at.
    const companyIds = getAllRelationsForEntity(env.db, contact.id)
      .filter((r) => r.relation_type === 'works_at')
      .map((r) => r.to_entity_id);
    const companyNames = getAllEntitiesByType(env.db, 'Company')
      .filter((c) => companyIds.includes(c.id))
      .map((c) => c.name);
    expect(companyNames).toEqual(['Analytical Engines']);

    const createdContacts = recording.changes
      .filter((c) => c.entity_type === 'Contact' && c.operation === 'created')
      .flatMap((c) => c.entity_ids);
    expect(createdContacts).toContain(contact.id);
  });

  it('skips an existing contact that matches at the auto-merge threshold and leaves it untouched', async () => {
    const existing = (
      await env.entityService.createEntity('Contact', {
        first_name: 'Grace',
        last_name: 'Hopper',
        email: 'grace@navy.example',
        job_title: 'Rear Admiral',
      })
    ).data!;

    const report = await importVCardFiles(env.bulkImportService, {
      files: [
        {
          name: 'grace.vcf',
          content_base64: b64(
            card(
              'N:Hopper;Grace;;;',
              'EMAIL:grace@navy.example',
              'TITLE:Stale title'
            )
          ),
        },
      ],
      duplicate_handling: 'skip',
    });

    expect(report).toMatchObject({ added: 0, merged: 0, skipped: 1 });
    const contacts = getAllEntitiesByType(env.db, 'Contact');
    expect(contacts).toHaveLength(1);
    expect(JSON.parse(contacts[0].properties).job_title).toBe('Rear Admiral');
    expect(contacts[0].id).toBe(existing.id);
  });

  // DW-1132 re-review: the CSV import's strict email rule (the validate
  // step's) must not reach vCard, which has no validate step. These cards
  // imported before that rule and still must, each as a whole contact.
  it('imports cards whose email only the CSV rule would refuse', async () => {
    const emails = [
      'a..b@x.com',
      'ada@x_y.org',
      'dev@localhost',
      'a@b.c',
      'ok@example.org',
    ];
    const report = await importVCardFiles(env.bulkImportService, {
      files: emails.map((email, i) => ({
        name: `card-${i}.vcf`,
        content_base64: b64(
          card(`N:Person${i};Card;;;`, `FN:Card Person${i}`, `EMAIL:${email}`)
        ),
      })),
      duplicate_handling: 'skip',
    });

    expect(report).toMatchObject({ added: 5, merged: 0, skipped: 0 });
    expect(report.not_imported).toEqual([]);
    expect(
      getAllEntitiesByType(env.db, 'Contact')
        .map((c) => JSON.parse(c.properties).email)
        .sort()
    ).toEqual([...emails].sort());
  });
});
