// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-336 — a contact approval's best-effort steps are all-or-nothing.
 *
 * `linkEmail` (Email + `has_email`) and `linkCompany` (Company if none
 * matched + `works_at`) each run in a SAVEPOINT nested in the approval
 * transaction, on real SQLite. When the relation write throws or returns
 * `success: false`, the step rolls back: no Email / Company entity is left,
 * no `entity_created` audit row names it, its graph change is never
 * delivered, and the approval itself still succeeds. The transaction depth is
 * balanced afterwards (the connection is not left inside a transaction).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import {
  createRecordingGraphChangePort,
  withAfterCommitDelivery,
  type GraphChangePort,
  type RecordingGraphChangePort,
} from '../../../src/services/kg/graphChange';
import { SuggestionApprovalService } from '../../../src/services/kg/workflows/SuggestionApprovalService';
import { EntityEmbeddingService } from '../../../src/services/kg/EntityEmbeddingService';
import type { EntityEventPayload } from '../../../src/services/kg/EntityService.types';
import { up as baseSuggestionsUp } from '../../../src/database/migrations/20260210000000-add-ai-suggestions-tables';
import { up as widenJobChangeUp } from '../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';
import { up as widenAgentKindsUp } from '../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';

type FailMode = 'throws' | 'returns-failure';

