// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 80.2 (AD-28) — the write paths whose handler broadcasts were removed
 * still announce themselves, because every one of them writes through the
 * entity and relationship facades that now emit through the GraphChangePort.
 *
 * Real SQLite, real workflow services, a recording port wrapped for
 * after-commit delivery (as the Electron composition wraps it). Each case
 * asserts the entity types the renderer listens to (contact, company, tag)
 * with the operations the removed handler broadcasts used.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './kg/helpers/kg-test-setup';
import {
  createRecordingGraphChangePort,
  withAfterCommitDelivery,
  type GraphChange,
  type RecordingGraphChangePort,
} from '../../src/services/kg/graphChange';
import { TagNormalizationService } from '../../src/services/kg/workflows/TagNormalizationService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';

/** Ids announced for (entity_type, operation), across all changes. */
function idsFor(
  changes: GraphChange[],
  entity_type: string,
  operation: GraphChange['operation']
): string[] {
  return changes
    .filter((c) => c.entity_type === entity_type && c.operation === operation)
    .flatMap((c) => c.entity_ids);
}

describe('entity/relationship writes announce themselves (Story 80.2)', () => {
  let env: KGTestEnvironment;
  let recording: RecordingGraphChangePort;

  beforeEach(async () => {
    recording = createRecordingGraphChangePort();
    env = await setupKGTestEnvironment({
      graphChangePort: withAfterCommitDelivery(recording),
    });
  });

  afterEach(async () => {
    await teardownKGTestEnvironment(env);
  });

  it('kg:workflow:createContact path — the new contact is announced as created', async () => {
    const result = await env.contactWorkflowService.createContact({
      contact_data: {
        first_name: 'Sarah',
        last_name: 'Connor',
        company: 'Skynet',
      },
      create_relations: true,
    });

    expect(result.success).toBe(true);
    const contactId = result.data!.contact!.id;
    expect(idsFor(recording.changes, 'Contact', 'created')).toContain(
      contactId
    );
  });

  it('kg:workflow:updateContact path — the edited contact is announced as updated', async () => {
    const created = await env.contactWorkflowService.createContact({
      contact_data: { first_name: 'Kyle', last_name: 'Reese' },
      create_relations: true,
    });
    const contactId = created.data!.contact!.id;
    recording.clear();

    // The IPC schema defaults contact_data to {} — an email-only edit.
    const result = await env.contactWorkflowService.updateContact(contactId, {
      contact_data: {},
      add_emails: [{ address: 'kyle@resistance.org', is_primary: true }],
    });

    expect(result.success).toBe(true);
    expect(idsFor(recording.changes, 'Contact', 'updated')).toContain(
      contactId
    );
  });

  it('a workflow write inside a rolled-back transaction announces nothing', async () => {
    const tm = new TransactionManager(env.dbService);

    await expect(
      tm.withTransaction(async () => {
        await env.entityService.createEntity('Company', { name: 'Cyberdyne' });
        await env.entityService.createEntity('Contact', {
          first_name: 'Miles',
          last_name: 'Dyson',
        });
        throw new Error('roll back');
      })
    ).rejects.toThrow('roll back');

    expect(recording.changes).toEqual([]);
  });

  it('contact:updateTags / bulkUpdateTags path — the tagged contact and the tag are announced', async () => {
    const contact = (
      await env.entityService.createEntity('Contact', {
        first_name: 'Ellen',
        last_name: 'Ripley',
      })
    ).data!;
    recording.clear();

    await env.entityService.updateEntity(contact.id, { tags: ['crew'] });
    await new TagNormalizationService(
      env.dbService,
      env.entityService,
      env.relationshipService
    ).normalizeEntityTags(contact.id);

    expect(idsFor(recording.changes, 'Contact', 'updated')).toContain(
      contact.id
    );
    const tagIds = [
      ...idsFor(recording.changes, 'Tag', 'created'),
      ...idsFor(recording.changes, 'Tag', 'updated'),
    ];
    expect(tagIds.length).toBeGreaterThan(0);
  });

  it('contact:bulkDelete / bulkRestore path — deleted then re-created, per contact', async () => {
    const a = (
      await env.entityService.createEntity('Contact', {
        first_name: 'A',
        last_name: 'One',
      })
    ).data!;
    const b = (
      await env.entityService.createEntity('Contact', {
        first_name: 'B',
        last_name: 'Two',
      })
    ).data!;
    recording.clear();

    const deletedA = await env.entityService.deleteEntity(a.id);
    const deletedB = await env.entityService.deleteEntity(b.id);
    expect(idsFor(recording.changes, 'Contact', 'deleted')).toEqual([
      a.id,
      b.id,
    ]);

    recording.clear();
    await env.entityService.restoreEntity(a.id, deletedA.data!.deletedAt);
    await env.entityService.restoreEntity(b.id, deletedB.data!.deletedAt);
    expect(idsFor(recording.changes, 'Contact', 'created')).toEqual([
      a.id,
      b.id,
    ]);
  });

  it('company:autoTagContacts path — a tagged_with relation announces the contact and the tag', async () => {
    const contact = (
      await env.entityService.createEntity('Contact', {
        first_name: 'Dana',
        last_name: 'Scully',
      })
    ).data!;
    const tag = (
      await env.entityService.createEntity({
        type: 'Tag',
        data: { name: 'FBI' },
      })
    ).data!;
    recording.clear();

    const relation = await env.relationshipService.createRelation({
      from: contact.id,
      to: tag.id,
      type: 'tagged_with',
    });

    expect(relation.success).toBe(true);
    expect(recording.changes).toEqual([
      {
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: [contact.id],
      },
      { entity_type: 'Tag', operation: 'updated', entity_ids: [tag.id] },
    ]);
  });

  it('bulk-import:execute path — every imported contact is announced as created', async () => {
    const result = await env.bulkImportService.bulkImport({
      items: Array.from({ length: 3 }, (_, i) => ({
        entity_type: 'Contact' as const,
        data: { first_name: `Bulk${i}`, last_name: 'Import' },
      })),
      auto_deduplicate: false,
      batch_size: 2,
    });

    expect(result.success).toBe(true);
    const createdIds = result.data!.created.map((e: { id: string }) => e.id);
    expect(createdIds).toHaveLength(3);
    expect(idsFor(recording.changes, 'Contact', 'created').sort()).toEqual(
      [...createdIds].sort()
    );
  });
});
