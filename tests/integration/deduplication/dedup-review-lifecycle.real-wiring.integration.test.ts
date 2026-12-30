// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate suggestions — review-queue lifecycle on the PRODUCTION wiring.
 *
 * Every test boots the real `CoreServiceRegistry` over a temp database
 * (full migration chain, the app's service graph; see
 * `tests/helpers/dedupRealWiring.ts`). It closes gaps found by mapping the
 * expected dedup behaviours (specs 002/003/004, Epic 52, AD-23,
 * `src/services/kg/CLAUDE.md`) against the existing suites, which mostly run
 * on a hand-written schema with hand-wired services. Coverage map:
 * `docs/05-implementation/2026-12-30-dedup-merge-behaviour-coverage.md`.
 *
 * Expected behaviours pinned here (IDs from the coverage map):
 *  - A19  a "not duplicate" review decision records keep_separate and the
 *         pair is never suggested again; "skip" records nothing.
 *  - A22  creating a manual group twice for the same contacts returns the
 *         existing pending group; unknown ids and wrong types are refused.
 *  - A23  the historical sweep (auto-merge on by default) never auto-merges
 *         a pair whose phones disagree, a pair that agrees on names only,
 *         or a pair the user dismissed; it does auto-merge a clean
 *         cross-source identity match.
 *  - A24  a sweep auto-merge that fails is queued for review, not lost.
 *  - A25  a sweep auto-merge fills only empty survivor fields.
 *  - A32  `duplicate:find-for-entity` names the contacts detection pairs
 *         with the given one (spec 002 response shape) and writes no review
 *         group (DW-1318).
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
import { DuplicateHandlerRuntime } from '../../../src/electron/handlers/migrated/DuplicateHandlerRuntime';
import { handleFindDuplicatesForEntity } from '../../../src/electron/handlers/migrated/duplicateHandlerScan';
import type { DuplicateHandlerServices } from '../../../src/electron/handlers/migrated/duplicate-services.types';