describe('suggestion approval best-effort steps are all-or-nothing (DW-336)', () => {
  let env: KGTestEnvironment;
  let recording: RecordingGraphChangePort;
  let port: GraphChangePort;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    recording = createRecordingGraphChangePort();
    port = withAfterCommitDelivery(recording);
    env = await setupKGTestEnvironment({ graphChangePort: port });
    const raw = env.db as unknown as BetterSqlite3Ciphers.Database;
    await baseSuggestionsUp(raw);
    widenJobChangeUp(raw);
    widenAgentKindsUp(raw);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  /** The real relationship service, except `failing` relations fail. */
  function relationshipServiceFailing(failing: string, mode: FailMode) {
    return {
      createRelation: vi.fn(async (opts: { type: string }) => {
        if (opts.type === failing) {
          if (mode === 'throws')
            throw new Error(`Simulated ${failing} failure`);
          return { success: false, error: `Simulated ${failing} failure` };
        }
        return env.relationshipService.createRelation(opts as never);
      }),
    };
  }

  function service(relationshipService: unknown): SuggestionApprovalService {
    return new SuggestionApprovalService(env.dbService, {
      entityService: env.entityService as never,
      relationshipService: relationshipService as never,
      graphChangePort: port,
    });
  }

  function insertSuggestion(id: string, payload: Record<string, unknown>) {
    env.db
      .prepare(
        `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, source_context)
         VALUES (?, 'contact', ?, 0.8, 'gmail_scan')`
      )
      .run(id, JSON.stringify(payload));
  }

  /** Rows of a type, current or not: a rolled-back row is gone entirely. */
  function allEntities(type: string): Array<{ id: string }> {
    return env.db
      .prepare(`SELECT id FROM entities WHERE type = ?`)
      .all(type) as Array<{ id: string }>;
  }

  function relationCount(type: string): number {
    return (
      env.db
        .prepare(`SELECT COUNT(*) AS n FROM relations WHERE relation_type = ?`)
        .get(type) as { n: number }
    ).n;
  }

  function createdAuditEntityIds(suggestionId: string): string[] {
    return (
      env.db
        .prepare(
          `SELECT entity_id FROM ai_suggestion_audit
            WHERE suggestion_id = ? AND action = 'entity_created'`
        )
        .all(suggestionId) as Array<{ entity_id: string }>
    ).map((r) => r.entity_id);
  }

  function announced(entityType: string): string[] {
    return recording.changes
      .filter((c) => c.entity_type === entityType)
      .flatMap((c) => c.entity_ids);
  }

  function status(id: string): string {
    return (
      env.db
        .prepare(`SELECT status FROM ai_suggestions WHERE id = ?`)
        .get(id) as {
        status: string;
      }
    ).status;
  }

  describe.each<FailMode>(['throws', 'returns-failure'])(
    'when the relation write %s',
    (mode) => {
      it('has_email: approval succeeds and no Email entity, audit row or announcement is left', async () => {
        insertSuggestion('s-email', {
          first_name: 'Ada',
          last_name: 'Lovelace',
          email: 'ada@analytical.test',
          company: { company_name: 'Analytical Engines' },
        });

        const result = await service(
          relationshipServiceFailing('has_email', mode)
        ).approveSuggestion('s-email', 'user-1');

        expect(result.error).toBeUndefined();
        expect(result.success).toBe(true);
        expect(result.data!.emailEntity).toBeUndefined();
        expect(result.data!.emailRelation).toBeUndefined();
        expect(status('s-email')).toBe('approved');
        expect(env.db.inTransaction).toBe(false);

        expect(allEntities('Email')).toEqual([]);
        expect(relationCount('has_email')).toBe(0);
        expect(announced('Email')).toEqual([]);

        // The other step is untouched: Company + works_at landed.
        const contactId = result.data!.entity!.id;
        const companyId = result.data!.companyEntity!.id;
        expect(relationCount('works_at')).toBe(1);
        expect(announced('Company')).toContain(companyId);
        const audited = createdAuditEntityIds('s-email');
        expect(audited).toEqual(
          expect.arrayContaining([
            contactId,
            companyId,
            result.data!.relation!.id,
          ])
        );
        // Nothing the audit names is missing from the database.
        for (const id of audited) {
          const exists = env.db
            .prepare(
              `SELECT 1 FROM entities WHERE id = ? UNION ALL
               SELECT 1 FROM relations WHERE id = ? UNION ALL
               SELECT 1 FROM observations WHERE id = ?`
            )
            .get(id, id, id);
          expect(exists).toBeDefined();
        }
      });

      it('works_at: approval succeeds and no created Company entity, audit row or announcement is left', async () => {
        insertSuggestion('s-company', {
          first_name: 'Grace',
          last_name: 'Hopper',
          email: 'grace@navy.test',
          company: { company_name: 'Navy Labs', domain: 'navy.test' },
        });

        const result = await service(
          relationshipServiceFailing('works_at', mode)
        ).approveSuggestion('s-company', 'user-1');

        expect(result.success).toBe(true);
        expect(result.data!.companyEntity).toBeUndefined();
        expect(result.data!.relation).toBeUndefined();
        expect(status('s-company')).toBe('approved');
        expect(env.db.inTransaction).toBe(false);

        expect(allEntities('Company')).toEqual([]);
        expect(relationCount('works_at')).toBe(0);
        expect(announced('Company')).toEqual([]);

        // The email step committed.
        expect(allEntities('Email')).toHaveLength(1);
        expect(relationCount('has_email')).toBe(1);
        const audited = createdAuditEntityIds('s-company');
        expect(audited).toContain(result.data!.emailEntity!.id);
        expect(audited).not.toContain(undefined);
      });
    }
  );

  it('a matched company whose works_at fails leaves no rows and keeps the company', async () => {
    const company = await env.entityService.createEntity('Company', {
      name: 'Existing Co',
    });
    const companyId = company.data!.id;
    recording.clear();
    insertSuggestion('s-matched', {
      first_name: 'Alan',
      last_name: 'Turing',
      company: { company_name: 'Existing Co', matched_company_id: companyId },
    });
    const relationsBefore = relationCount('works_at');

    const result = await service(
      relationshipServiceFailing('works_at', 'returns-failure')
    ).approveSuggestion('s-matched', 'user-1');

    expect(result.success).toBe(true);
    expect(result.data!.relation).toBeUndefined();
    expect(env.db.inTransaction).toBe(false);
    expect(allEntities('Company').map((r) => r.id)).toEqual([companyId]);
    expect(relationCount('works_at')).toBe(relationsBefore);
    expect(createdAuditEntityIds('s-matched')).toEqual([
      result.data!.entity!.id,
    ]);
  });

  it('happy path is unchanged: Email, Company and both relations land and are announced', async () => {
    insertSuggestion('s-happy', {
      first_name: 'Katherine',
      last_name: 'Johnson',
      email: 'kj@nasa.test',
      company: { company_name: 'NASA', domain: 'nasa.test' },
    });

    const result = await service(env.relationshipService).approveSuggestion(
      's-happy',
      'user-1'
    );

    expect(result.success).toBe(true);
    const data = result.data!;
    expect(data.emailEntity).toBeDefined();
    expect(data.emailRelation).toBeDefined();
    expect(data.companyEntity).toBeDefined();
    expect(data.relation).toBeDefined();
    expect(env.db.inTransaction).toBe(false);
    expect(relationCount('has_email')).toBe(1);
    expect(relationCount('works_at')).toBe(1);
    expect(announced('Email')).toContain(data.emailEntity!.id);
    expect(announced('Company')).toContain(data.companyEntity!.id);
    expect(createdAuditEntityIds('s-happy')).toEqual(
      expect.arrayContaining([
        data.entity!.id,
        data.emailEntity!.id,
        data.emailRelation!.id,
        data.companyEntity!.id,
        data.relation!.id,
      ])
    );
  });
  describe('entity events follow the step (DW-365)', () => {
    it('a rolled-back email step: no created subscriber sees the Email, and no embedding is queued for it', async () => {
      const createdIds: string[] = [];
      env.entityService.onEntityEvent('created', (p: EntityEventPayload) => {
        createdIds.push(p.entity.id);
      });
      // An available embedding service (provider + vector store present);
      // queueing is spied so nothing is generated.
      const embeddings = new EntityEmbeddingService(
        env.dbService,
        {} as never,
        {} as never
      );
      const queued: string[] = [];
      vi.spyOn(embeddings, 'updateEmbeddingStatus').mockResolvedValue();
      vi.spyOn(embeddings, 'queueEmbeddingGeneration').mockImplementation(
        async (entity) => {
          queued.push(entity.id);
        }
      );
      embeddings.registerEntityEventListeners(env.entityService);
      insertSuggestion('s-events', {
        first_name: 'Ada',
        last_name: 'Lovelace',
        email: 'ada@analytical.test',
        company: { company_name: 'Analytical Engines' },
      });

      const result = await service(
        relationshipServiceFailing('has_email', 'throws')
      ).approveSuggestion('s-events', 'user-1');

      expect(result.success).toBe(true);
      const contactId = result.data!.entity!.id;
      const companyId = result.data!.companyEntity!.id;
      // Positive control: the committed Contact and Company are queued.
      await vi.waitFor(() =>
        expect(queued).toEqual(expect.arrayContaining([contactId, companyId]))
      );
      // The Email the step created was rolled back with it: only the
      // committed Contact and Company reached the subscribers.
      expect(allEntities('Email')).toEqual([]);
      expect([...createdIds].sort()).toEqual([contactId, companyId].sort());
      expect([...queued].sort()).toEqual([contactId, companyId].sort());
    });
  });
});
