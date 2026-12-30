// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge, merge conflicts and undo on the PRODUCTION wiring.
 *
 * Every test boots the real `CoreServiceRegistry` over a temp database
 * (full migration chain, the app's service graph; see
 * `tests/helpers/dedupRealWiring.ts`). Coverage map and the reasoning for
 * each gap: `docs/05-implementation/2026-12-30-dedup-merge-behaviour-coverage.md`.
 *
 * Expected behaviours pinned here (IDs from the coverage map):
 *  - C10  a merge records keep_together for the survivor and each loser.
 *  - C15  merge snapshots never expire, so undo has no time limit.
 *  - B4/C5/C13  a merge pins the values it changed and re-homes the
 *         losers' source records; undo removes those pins (keeping the
 *         user's own) and gives the source records back.
 *  - C16  undo eligibility reports edits made to the survivor after the
 *         merge (and none when there were none), in any timezone
 *         (known failure west of UTC, DW-1314).
 *  - C14  undoing one merge never changes what another merge did
 *         (known failures, DW-1315).
 *  - A18/C13  after merge + undo, "not duplicates" on that pair sticks
 *         (known failure, DW-24).
 *  - C7   an N-way merge leaves the merged contact with exactly the
 *         selected emails (known failure for the representative's own
 *         unselected email, DW-1317), and any group detection proposes can
 *         be merged (known failure above 10 members, DW-1316).
 *
 * Known failures are `it.fails`: they stay red in intent and turn CI red the
 * day the bug is fixed, so the marker gets removed with the fix.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('fs');
vi.unmock('node:fs');

import {
  createDedupWiring,
  onlyPendingGroupId,
  sortedIds,
  type DedupWiring,
} from '../../helpers/dedupRealWiring';
import { FieldPinRepository } from '../../../src/repositories/FieldPinRepository';
import { ContactSourceRecordRepository } from '../../../src/repositories/ContactSourceRecordRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

/** Run `fn` with the process timezone set to `tz`, then restore it. */
async function inTimezone<T>(tz: string, fn: () => Promise<T>): Promise<T> {
  const saved = process.env.TZ;
  process.env.TZ = tz;
  try {
    return await fn();
  } finally {
    if (saved === undefined) delete process.env.TZ;
    else process.env.TZ = saved;
  }
}