describe('Duplicate review lifecycle (production wiring, real migrations)', () => {
  let w: DedupWiring;

  beforeEach(async () => {
    w = await createDedupWiring();
  });

  afterEach(async () => {
    await w.shutdown();
  });

  const review = () => w.shared.workflows.duplicateReviewService;

  const twins = async (first: string, last: string, email: string) => [
    await w.contact({ first_name: first, last_name: last, email }),
    await w.contact({ first_name: first, last_name: last, email }),
  ];

  const ruleFor = (a: string, b: string): string | undefined => {
    const [x, y] = sortedIds(a, b);
    const row = w.raw
      .prepare(
        'SELECT rule FROM aggregation_rules WHERE record_a = ? AND record_b = ?'
      )
      .get(x, y) as { rule: string } | undefined;
    return row?.rule;
  };

  describe('review decisions (A19)', () => {
    it('"not duplicate" records keep_separate and the pair is never suggested again', async () => {
      const [a, b] = await twins('Nina', 'Okafor', 'nina@okafor.io');
      expect(await w.detect()).toEqual([sortedIds(a.id, b.id)]);

      const decided = await review().markAsReviewed(
        onlyPendingGroupId(w),
        'not_duplicate',
        'u1'
      );
      expect(decided.success, decided.error).toBe(true);
      expect(decided.data?.status).toBe('reviewed');
      expect(decided.data?.review_decision).toBe('not_duplicate');
      expect(ruleFor(a.id, b.id)).toBe('keep_separate');

      expect(await w.detect()).toEqual([]);
    });

    it('"skip" records no rule, so the pair comes back on the next detection', async () => {
      const [a, b] = await twins('Omar', 'Pires', 'omar@pires.io');
      await w.detect();

      const decided = await review().markAsReviewed(
        onlyPendingGroupId(w),
        'skip',
        'u1'
      );
      expect(decided.success, decided.error).toBe(true);
      expect(ruleFor(a.id, b.id)).toBeUndefined();

      expect(await w.detect()).toEqual([sortedIds(a.id, b.id)]);
    });

    it('dismissing a group records keep_separate and hides the pair from the next detection', async () => {
      const [a, b] = await twins('Pia', 'Quist', 'pia@quist.io');
      await w.detect();

      const dismissed = await review().dismissGroup(
        onlyPendingGroupId(w),
        'u1',
        'two different people'
      );
      expect(dismissed.success, dismissed.error).toBe(true);
      expect(dismissed.data?.status).toBe('dismissed');
      expect(ruleFor(a.id, b.id)).toBe('keep_separate');
      expect(await w.detect()).toEqual([]);
    });
  });

  describe('manual groups (A22)', () => {
    it('a manual group gets confidence 1, priority 100 and method manual; asking again returns the same group', async () => {
      const x = await w.contact({ first_name: 'Xena', last_name: 'Lund' });
      const y = await w.contact({ first_name: 'Yara', last_name: 'Berg' });

      const first = await review().createManualGroup([x.id, y.id], 'Contact');
      expect(first.success, first.error).toBe(true);
      expect(first.data?.detection_method).toBe('manual');
      expect(first.data?.confidence_score).toBe(1);
      expect(first.data?.priority).toBe(100);
      expect(first.data?.members.map((m) => m.entity_id).sort()).toEqual(
        sortedIds(x.id, y.id)
      );

      const again = await review().createManualGroup([y.id, x.id], 'Contact');
      expect(again.success, again.error).toBe(true);
      expect(again.data?.id).toBe(first.data?.id);
      const count = w.raw
        .prepare('SELECT COUNT(*) AS n FROM duplicate_groups')
        .get() as { n: number };
      expect(count.n).toBe(1);
    });

    it('refuses a manual group naming an unknown contact or an entity of another type', async () => {
      const x = await w.contact({ first_name: 'Zoe', last_name: 'Marsh' });
      const company = await w.shared.kgCore.entityService.createEntity({
        type: 'Company',
        name: 'Marsh Ltd',
        data: { name: 'Marsh Ltd' },
      } as never);
      expect(company.success, company.error).toBe(true);
      const companyId = (company.data as { id: string }).id;

      const unknown = await review().createManualGroup(
        [x.id, '00000000-0000-4000-8000-000000000000'],
        'Contact'
      );
      expect(unknown.success).toBe(false);
      expect(unknown.error).toMatch(/not found/i);

      const mixed = await review().createManualGroup(
        [x.id, companyId],
        'Contact'
      );
      expect(mixed.success).toBe(false);
      expect(mixed.error).toMatch(/expected Contact/);

      const count = w.raw
        .prepare('SELECT COUNT(*) AS n FROM duplicate_groups')
        .get() as { n: number };
      expect(count.n).toBe(0);
    });
  });

  describe('historical sweep with auto-merge on (A23, A25)', () => {
    /** Two contacts from different connectors: the only pairs the sweep may auto-merge. */
    const crossSourcePair = async (
      aProps: Record<string, unknown>,
      bProps: Record<string, unknown>
    ) => {
      const a = await w.contact(aProps);
      const b = await w.contact(bProps);
      w.addSourceRecord(a.id, 'gmail');
      w.addSourceRecord(b.id, 'linkedin');
      return { a, b };
    };

    const pendingGroupCount = (): number =>
      (
        w.raw
          .prepare(
            "SELECT COUNT(*) AS n FROM duplicate_groups WHERE status = 'pending'"
          )
          .get() as { n: number }
      ).n;

    it('auto-merges a clean cross-source identity match (positive control)', async () => {
      const { a, b } = await crossSourcePair(
        {
          first_name: 'Lena',
          last_name: 'Brandt',
          email: 'lena@brandt.io',
          phone: '+41791234567',
        },
        {
          first_name: 'Lena',
          last_name: 'Brandt',
          email: 'lena@brandt.io',
          phone: '+41791234567',
        }
      );

      const result = await w.sweep().run({ autoMerge: true });

      expect(result.autoMerged).toBe(1);
      expect([w.isCurrent(a.id), w.isCurrent(b.id)].sort()).toEqual([
        false,
        true,
      ]);
    });

    it('queues the pair for review when the auto-merge itself fails, instead of losing it (A24)', async () => {
      const props = {
        first_name: 'Sven',
        last_name: 'Aebi',
        email: 'sven@aebi.io',
        phone: '+41795555555',
      };
      const { a, b } = await crossSourcePair(props, props);
      const mergeService = w.shared.workflows.entityMergeService;
      const failingMerge = vi
        .spyOn(mergeService, 'mergeEntities')
        .mockResolvedValue({ success: false, error: 'disk full' } as never);

      const result = await w.sweep().run({ autoMerge: true });

      expect(failingMerge).toHaveBeenCalledTimes(1);
      expect(result.autoMerged).toBe(0);
      expect(result.queued).toBe(1);
      const queuedMembers = w.raw
        .prepare(
          `SELECT m.entity_id FROM duplicate_group_members m
             JOIN duplicate_groups g ON g.id = m.duplicate_group_id
            WHERE g.status = 'pending'`
        )
        .all() as Array<{ entity_id: string }>;
      expect(queuedMembers.map((m) => m.entity_id).sort()).toEqual(
        sortedIds(a.id, b.id)
      );
      expect(w.isCurrent(a.id) && w.isCurrent(b.id)).toBe(true);
    });

    it('never auto-merges a pair whose phones disagree, even with the same name and email; it is queued instead', async () => {
      const { a, b } = await crossSourcePair(
        {
          first_name: 'Marc',
          last_name: 'Vogel',
          email: 'marc@vogel.io',
          phone: '+41791111111',
        },
        {
          first_name: 'Marc',
          last_name: 'Vogel',
          email: 'marc@vogel.io',
          phone: '+41792222222',
        }
      );

      const result = await w.sweep().run({ autoMerge: true });

      expect(result.autoMerged).toBe(0);
      expect(w.isCurrent(a.id)).toBe(true);
      expect(w.isCurrent(b.id)).toBe(true);
      expect(result.queued).toBe(1);
      expect(pendingGroupCount()).toBe(1);
    });

    it('never auto-merges two contacts that share only a name', async () => {
      const { a, b } = await crossSourcePair(
        { first_name: 'Ivo', last_name: 'Keller' },
        { first_name: 'Ivo', last_name: 'Keller' }
      );

      const result = await w.sweep().run({ autoMerge: true });

      expect(result.autoMerged).toBe(0);
      expect(w.isCurrent(a.id)).toBe(true);
      expect(w.isCurrent(b.id)).toBe(true);
    });

    it('skips a pair the user dismissed: no merge, no new review group', async () => {
      const props = {
        first_name: 'Rosa',
        last_name: 'Imhof',
        email: 'rosa@imhof.io',
        phone: '+41793333333',
      };
      const { a, b } = await crossSourcePair(props, props);
      await w.detect();
      const dismissed = await review().dismissGroup(
        onlyPendingGroupId(w),
        'u1'
      );
      expect(dismissed.success, dismissed.error).toBe(true);

      const result = await w.sweep().run({ autoMerge: true });

      expect(result.autoMerged).toBe(0);
      expect(result.skippedKeepSeparate).toBe(1);
      expect(w.isCurrent(a.id)).toBe(true);
      expect(w.isCurrent(b.id)).toBe(true);
      expect(pendingGroupCount()).toBe(0);
    });

    it('a sweep auto-merge fills empty survivor fields and never overwrites a populated one', async () => {
      const { a, b } = await crossSourcePair(
        {
          first_name: 'Theo',
          last_name: 'Graf',
          email: 'theo@graf.io',
          phone: '+41794444444',
          job_title: 'CTO',
        },
        {
          first_name: 'Theo',
          last_name: 'Graf',
          email: 'theo@graf.io',
          phone: '+41794444444',
          job_title: 'Intern',
          department: 'Platform',
        }
      );

      const result = await w.sweep().run({ autoMerge: true });
      expect(result.autoMerged).toBe(1);

      const survivorId = w.isCurrent(a.id) ? a.id : b.id;
      const survivorOwnTitle = survivorId === a.id ? 'CTO' : 'Intern';
      const survivor = await w.props(survivorId);
      expect(survivor.job_title).toBe(survivorOwnTitle);
      expect(survivor.department).toBe('Platform');
    });
  });

  describe('duplicate:find-for-entity (DW-1318)', () => {
    const runtime = () =>
      new DuplicateHandlerRuntime({
        kgEntityService: w.shared.kgCore.entityService,
        duplicatesFacade: { review: review() },
      } as unknown as DuplicateHandlerServices);

    type ForEntity = {
      success: boolean;
      data?: {
        has_duplicates: boolean;
        potential_duplicates: Array<{
          entity: { id: string };
          confidence_score: number;
        }>;
      };
    };
    const findFor = async (entityId: string) =>
      (await handleFindDuplicatesForEntity(runtime(), {
        entity_id: entityId,
      } as never)) as ForEntity;

    it('answers "no duplicates" for a contact nobody matches (control)', async () => {
      const solo = await w.contact({ first_name: 'Una', last_name: 'Solo' });
      await w.contact({
        first_name: 'Otto',
        last_name: 'Other',
        email: 'otto@other.io',
      });
      const result = await findFor(solo.id);
      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        has_duplicates: false,
        potential_duplicates: [],
      });
    });

    // DW-1318: the handler used to ask detection not to create groups, which
    // made the pipeline return none, then filtered that empty list, so it
    // answered "no duplicates" for every contact.
    it('names the exact duplicate of a contact, and writes nothing to the review queue', async () => {
      const [a, b] = await twins('Vera', 'Wyss', 'vera@wyss.io');
      await w.contact({ first_name: 'Otto', last_name: 'Other' });

      const result = await findFor(a.id);

      expect(result.success).toBe(true);
      expect(result.data?.has_duplicates).toBe(true);
      expect(result.data?.potential_duplicates.map((d) => d.entity.id)).toEqual(
        [b.id]
      );
      const [match] = result.data?.potential_duplicates ?? [];
      expect(match.confidence_score).toBeGreaterThanOrEqual(0.65);
      expect(match.confidence_score).toBeLessThanOrEqual(1);
      const groups = w.raw
        .prepare('SELECT COUNT(*) AS n FROM duplicate_groups')
        .get() as { n: number };
      expect(groups.n).toBe(0);
    });
  });
});
