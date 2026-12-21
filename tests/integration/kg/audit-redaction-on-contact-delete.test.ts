// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-335 — a deleted Contact is redacted from the suggestion tables.
 *
 * End to end on real SQLite with the shipped suggestion schema: suggestions
 * are approved through the real `SuggestionApprovalService` (so the audit has
 * its production shape: the `approved` row carries the payload with a NULL
 * `entity_id`; `entity_created` / `entity_updated` rows name the rows), then
 * the contact is deleted through `EntityServiceFacade.deleteEntity`.
 *
 * - every audit row of a linked suggestion loses `original_payload`, the
 *   contact's rows lose `before_json`, the suggestion payload becomes the
 *   redacted marker, and the trail columns stay;
 * - other contacts' audit rows and suggestions are untouched;
 * - a merge does not redact (neither the subscriber nor the sweep);
 * - a redaction that throws leaves the delete successful;
 * - the startup sweep redacts a contact deleted with no subscriber, and a
 *   second run changes nothing.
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
import { AISuggestionRepository } from '../../../src/repositories/AISuggestionRepository';
import { REDACTED_SUGGESTION_PAYLOAD } from '../../../src/repositories/aiSuggestion/AISuggestion.types';
import { SuggestionApprovalService } from '../../../src/services/kg/workflows/SuggestionApprovalService';
import type { EntityMergeOptions } from '../../../src/services/kg/workflows/EntityMergeService.types';
import { registerAuditRedactionOnContactDelete } from '../../../src/services/kg/workflows/suggestionApproval/auditRedactionOnContactDelete';
import { runContactSuggestionRedactionSweep } from '../../../src/services/kg/workflows/suggestionApproval/contactSuggestionRedactionSweep';
import { up as baseSuggestionsUp } from '../../../src/database/migrations/20260210000000-add-ai-suggestions-tables';
import { up as widenJobChangeUp } from '../../../src/database/migrations/20260713020000-widen-suggestion-type-job-change';
import { up as widenAgentKindsUp } from '../../../src/database/migrations/20261125000000-widen-suggestion-kinds-and-audit-before-json';
import { up as auditEntityIndexUp } from '../../../src/database/migrations/20261127000000-add-suggestion-audit-entity-index';

interface AuditRow {
  id: string;
  suggestion_id: string;
  action: string;
  user_id: string | null;
  entity_id: string | null;
  created_at: string;
  original_payload: string | null;
  before_json: string | null;
}

const trail = ({
  id,
  suggestion_id,
  action,
  user_id,
  entity_id,
  created_at,
}: AuditRow) => ({ id, suggestion_id, action, user_id, entity_id, created_at });