describe('Merge and undo (production wiring, real migrations)', () => {
  let w: DedupWiring;

  beforeEach(async () => {
    w = await createDedupWiring();
  });

  afterEach(async () => {
    await w.shutdown();
  });

  const merge = () => w.shared.workflows.entityMergeService;

  const mergeInto = async (survivorId: string, loserIds: string[]) => {
    const result = await merge().mergeEntities({
      primary_entity_id: survivorId,
      duplicate_entity_ids: loserIds,
      merge_strategy: 'properties',
      user_id: 'u1',
    });
    expect(result.success, result.error).toBe(true);
    return result.data?.merge_history_id as string;
  };

  const undo = async (historyId: string) => {
    const result = await merge().undoMerge(historyId, 'u1');
    expect(result.success, result.error).toBe(true);
  };

  /** A contact created through the contact workflow, so its email is an Email entity. */
  const contactWithEmail = async (
    first: string,
    last: string,
    email: string
  ): Promise<{ id: string; emailId: string }> => {
    const created =
      await w.shared.workflows.contactWorkflowService.createContact({
        contact_data: { first_name: first, last_name: last, email },
        skip_deduplication: true,
        background_duplicate_check: false,
      });
    expect(created.success, created.error).toBe(true);
    const id = created.data?.contact?.id as string;
    const [emailId] = liveEmailIds(id);
    expect(emailId).toBeDefined();
    return { id, emailId };
  };

  const liveEmailIds = (contactId: string): string[] =>
    (
      w.raw
        .prepare(
          `SELECT e.id FROM relations r
             JOIN entities e ON e.id = r.to_entity_id
            WHERE r.from_entity_id = ? AND r.relation_type = 'has_email'
              AND r.is_current = 1 AND e.is_current = 1`
        )
        .all(contactId) as Array<{ id: string }>
    )
      .map((row) => row.id)
      .sort();

  describe('rules and snapshots written by a merge (C10, C15)', () => {
    it('records keep_together for the survivor and each loser, and nothing for a failed merge', async () => {
      const a = await w.contact({ first_name: 'Ada', last_name: 'Frey' });
      const b = await w.contact({ first_name: 'Ada', last_name: 'Frey' });
      const c = await w.contact({ first_name: 'Ada', last_name: 'Frey' });
      await mergeInto(a.id, [b.id, c.id]);

      const rules = w.raw
        .prepare(
          'SELECT record_a, record_b, rule, source FROM aggregation_rules ORDER BY record_a, record_b'
        )
        .all() as Array<{
        record_a: string;
        record_b: string;
        rule: string;
        source: string;
      }>;
      expect(rules.map((r) => [r.rule, r.source])).toEqual([
        ['keep_together', 'manual_merge'],
        ['keep_together', 'manual_merge'],
      ]);
      expect(rules.map((r) => sortedIds(r.record_a, r.record_b))).toEqual(
        expect.arrayContaining([sortedIds(a.id, b.id), sortedIds(a.id, c.id)])
      );

      const failed = await merge().mergeEntities({
        primary_entity_id: a.id,
        duplicate_entity_ids: ['00000000-0000-4000-8000-000000000000'],
        merge_strategy: 'properties',
      });
      expect(failed.success).toBe(false);
      expect(
        (
          w.raw
            .prepare('SELECT COUNT(*) AS n FROM aggregation_rules')
            .get() as { n: number }
        ).n
      ).toBe(2);
    });

    it('writes one snapshot per contact with no expiry, and undo stays available', async () => {
      const a = await w.contact({ first_name: 'Ben', last_name: 'Holt' });
      const b = await w.contact({ first_name: 'Ben', last_name: 'Holt' });
      const historyId = await mergeInto(a.id, [b.id]);

      const snapshots = w.raw
        .prepare(
          'SELECT entity_id, expires_at FROM contact_snapshots WHERE merge_history_id = ?'
        )
        .all(historyId) as Array<{
        entity_id: string;
        expires_at: string | null;
      }>;
      expect(snapshots.map((s) => s.entity_id).sort()).toEqual(
        sortedIds(a.id, b.id)
      );
      expect(snapshots.every((s) => s.expires_at === null)).toBe(true);

      const eligibility = await merge().canUndoMerge(historyId);
      expect(eligibility.data?.can_undo).toBe(true);
      expect(eligibility.data?.expires_at).toBeUndefined();
    });
  });

  describe('survivorship side effects and their undo (B4, C5, C13)', () => {
    const pinsOf = (id: string): Record<string, unknown> =>
      Object.fromEntries(
        new FieldPinRepository(
          w.shared.infrastructure.db as unknown as IDatabaseAccess
        )
          .getByEntity(id)
          .map((pin) => [pin.field, pin.value])
      );

    /** The connectors of each contact's live source records. */
    const liveConnectors = (id: string): string[] =>
      new ContactSourceRecordRepository(
        w.shared.infrastructure.db as unknown as IDatabaseAccess
      )
        .getLiveByEntity(id)
        .map((record) => record.connector)
        .sort();

    it("pins merged values and re-homes the loser's source record; undo reverses both and keeps the user's own pin", async () => {
      const a = await w.contact({
        first_name: 'Ines',
        last_name: 'Baer',
        bio: 'Chosen by hand',
      });
      const b = await w.contact({
        first_name: 'Ines',
        last_name: 'Baer',
        job_title: 'Architect',
      });
      w.addSourceRecord(a.id, 'gmail');
      w.addSourceRecord(b.id, 'linkedin');
      new FieldPinRepository(
        w.shared.infrastructure.db as unknown as IDatabaseAccess
      ).pin(a.id, 'bio', 'Chosen by hand');

      const historyId = await mergeInto(a.id, [b.id]);
      expect(pinsOf(a.id)).toMatchObject({
        bio: 'Chosen by hand',
        job_title: 'Architect',
      });
      expect(liveConnectors(a.id)).toEqual(['gmail', 'linkedin']);
      expect(liveConnectors(b.id)).toEqual([]);

      await undo(historyId);
      expect(pinsOf(a.id)).toEqual({ bio: 'Chosen by hand' });
      expect(liveConnectors(a.id)).toEqual(['gmail']);
      expect(liveConnectors(b.id)).toEqual(['linkedin']);
      expect((await w.props(a.id)).job_title).toBeUndefined();
      expect((await w.props(b.id)).job_title).toBe('Architect');
    });
  });

  describe('undo warns about edits made after the merge (C16)', () => {
    const mergeThenMaybeEdit = async (edit: boolean) => {
      const a = await w.contact({ first_name: 'Cleo', last_name: 'Roth' });
      const b = await w.contact({
        first_name: 'Cleo',
        last_name: 'Roth',
        job_title: 'Engineer',
      });
      const historyId = await mergeInto(a.id, [b.id]);
      if (edit) {
        const updated = await w.shared.kgCore.entityService.updateEntity({
          id: a.id,
          data: { properties: { job_title: 'CTO' } },
        } as never);
        expect(updated.success, updated.error).toBe(true);
      }
      // The facade's declared return type omits `modified_fields`, which
      // MergeHistoryService does return.
      return (await merge().canUndoMerge(historyId)).data as
        { has_modifications?: boolean; modified_fields?: string[] } | undefined;
    };

    it('in UTC: no warning without an edit, and the edited field after one', async () => {
      await inTimezone('UTC', async () => {
        expect((await mergeThenMaybeEdit(false))?.has_modifications).toBe(
          false
        );
        const edited = await mergeThenMaybeEdit(true);
        expect(edited?.has_modifications).toBe(true);
        expect(edited?.modified_fields).toEqual(['job_title']);
      });
    });

    // Known failure (DW-1314): merge_history.merged_at is SQLite UTC text
    // without a zone ("2026-12-30 07:54:41"), parsed as LOCAL time. West of
    // UTC the merge then looks hours later than any edit, so the user is
    // never warned that undo will discard their post-merge edits.
    it.fails(
      'west of UTC (America/Los_Angeles): an edit after the merge is still reported',
      async () => {
        await inTimezone('America/Los_Angeles', async () => {
          const edited = await mergeThenMaybeEdit(true);
          expect(edited?.has_modifications).toBe(true);
          expect(edited?.modified_fields).toEqual(['job_title']);
        });
      }
    );
  });

  describe('undo of one merge never changes another merge (C14)', () => {
    /** A ← B (B brings job_title), then A ← C (C brings department). */
    const twoMergesIntoA = async () => {
      const a = await w.contact({ first_name: 'Dora', last_name: 'Lenz' });
      const b = await w.contact({
        first_name: 'Dora',
        last_name: 'Lenz',
        job_title: 'Engineer',
      });
      const c = await w.contact({
        first_name: 'Dora',
        last_name: 'Lenz',
        department: 'Sales',
      });
      const first = await mergeInto(a.id, [b.id]);
      const second = await mergeInto(a.id, [c.id]);
      const merged = await w.props(a.id);
      expect(merged.job_title).toBe('Engineer');
      expect(merged.department).toBe('Sales');
      return { a, b, c, first, second };
    };

    it('undoing the newest merge first, then the older one, restores all three contacts (control)', async () => {
      const { a, b, c, first, second } = await twoMergesIntoA();
      await undo(second);
      expect(w.isCurrent(c.id)).toBe(true);
      expect((await w.props(a.id)).department).toBeUndefined();
      expect((await w.props(a.id)).job_title).toBe('Engineer');

      await undo(first);
      expect(w.isCurrent(b.id)).toBe(true);
      const restored = await w.props(a.id);
      expect(restored.job_title).toBeUndefined();
      expect(restored.department).toBeUndefined();
    });

    // Known failure (DW-1315): undo reverts the survivor to the snapshot of
    // the merge being undone, whatever happened since. Undoing the OLDER
    // merge wipes the value the newer merge brought (C is still merged away,
    // so "Sales" is gone from every live contact).
    it.fails(
      "undoing the older merge keeps the newer merge's data (or refuses)",
      async () => {
        const { a, c, first } = await twoMergesIntoA();
        const result = await merge().undoMerge(first, 'u1');
        if (!result.success) return; // refusing an out-of-order undo is acceptable
        expect(w.isCurrent(c.id)).toBe(false);
        expect((await w.props(a.id)).department).toBe('Sales');
      }
    );

    // Known failure (DW-1315): after both undos in that order the survivor
    // carries B's job title again, although B has been restored as its own
    // contact.
    it.fails(
      'undoing both merges, older first, leaves the survivor as it was before both',
      async () => {
        const { a, first, second } = await twoMergesIntoA();
        const firstUndo = await merge().undoMerge(first, 'u1');
        await undo(second);
        // A fix that refuses the out-of-order undo lets it run once the
        // newer merge is gone.
        if (!firstUndo.success) await undo(first);
        const restored = await w.props(a.id);
        expect(restored.job_title).toBeUndefined();
        expect(restored.department).toBeUndefined();
      }
    );
  });

  describe('"not duplicates" after merge + undo (A18, DW-24)', () => {
    // Known failure (DW-24): undo leaves the merge's keep_together rule in
    // place, and keep_together wins over keep_separate, so the dismissal
    // records nothing and the pair is suggested again on every scan.
    it.fails(
      'dismissing a pair whose merge was undone keeps it out of the next detection',
      async () => {
        const a = await w.contact({
          first_name: 'Elio',
          last_name: 'Marti',
          email: 'elio@marti.io',
        });
        const b = await w.contact({
          first_name: 'Elio',
          last_name: 'Marti',
          email: 'elio@marti.io',
        });
        await undo(await mergeInto(a.id, [b.id]));
        expect(await w.detect()).toEqual([sortedIds(a.id, b.id)]);

        const dismissed =
          await w.shared.workflows.duplicateReviewService.dismissGroup(
            onlyPendingGroupId(w),
            'u1',
            'two different people'
          );
        expect(dismissed.success, dismissed.error).toBe(true);

        expect(await w.detect()).toEqual([]);
      }
    );
  });

  describe('N-way merge with field selections (C7)', () => {
    const selections = (emailIds: string[], first = 'Fay', last = 'Nagel') => ({
      first_name: first,
      last_name: last,
      company_id: null,
      selected_email_ids: emailIds,
      selected_phone_ids: [],
      selected_meeting_ids: [],
    });

    it("drops a duplicate's unselected email and keeps the selected one (control)", async () => {
      const rep = await contactWithEmail('Fay', 'Nagel', 'fay@nagel.io');
      const dup = await contactWithEmail('Fay', 'Nagel', 'fay@old-nagel.io');

      const result = await merge().mergeWithFieldSelections({
        duplicate_group_id: 'manual',
        representative_entity_id: rep.id,
        duplicate_entity_ids: [dup.id],
        field_selections: selections([rep.emailId]),
      });
      expect(result.success, result.error).toBe(true);
      expect(w.isCurrent(dup.id)).toBe(false);
      expect(liveEmailIds(rep.id)).toEqual([rep.emailId]);
    });

    // Known failure (DW-1317): only the duplicates' email/phone/meeting
    // relations are filtered by the selection; the representative keeps its
    // own unselected ones (and its `email` property still names the old one).
    it.fails(
      "leaves exactly the selected emails, also when the representative's own email is unticked",
      async () => {
        const rep = await contactWithEmail('Gil', 'Ott', 'gil@old-ott.io');
        const dup = await contactWithEmail('Gil', 'Ott', 'gil@ott.io');

        const result = await merge().mergeWithFieldSelections({
          duplicate_group_id: 'manual',
          representative_entity_id: rep.id,
          duplicate_entity_ids: [dup.id],
          field_selections: selections([dup.emailId], 'Gil', 'Ott'),
        });
        expect(result.success, result.error).toBe(true);
        expect(liveEmailIds(rep.id)).toEqual([dup.emailId]);
      }
    );

    const detectedGroupOf = async (size: number) => {
      for (let i = 0; i < size; i++) {
        await w.contact({
          first_name: 'Hana',
          last_name: 'Pohl',
          email: 'hana@pohl.io',
        });
      }
      const groups = await w.detect();
      expect(groups.map((g) => g.length)).toEqual([size]);
      return groups[0];
    };

    const mergeGroup = (ids: string[]) =>
      merge().mergeWithFieldSelections({
        duplicate_group_id: onlyPendingGroupId(w),
        representative_entity_id: ids[0],
        duplicate_entity_ids: ids.slice(1),
        field_selections: selections([], 'Hana', 'Pohl'),
      });

    it('a detected group of 10 merges into one contact (control)', async () => {
      const ids = await detectedGroupOf(10);
      const result = await mergeGroup(ids);
      expect(result.success, result.error).toBe(true);
      expect(ids.filter((id) => w.isCurrent(id))).toEqual([ids[0]]);
    });

    // Known failure (DW-1316): detection proposes groups of any size, but
    // the golden-record step inside the merge throws above 10 members
    // ("Cluster size 11 exceeds maximum cluster size of 10"), so the merge
    // the app offers rolls back.
    it.fails(
      'a detected group of 11 can be merged too (spec 004 FR-016: no upper limit)',
      async () => {
        const ids = await detectedGroupOf(11);
        const result = await mergeGroup(ids);
        expect(result.success, result.error).toBe(true);
        expect(ids.filter((id) => w.isCurrent(id))).toEqual([ids[0]]);
      }
    );
  });
});
