// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 80.3 (AD-28) — workflow writes whose handler broadcasts were removed
 * still announce themselves:
 *
 * - merge / undo-merge write through the entity facade inside the merge
 *   transaction, so the survivor (`updated`) and each duplicate (`deleted`,
 *   then `created` on undo) are announced after COMMIT with the merged
 *   entity's own type, and a rolled-back merge announces nothing;
 * - suggestion approval / dismissal announce `entity_type: 'suggestion'`
 *   from the suggestion repository alongside the entity emissions the
 *   applier's facade writes produce;
 * - chat-style tag creation and tagged_with relations (chatHandlerHelpers)
 *   are announced by the facades.
 *
 * Real SQLite, real services, a recording port wrapped for after-commit
 * delivery as the Electron composition wraps it.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './kg/helpers/kg-test-setup';
import {
  createRecordingGraphChangePort,
  withAfterCommitDelivery,
  type GraphChange,
  type GraphChangePort,
  type RecordingGraphChangePort,
} from '../../src/services/kg/graphChange';
import { SuggestionApprovalService } from '../../src/services/kg/workflows/SuggestionApprovalService';
import {
  createTagRelations,
  resolveTagEntityIds,
  type ChatHelperServices,
} from '../../src/electron/handlers/migrated/chatHandlerHelpers';
import { up as fixAiSuggestionsSchemaUp } from '../../src/database/migrations/20260218100000-fix-ai-suggestions-schema';
import { up as widenJobChangeUp } from '../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';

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

