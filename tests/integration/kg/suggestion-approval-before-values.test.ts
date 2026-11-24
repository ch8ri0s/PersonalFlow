// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 (AD-23, AD-24) — approval through SuggestionWorkflowService on
 * real SQLite with the shipped suggestion schema (base + 20260713020000 +
 * 20261125000000):
 *
 *  - every created row gets its own `entity_created` audit row (NULL
 *    before_json); every row an opaque engine changed gets `entity_updated`
 *    with the row as it was before
 *  - an agent proposal (`agent:<host_id>`) attributes the rows it writes to the
 *    agent, while `reviewed_by` stays the user
 *  - a kind with no applier throws, writes nothing and stays pending
 *  - changes are delivered after COMMIT, none on rollback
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
import type { SuggestionApprovalDependencies } from '../../../src/services/kg/workflows/suggestionApproval/SuggestionApproval.types';
import { up as baseSuggestionsUp } from '../../../src/database/migrations/20260210000000-add-ai-suggestions-tables';
import { up as widenJobChangeUp } from '../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';
import { up as widenAgentKindsUp } from '../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';

interface AuditRow {
  action: string;
  user_id: string | null;
  entity_id: string | null;
  before_json: string | null;
}

describe('suggestion approval records before-values (Story 77.6)', () => {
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
    env.dbService.commitTransaction = env.dbService.commit;
    env.dbService.rollbackTransaction = env.dbService.rollback;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  function service(
    extra: Partial<SuggestionApprovalDependencies> = {}
  ): SuggestionApprovalService {
    return new SuggestionApprovalService(env.dbService, {
      entityService: env.entityService as never,
      relationshipService: env.relationshipService as never,
      graphChangePort: port,
      ...extra,
    });
  }

  function insertSuggestion(
    id: string,
    type: string,
    payload: Record<string, unknown>,
    source = 'gmail_scan'
  ): void {
    env.db
      .prepare(
        `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, source_context)
         VALUES (?, ?, ?, 0.8, ?)`
      )
      .run(id, type, JSON.stringify(payload), source);
  }

  function approvalRows(id: string): AuditRow[] {
    return env.db
      .prepare(
        `SELECT action, user_id, entity_id, before_json FROM ai_suggestion_audit
         WHERE suggestion_id = ? AND action IN ('entity_created', 'entity_updated')
         ORDER BY rowid`
      )
      .all(id) as AuditRow[];
  }

  function status(id: string): unknown {
    return (
      env.db
        .prepare(`SELECT status FROM ai_suggestions WHERE id = ?`)
        .get(id) as {
        status: string;
      }
    ).status;
  }

  it('records one entity_created row per created row, with no before-value', async () => {
    insertSuggestion('s-contact', 'contact', {
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@analytical.test',
      company: { company_name: 'Analytical Engines' },
    });

    const result = await service().approveSuggestion('s-contact', 'user-1');

    expect(result.error).toBeUndefined();
    const data = result.data!;
    const expectedIds = [
      data.entity!.id,
      data.emailEntity!.id,
      data.emailRelation!.id,
      data.companyEntity!.id,
      data.relation!.id,
    ];
    expect(approvalRows('s-contact')).toEqual(
      expectedIds.map((entity_id) => ({
        action: 'entity_created',
        user_id: 'user-1',
        entity_id,
        before_json: null,
      }))
    );
    expect(status('s-contact')).toBe('approved');
    expect(
      recording.changes.some(
        (c) =>
          c.entity_type === 'suggestion' && c.entity_ids.includes('s-contact')
      )
    ).toBe(true);
  });

  it('attributes an agent proposal to agent:<host_id>; the reviewer stays the user', async () => {
    insertSuggestion(
      's-agent',
      'contact',
      {
        first_name: 'Grace',
        last_name: 'Hopper',
        email: 'grace@navy.test',
        provenance: { host_id: 'claude-desktop', session_id: 'sess-1' },
      },
      'agent:claude-desktop'
    );

    const result = await service().approveSuggestion('s-agent', 'user-1');

    expect(result.error).toBeUndefined();
    const entity = env.db
      .prepare(`SELECT created_by, properties FROM entities WHERE id = ?`)
      .get(result.data!.entity!.id) as {
      created_by: string;
      properties: string;
    };
    expect(entity.created_by).toBe('agent:claude-desktop');
    expect(JSON.parse(entity.properties)).not.toHaveProperty('provenance');
    const relation = env.db
      .prepare(`SELECT created_by FROM relations WHERE id = ?`)
      .get(result.data!.emailRelation!.id) as { created_by: string };
    expect(relation.created_by).toBe('agent:claude-desktop');
    expect(
      env.db
        .prepare(`SELECT reviewed_by FROM ai_suggestions WHERE id = 's-agent'`)
        .get()
    ).toEqual({ reviewed_by: 'user-1' });
  });

  it.each([
    ['new_contact', {}],
    ['update_contact', {}],
    ['add_observation', {}],
    ['new_relation', {}],
    ['end_relation', {}],
    ['interaction', {}],
    ['merge_duplicate', {}],
    ['enrich_data', {}],
    ['relationship', { from_entity_id: 'a', to_entity_id: 'b' }],
  ])(
    'refuses %s: nothing written, stays pending, nothing announced',
    async (type, payload) => {
      insertSuggestion('s-unknown', type, { first_name: 'Nobody', ...payload });
      const entitiesBefore = env.db
        .prepare(`SELECT COUNT(*) AS n FROM entities`)
        .get();
      recording.clear();

      const result = await service().approveSuggestion('s-unknown', 'user-1');

      expect(result.success).toBe(false);
      expect(result.error).toContain(
        `No applier for suggestion type "${type}"`
      );
      expect(status('s-unknown')).toBe('pending');
      expect(
        env.db.prepare(`SELECT COUNT(*) AS n FROM entities`).get()
      ).toEqual(entitiesBefore);
      expect(approvalRows('s-unknown')).toEqual([]);
      expect(recording.changes).toEqual([]);
    }
  );

  it('records the before-value of every row an opaque engine changed or created', async () => {
    const contact = await env.entityService.createEntity({
      type: 'Contact',
      name: 'Katherine Johnson',
      data: { first_name: 'Katherine', last_name: 'Johnson', title: 'Analyst' },
    } as never);
    const contactId = contact.data!.id;
    const company = await env.entityService.createEntity({
      type: 'Company',
      name: 'NASA',
      data: { name: 'NASA' },
    } as never);
    const before = env.db
      .prepare(`SELECT properties FROM entities WHERE id = ?`)
      .get(contactId) as { properties: string };
    insertSuggestion('s-conflict', 'contact', {
      kind: 'linkedin_field_conflict',
      entity_id: contactId,
    });
    let relationId = '';
    const fieldConflictApplier = vi.fn(async () => {
      await env.entityService.updateEntity(contactId, {
        title: 'Mathematician',
      });
      const rel = await env.relationshipService.createRelation({
        from: contactId,
        to: company.data!.id,
        type: 'works_at',
        properties: { is_current: true },
      } as never);
      relationId = (rel as { data: { id: string } }).data.id;
      return { success: true };
    });

    const result = await service({ fieldConflictApplier }).approveSuggestion(
      's-conflict',
      'user-1'
    );

    expect(result.error).toBeUndefined();
    const rows = approvalRows('s-conflict');
    const updated = rows.filter((r) => r.action === 'entity_updated');
    const created = rows.filter((r) => r.action === 'entity_created');
    expect(updated.map((r) => r.entity_id)).toEqual([contactId]);
    expect(created.map((r) => r.entity_id)).toContain(relationId);
    // The update also wrote field-provenance observations on the contact:
    // they are rows the approval created, so they are recorded too.
    const observationIds = (
      env.db
        .prepare(`SELECT id FROM observations WHERE entity_id = ?`)
        .all(contactId) as Array<{ id: string }>
    ).map((o) => o.id);
    expect(
      created
        .map((r) => r.entity_id)
        .filter((id) => id !== relationId)
        .every((id) => observationIds.includes(id!))
    ).toBe(true);
    expect(created.every((r) => r.before_json === null)).toBe(true);
    const recorded = JSON.parse(updated[0].before_json!) as Record<
      string,
      unknown
    >;
    expect(recorded.id).toBe(contactId);
    expect(recorded.properties).toBe(before.properties);
    expect(JSON.parse(recorded.properties as string)).toMatchObject({
      title: 'Analyst',
    });
  });

  it('rolls back an opaque engine that fails: no audit rows, stays pending, nothing announced', async () => {
    insertSuggestion('s-fail', 'relationship', {
      kind: 'employment_conflict',
      contact_id: 'c-missing',
    });
    recording.clear();

    const result = await service({
      employmentConflictApplier: async () => ({
        success: false,
        error: 'boom',
      }),
    }).approveSuggestion('s-fail', 'user-1');

    expect(result.success).toBe(false);
    expect(result.error).toContain('Failed to apply employment_conflict: boom');
    expect(status('s-fail')).toBe('pending');
    expect(approvalRows('s-fail')).toEqual([]);
    expect(recording.changes).toEqual([]);
  });
});