describe('suggestion redaction on Contact delete (DW-335)', () => {
  let env: KGTestEnvironment;
  let repo: AISuggestionRepository;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    env = await setupKGTestEnvironment();
    const raw = env.db as unknown as BetterSqlite3Ciphers.Database;
    await baseSuggestionsUp(raw);
    widenJobChangeUp(raw);
    widenAgentKindsUp(raw);
    auditEntityIndexUp(raw);
    repo = new AISuggestionRepository(env.dbService);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  function service(
    fieldConflictApplier?: () => Promise<{ success: boolean }>
  ): SuggestionApprovalService {
    return new SuggestionApprovalService(env.dbService, {
      entityService: env.entityService as never,
      relationshipService: env.relationshipService as never,
      ...(fieldConflictApplier ? { fieldConflictApplier } : {}),
    });
  }

  function insertSuggestion(
    id: string,
    payload: Record<string, unknown>
  ): void {
    env.db
      .prepare(
        `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, source_context)
         VALUES (?, 'contact', ?, 0.8, 'gmail_scan')`
      )
      .run(id, JSON.stringify(payload));
  }

  /** Approve a contact suggestion; returns the created contact's id. */
  async function approveContact(
    suggestionId: string,
    first_name: string
  ): Promise<string> {
    insertSuggestion(suggestionId, {
      first_name,
      last_name: 'Lovelace',
      email: `${first_name.toLowerCase()}-${suggestionId}@analytical.test`,
      company: { company_name: `${first_name} Engines` },
    });
    const result = await service().approveSuggestion(suggestionId, 'user-1');
    expect(result.error).toBeUndefined();
    return result.data!.entity!.id;
  }

  /** Approve a field conflict that updates the contact (`entity_updated`). */
  async function approveFieldConflict(
    suggestionId: string,
    contactId: string
  ): Promise<void> {
    insertSuggestion(suggestionId, {
      kind: 'linkedin_field_conflict',
      entity_id: contactId,
    });
    const result = await service(async () => {
      await env.entityService.updateEntity(contactId, {
        title: 'Mathematician',
      });
      return { success: true };
    }).approveSuggestion(suggestionId, 'user-1');
    expect(result.error).toBeUndefined();
  }

  function auditRows(suggestionId: string): AuditRow[] {
    return env.db
      .prepare(
        `SELECT id, suggestion_id, action, user_id, entity_id, created_at,
                original_payload, before_json
           FROM ai_suggestion_audit WHERE suggestion_id = ? ORDER BY rowid`
      )
      .all(suggestionId) as AuditRow[];
  }

  function payloadOf(suggestionId: string): string {
    return (
      env.db
        .prepare(`SELECT payload FROM ai_suggestions WHERE id = ?`)
        .get(suggestionId) as { payload: string }
    ).payload;
  }

  function snapshot(suggestionId: string) {
    return { rows: auditRows(suggestionId), payload: payloadOf(suggestionId) };
  }

  function expectRedacted(suggestionId: string, before: AuditRow[]): void {
    const after = auditRows(suggestionId);
    expect(after.map(trail)).toEqual(before.map(trail));
    expect(after.every((r) => r.original_payload === null)).toBe(true);
    expect(payloadOf(suggestionId)).toBe(REDACTED_SUGGESTION_PAYLOAD);
  }

  /** The `'deleted'` emit is fire-and-forget after the delete resolves. */
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it('production audit shape: the approved row has the payload and no entity_id', async () => {
    await approveContact('s-ada', 'Ada');
    const approved = auditRows('s-ada').find((r) => r.action === 'approved')!;
    expect(approved.entity_id).toBeNull();
    expect(approved.original_payload).not.toBeNull();
  });

  it('redacts every linked suggestion and keeps the trail', async () => {
    registerAuditRedactionOnContactDelete(env.entityService, repo);
    const contactId = await approveContact('s-ada', 'Ada');
    await approveFieldConflict('s-conflict', contactId);
    const createdBefore = auditRows('s-ada');
    const conflictBefore = auditRows('s-conflict');
    expect(
      conflictBefore.some(
        (r) => r.entity_id === contactId && r.before_json !== null
      )
    ).toBe(true);

    const result = await env.entityService.deleteEntity(contactId, 'user-1');
    expect(result.success).toBe(true);

    await vi.waitFor(() =>
      expect(payloadOf('s-ada')).toBe(REDACTED_SUGGESTION_PAYLOAD)
    );
    expectRedacted('s-ada', createdBefore);
    expectRedacted('s-conflict', conflictBefore);
    const contactRows = env.db
      .prepare(
        `SELECT before_json FROM ai_suggestion_audit WHERE entity_id = ?`
      )
      .all(contactId) as Array<{ before_json: string | null }>;
    expect(contactRows.length).toBeGreaterThan(0);
    expect(contactRows.every((r) => r.before_json === null)).toBe(true);
    // The redacted payload still reads through the repository.
    const read = await repo.findByIdAsEntity('s-ada');
    expect(read?.payload).toEqual({ redacted: true });
  });

  it('leaves other contacts’ audit rows and suggestions untouched', async () => {
    registerAuditRedactionOnContactDelete(env.entityService, repo);
    const deleted = await approveContact('s-ada', 'Ada');
    await approveContact('s-grace', 'Grace');
    const graceBefore = snapshot('s-grace');

    await env.entityService.deleteEntity(deleted);
    await vi.waitFor(() =>
      expect(payloadOf('s-ada')).toBe(REDACTED_SUGGESTION_PAYLOAD)
    );

    expect(snapshot('s-grace')).toEqual(graceBefore);
  });

  it('does not redact a duplicate retired by a merge, nor does the sweep', async () => {
    registerAuditRedactionOnContactDelete(env.entityService, repo);
    const survivor = await approveContact('s-survivor', 'Ada');
    const duplicate = await approveContact('s-duplicate', 'Ada');
    const before = snapshot('s-duplicate');
    const options: EntityMergeOptions = {
      primary_entity_id: survivor,
      duplicate_entity_ids: [duplicate],
      merge_strategy: 'manual',
    };

    const merge = await env.entityMergeService.mergeEntities(options);
    expect(merge.success).toBe(true);
    expect(
      env.db
        .prepare('SELECT is_current FROM entities WHERE id = ?')
        .get(duplicate)
    ).toEqual({ is_current: 0 });
    await settle();
    expect(snapshot('s-duplicate')).toEqual(before);

    expect(await runContactSuggestionRedactionSweep(repo)).toEqual({
      redacted: 0,
      failed: 0,
    });
    expect(snapshot('s-duplicate')).toEqual(before);
  });

  it('a redaction that throws leaves the delete successful', async () => {
    const redactor = {
      redactContact: vi.fn(() => {
        throw new Error('disk full');
      }),
    };
    registerAuditRedactionOnContactDelete(env.entityService, redactor);
    const contactId = await approveContact('s-ada', 'Ada');

    const result = await env.entityService.deleteEntity(contactId);

    expect(result.success).toBe(true);
    await vi.waitFor(() =>
      expect(redactor.redactContact).toHaveBeenCalledWith(contactId)
    );
    expect(
      env.db
        .prepare('SELECT is_current FROM entities WHERE id = ?')
        .get(contactId)
    ).toEqual({ is_current: 0 });
  });

  it('the startup sweep redacts a contact deleted with no subscriber; a second run changes nothing', async () => {
    const deleted = await approveContact('s-ada', 'Ada');
    await approveFieldConflict('s-conflict', deleted);
    await approveContact('s-grace', 'Grace');
    const adaBefore = auditRows('s-ada');
    const conflictBefore = auditRows('s-conflict');
    const graceBefore = snapshot('s-grace');
    await env.entityService.deleteEntity(deleted);
    await settle();
    // No subscriber: nothing was redacted at delete time.
    expect(payloadOf('s-ada')).not.toBe(REDACTED_SUGGESTION_PAYLOAD);

    const first = await runContactSuggestionRedactionSweep(repo, {
      page_size: 1,
    });

    expect(first).toEqual({ redacted: 1, failed: 0 });
    expectRedacted('s-ada', adaBefore);
    expectRedacted('s-conflict', conflictBefore);
    expect(snapshot('s-grace')).toEqual(graceBefore);
    const afterFirst = [snapshot('s-ada'), snapshot('s-conflict')];

    const second = await runContactSuggestionRedactionSweep(repo);

    expect(second).toEqual({ redacted: 0, failed: 0 });
    expect([snapshot('s-ada'), snapshot('s-conflict')]).toEqual(afterFirst);
  });
  describe('rows that change the contact’s relations and owned Email (DW-366)', () => {
    interface Person {
      contactId: string;
      emailId: string;
      worksAtId: string;
    }

    /** A contact created directly: no audit row names it. */
    async function createPerson(first_name: string): Promise<Person> {
      const contact = await env.entityService.createEntity('Contact', {
        first_name,
        last_name: 'Lovelace',
      });
      const company = await env.entityService.createEntity('Company', {
        name: `${first_name} Engines`,
      });
      const email = await env.entityService.createEntity('Email', {
        address: `${first_name.toLowerCase()}@analytical.test`,
      });
      const contactId = contact.data!.id;
      const worksAt = await env.relationshipService.createRelation({
        from: contactId,
        to: company.data!.id,
        type: 'works_at',
        properties: { title: 'Analyst', is_current: true },
      });
      await env.relationshipService.createRelation({
        from: contactId,
        to: email.data!.id,
        type: 'has_email',
      });
      return {
        contactId,
        emailId: email.data!.id,
        worksAtId: worksAt.data!.id,
      };
    }

    /**
     * An employment conflict whose engine changes only the contact's
     * `works_at` relation and its Email entity, never the contact row.
     */
    async function approveEmploymentChange(
      suggestionId: string,
      person: Person
    ): Promise<void> {
      env.db
        .prepare(
          `INSERT INTO ai_suggestions (id, suggestion_type, payload, confidence, source_context)
           VALUES (?, 'relationship', ?, 0.8, 'linkedin')`
        )
        .run(
          suggestionId,
          JSON.stringify({
            kind: 'employment_conflict',
            contact_id: person.contactId,
            title: 'Chief Mathematician',
          })
        );
      const approval = new SuggestionApprovalService(env.dbService, {
        entityService: env.entityService as never,
        relationshipService: env.relationshipService as never,
        employmentConflictApplier: async () => {
          await env.relationshipService.updateRelation(person.worksAtId, {
            properties: { title: 'Chief Mathematician', is_current: true },
          });
          await env.entityService.updateEntity(person.emailId, {
            address: 'countess@analytical.test',
          });
          return { success: true };
        },
      });
      const result = await approval.approveSuggestion(suggestionId, 'user-1');
      expect(result.error).toBeUndefined();
    }

    function changedRows(suggestionId: string): AuditRow[] {
      return auditRows(suggestionId).filter((r) => r.before_json !== null);
    }

    async function seed() {
      // Updating a relation stamps `updated_at` on both endpoints. With the
      // clock held still, the contact row is unchanged by the approval, so
      // only the DW-366 paths link its suggestion (otherwise whether the
      // contact row shows up as changed depends on the millisecond).
      vi.useFakeTimers({
        toFake: ['Date'],
        now: new Date('2026-11-29T10:00:00Z'),
      });
      let people: { ada: Person; grace: Person };
      try {
        people = {
          ada: await createPerson('Ada'),
          grace: await createPerson('Grace'),
        };
        await approveEmploymentChange('s-ada-job', people.ada);
        await approveEmploymentChange('s-grace-job', people.grace);
      } finally {
        vi.useRealTimers();
      }
      const { ada, grace } = people;
      // The approval changed the works_at relation and the Email entity, and
      // no audit row names the contact itself: DW-335 alone finds nothing.
      const changed = changedRows('s-ada-job');
      expect(changed.map((r) => r.entity_id)).toEqual(
        expect.arrayContaining([ada.worksAtId, ada.emailId])
      );
      expect(
        env.db
          .prepare(
            `SELECT COUNT(*) AS n FROM ai_suggestion_audit WHERE entity_id = ?`
          )
          .get(ada.contactId)
      ).toEqual({ n: 0 });
      return { ada, grace };
    }

    function expectFullyRedacted(suggestionId: string, before: AuditRow[]) {
      expectRedacted(suggestionId, before);
      expect(auditRows(suggestionId).every((r) => r.before_json === null)).toBe(
        true
      );
    }

    it('the delete subscriber clears those rows and the suggestion payload; other contacts are untouched', async () => {
      registerAuditRedactionOnContactDelete(env.entityService, repo);
      const { ada } = await seed();
      const adaBefore = auditRows('s-ada-job');
      const graceBefore = snapshot('s-grace-job');

      const result = await env.entityService.deleteEntity(ada.contactId);
      expect(result.success).toBe(true);

      await vi.waitFor(() =>
        expect(payloadOf('s-ada-job')).toBe(REDACTED_SUGGESTION_PAYLOAD)
      );
      expectFullyRedacted('s-ada-job', adaBefore);
      expect(snapshot('s-grace-job')).toEqual(graceBefore);
    });

    it('the startup sweep finds and redacts those rows; a second run changes nothing', async () => {
      const { ada } = await seed();
      const adaBefore = auditRows('s-ada-job');
      const graceBefore = snapshot('s-grace-job');
      await env.entityService.deleteEntity(ada.contactId);
      await settle();
      expect(payloadOf('s-ada-job')).not.toBe(REDACTED_SUGGESTION_PAYLOAD);

      const first = await runContactSuggestionRedactionSweep(repo);

      expect(first).toEqual({ redacted: 1, failed: 0 });
      expectFullyRedacted('s-ada-job', adaBefore);
      expect(snapshot('s-grace-job')).toEqual(graceBefore);
      const afterFirst = [snapshot('s-ada-job'), snapshot('s-grace-job')];

      const second = await runContactSuggestionRedactionSweep(repo);

      expect(second).toEqual({ redacted: 0, failed: 0 });
      expect([snapshot('s-ada-job'), snapshot('s-grace-job')]).toEqual(
        afterFirst
      );
    });
  });
});