describe('workflow writes announce themselves (Story 80.3)', () => {
  let env: KGTestEnvironment;
  let recording: RecordingGraphChangePort;
  let port: GraphChangePort;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    recording = createRecordingGraphChangePort();
    port = withAfterCommitDelivery(recording);
    env = await setupKGTestEnvironment({ graphChangePort: port });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  async function create(type: string, data: Record<string, unknown>) {
    const result = await env.entityService.createEntity({
      type,
      name: String(data.name ?? `${data.first_name} ${data.last_name}`),
      data,
    } as never);
    if (!result.success || !result.data) {
      throw new Error(`createEntity(${type}) failed: ${String(result.error)}`);
    }
    return result.data.id;
  }

  describe('merge:execute / merge:undo', () => {
    it('a contact merge announces the survivor as updated and the duplicate as deleted', async () => {
      const survivor = await create('Contact', {
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      const duplicate = await create('Contact', {
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      recording.clear();

      const result = await env.entityMergeService.mergeEntities({
        primary_entity_id: survivor,
        duplicate_entity_ids: [duplicate],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(idsFor(recording.changes, 'Contact', 'updated')).toContain(
        survivor
      );
      expect(idsFor(recording.changes, 'Contact', 'deleted')).toEqual([
        duplicate,
      ]);
    });

    it('a company merge uses the merged entity type so the company list refreshes', async () => {
      const survivor = await create('Company', { name: 'Acme' });
      const duplicate = await create('Company', { name: 'Acme Inc' });
      recording.clear();

      const result = await env.entityMergeService.mergeEntities({
        primary_entity_id: survivor,
        duplicate_entity_ids: [duplicate],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(true);
      expect(idsFor(recording.changes, 'Company', 'updated')).toContain(
        survivor
      );
      expect(idsFor(recording.changes, 'Company', 'deleted')).toEqual([
        duplicate,
      ]);
      expect(idsFor(recording.changes, 'Contact', 'deleted')).toEqual([]);
    });

    it('undo announces the restored duplicate as created and the survivor as updated', async () => {
      const survivor = await create('Contact', {
        first_name: 'Grace',
        last_name: 'Hopper',
      });
      const duplicate = await create('Contact', {
        first_name: 'Grace',
        last_name: 'Hopper',
      });
      const merged = await env.entityMergeService.mergeEntities({
        primary_entity_id: survivor,
        duplicate_entity_ids: [duplicate],
        merge_strategy: 'properties',
      });
      expect(merged.success).toBe(true);
      recording.clear();

      const undone = await env.entityMergeService.undoMerge(
        merged.data!.merge_history_id!,
        'user-1'
      );

      expect(undone.success).toBe(true);
      expect(idsFor(recording.changes, 'Contact', 'created')).toEqual([
        duplicate,
      ]);
      expect(idsFor(recording.changes, 'Contact', 'updated')).toContain(
        survivor
      );
    });

    it('undo still announces the survivor when its pre-merge snapshot is missing', async () => {
      const survivor = await create('Contact', {
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      const duplicate = await create('Contact', {
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      const merged = await env.entityMergeService.mergeEntities({
        primary_entity_id: survivor,
        duplicate_entity_ids: [duplicate],
        merge_strategy: 'properties',
      });
      expect(merged.success).toBe(true);
      env.db
        .prepare('DELETE FROM contact_snapshots WHERE entity_id = ?')
        .run(survivor);
      recording.clear();

      const undone = await env.entityMergeService.undoMerge(
        merged.data!.merge_history_id!,
        'user-1'
      );

      expect(undone.success).toBe(true);
      expect(idsFor(recording.changes, 'Contact', 'updated')).toEqual([
        survivor,
      ]);
    });

    it('a merge that rolls back announces nothing', async () => {
      const survivor = await create('Contact', {
        first_name: 'Alan',
        last_name: 'Turing',
      });
      recording.clear();

      // A missing duplicate fails validation inside the merge transaction.
      const result = await env.entityMergeService.mergeEntities({
        primary_entity_id: survivor,
        duplicate_entity_ids: ['does-not-exist'],
        merge_strategy: 'properties',
      });

      expect(result.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });
  });

  describe('suggestion approval / dismissal', () => {
    let service: SuggestionApprovalService;

    beforeEach(() => {
      const migrationDb = env.db as unknown as BetterSqlite3Ciphers.Database;
      fixAiSuggestionsSchemaUp(migrationDb);
      widenJobChangeUp(migrationDb);
      env.db.exec(`
        CREATE TABLE IF NOT EXISTS ai_suggestion_audit (
          id TEXT PRIMARY KEY,
          suggestion_id TEXT NOT NULL,
          action TEXT NOT NULL,
          user_id TEXT,
          entity_id TEXT,
          original_payload TEXT,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS dismissed_email_blocklist (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          reason TEXT NOT NULL DEFAULT 'user_dismissed',
          dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
          dismissed_by TEXT,
          suggestion_id TEXT
        );
      `);
      // The approval wraps its writes in the IDatabaseAccess manual
      // transaction; the harness names those methods commit / rollback.
      env.dbService.commitTransaction = env.dbService.commit;
      env.dbService.rollbackTransaction = env.dbService.rollback;
      service = new SuggestionApprovalService(env.dbService, {
        entityService: env.entityService as never,
        relationshipService: env.relationshipService as never,
        graphChangePort: port,
      });
    });

    const contactSuggestion = (first_name: string) =>
      service.createSuggestion({
        suggestionType: 'contact',
        payload: { first_name, last_name: 'Suggested' },
        confidence: 0.9,
        sourceContext: 'chat',
      });

    it('creating a suggestion announces it as created', async () => {
      const created = await contactSuggestion('Katherine');

      expect(created.success).toBe(true);
      expect(idsFor(recording.changes, 'suggestion', 'created')).toEqual([
        created.data!.id,
      ]);
    });

    it('approving announces the suggestion as updated alongside the created contact', async () => {
      const created = await contactSuggestion('Dorothy');
      recording.clear();

      const approved = await service.approveSuggestion(
        created.data!.id,
        'user-1'
      );

      expect(approved.error).toBeUndefined();
      expect(approved.success).toBe(true);
      expect(idsFor(recording.changes, 'suggestion', 'updated')).toEqual([
        created.data!.id,
      ]);
      expect(idsFor(recording.changes, 'Contact', 'created')).toEqual([
        approved.data!.entity!.id,
      ]);
    });

    it('an approval that rolls back after creating the contact announces nothing', async () => {
      const created = await contactSuggestion('Margaret');
      const suggestionId = created.data!.id;
      // The contact is created, then the status flip finds the suggestion
      // already processed and the approval throws → ROLLBACK.
      const racing = new SuggestionApprovalService(env.dbService, {
        entityService: {
          createEntity: async (
            type: string,
            properties: Record<string, unknown>
          ) => {
            const result = await (env.entityService as any).createEntity(
              type,
              properties
            );
            env.db
              .prepare(
                `UPDATE ai_suggestions SET status = 'approved' WHERE id = ?`
              )
              .run(suggestionId);
            return result;
          },
        },
        graphChangePort: port,
      });
      recording.clear();

      const approved = await racing.approveSuggestion(suggestionId, 'user-1');

      expect(approved.success).toBe(false);
      expect(recording.changes).toEqual([]);
    });

    it('dismissing announces the suggestion as updated and creates nothing', async () => {
      const created = await contactSuggestion('Mary');
      recording.clear();

      const dismissed = await service.dismissSuggestion(
        created.data!.id,
        'user-1'
      );

      expect(dismissed.success).toBe(true);
      expect(recording.changes).toEqual([
        {
          entity_type: 'suggestion',
          operation: 'updated',
          entity_ids: [created.data!.id],
        },
      ]);
    });
  });

  describe('kg:chat:confirm-batch tag writes (chatHandlerHelpers)', () => {
    it('a chat-created tag and its tagged_with relation are announced by the facades', async () => {
      const contact = await create('Contact', {
        first_name: 'Hedy',
        last_name: 'Lamarr',
      });
      recording.clear();
      const services = {
        kgEntityService: env.entityService,
        kgRelationshipService: env.relationshipService,
        noteFileService: null,
        db: env.dbService,
      } as unknown as ChatHelperServices;

      const [tagId] = await resolveTagEntityIds(
        [{ name: 'Inventors', action: 'create-new' }],
        services
      );
      await createTagRelations([contact], [tagId], services);

      expect(idsFor(recording.changes, 'Tag', 'created')).toEqual([tagId]);
      expect(idsFor(recording.changes, 'Contact', 'updated')).toContain(
        contact
      );
    });
  });
});
