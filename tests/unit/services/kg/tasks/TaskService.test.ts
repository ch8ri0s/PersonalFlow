/**
 * TaskService (M9, AC-202..AC-205). Uses an in-memory fake of the entity and
 * relationship ports; the real-database wiring is covered by
 * tests/integration/kg/TaskService.integration.test.ts.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { TaskService } from '../../../../../src/services/kg/tasks/TaskService';
import { ValidationError, ServiceError } from '../../../../../src/utils/errors';
import { createFakeTaskGraph } from './helpers/fakeTaskGraph';

const TZ = 'Europe/Zurich';
// Wed 2026-03-25 15:00 Zurich
const NOW = Date.UTC(2026, 2, 25, 14, 0);
const TODAY = Date.UTC(2026, 2, 24, 23, 0); // local midnight
const DAY = 86400000;

describe('TaskService', () => {
  let graph: ReturnType<typeof createFakeTaskGraph>;
  let service: TaskService;
  let anna: string;
  let acme: string;
  let tag: string;

  beforeEach(() => {
    graph = createFakeTaskGraph();
    anna = graph.seed('Contact', 'Anna Smith');
    acme = graph.seed('Company', 'Acme');
    tag = graph.seed('Tag', 'vip');
    service = new TaskService({
      entityService: graph.entityService,
      relationshipService: graph.relationshipService,
      now: () => NOW,
      timeZone: () => TZ,
    });
  });

  const taskRelations = () =>
    [...graph.relations.values()].filter(
      (r) => r.relation_type === 'task_for' && r.is_current === 1
    );

  describe('create (AC-202)', () => {
    it('creates a Task entity and one task_for relation per record', async () => {
      const task = await service.create({
        content: '  Call Anna  ',
        due_at: TODAY + DAY,
        due_has_time: false,
        reminder_at: TODAY + DAY + 3600000,
        record_ids: [anna, acme],
      });

      expect(task).toMatchObject({
        content: 'Call Anna',
        due_at: TODAY + DAY,
        due_has_time: false,
        completed_at: null,
        reminder_at: TODAY + DAY + 3600000,
      });
      expect(task.record_ids.sort()).toEqual([acme, anna].sort());

      const entity = graph.entities.get(task.id)!;
      expect(entity.type).toBe('Task');
      expect(entity.name).toBe('Call Anna');
      expect(
        taskRelations().map((r) => [r.from_entity_id, r.to_entity_id])
      ).toEqual(
        expect.arrayContaining([
          [task.id, anna],
          [task.id, acme],
        ])
      );
    });

    it('returns the due bucket against the service clock and zone', async () => {
      const late = await service.create({
        content: 'late',
        due_at: TODAY - DAY,
        record_ids: [],
      });
      const now = await service.create({
        content: 'now',
        due_at: TODAY + 3600000,
        record_ids: [],
      });
      const soon = await service.create({
        content: 'soon',
        due_at: TODAY + 2 * DAY,
        record_ids: [],
      });
      const none = await service.create({ content: 'none', record_ids: [] });
      expect([late, now, soon, none].map((t) => t.bucket)).toEqual([
        'overdue',
        'today',
        'upcoming',
        'none',
      ]);
    });

    it('defaults: no due date, due_has_time false, no records allowed', async () => {
      const task = await service.create({ content: 'Think', record_ids: [] });
      expect(task).toMatchObject({
        due_at: null,
        due_has_time: false,
        reminder_at: null,
        completed_at: null,
        record_ids: [],
      });
    });

    it('links a duplicated record id only once', async () => {
      const task = await service.create({
        content: 'x',
        record_ids: [anna, anna],
      });
      expect(task.record_ids).toEqual([anna]);
      expect(taskRelations()).toHaveLength(1);
    });

    it.each([
      ['empty content', { content: '   ', record_ids: [] }],
      [
        'content over 2000 chars',
        { content: 'x'.repeat(2001), record_ids: [] },
      ],
      ['fractional due_at', { content: 'x', due_at: 1.5, record_ids: [] }],
      [
        'non-finite reminder_at',
        { content: 'x', reminder_at: NaN, record_ids: [] },
      ],
    ])('rejects %s without writing', async (_label, input) => {
      await expect(service.create(input as any)).rejects.toBeInstanceOf(
        ValidationError
      );
      expect(graph.entityService.createEntity).not.toHaveBeenCalled();
    });

    it('rejects an unknown record id without writing', async () => {
      await expect(
        service.create({ content: 'x', record_ids: ['nope'] })
      ).rejects.toThrow(/record/i);
      expect(graph.entityService.createEntity).not.toHaveBeenCalled();
    });

    it('rejects a record that is not a Contact or Company', async () => {
      await expect(
        service.create({ content: 'x', record_ids: [tag] })
      ).rejects.toBeInstanceOf(ValidationError);
      expect(graph.entityService.createEntity).not.toHaveBeenCalled();
    });

    it('rolls back the entity and relations when a link fails', async () => {
      let calls = 0;
      const original =
        graph.relationshipService.createRelation.getMockImplementation()!;
      graph.relationshipService.createRelation.mockImplementation(async (o) => {
        calls += 1;
        if (calls === 2) return { success: false, error: 'boom' } as any;
        return original(o);
      });

      await expect(
        service.create({ content: 'x', record_ids: [anna, acme] })
      ).rejects.toThrow(/boom|link/i);

      expect(taskRelations()).toHaveLength(0);
      expect(
        [...graph.entities.values()].filter(
          (e) => e.type === 'Task' && e.is_current === 1
        )
      ).toHaveLength(0);
    });

    it('surfaces an entity creation failure', async () => {
      graph.entityService.createEntity.mockResolvedValueOnce({
        success: false,
        error: 'disk full',
      } as any);
      await expect(
        service.create({ content: 'x', record_ids: [] })
      ).rejects.toThrow('disk full');
    });
  });

  describe('update (AC-203)', () => {
    it('edits content and dates', async () => {
      const t = await service.create({ content: 'old', record_ids: [anna] });
      const updated = await service.update({
        id: t.id,
        patch: {
          content: 'new',
          due_at: TODAY,
          due_has_time: true,
          reminder_at: TODAY + 1000,
        },
      });
      expect(updated).toMatchObject({
        content: 'new',
        due_at: TODAY,
        due_has_time: true,
        reminder_at: TODAY + 1000,
      });
      expect(graph.entities.get(t.id)!.name).toBe('new');
    });

    it('null clears a due date and a reminder', async () => {
      const t = await service.create({
        content: 'x',
        due_at: TODAY,
        reminder_at: TODAY,
        record_ids: [],
      });
      const updated = await service.update({
        id: t.id,
        patch: { due_at: null, reminder_at: null },
      });
      expect(updated.due_at).toBeNull();
      expect(updated.reminder_at).toBeNull();
    });

    it('completes with the current time and uncompletes', async () => {
      const t = await service.create({ content: 'x', record_ids: [] });
      const done = await service.update({
        id: t.id,
        patch: { completed: true },
      });
      expect(done.completed_at).toBe(NOW);
      const undone = await service.update({
        id: t.id,
        patch: { completed: false },
      });
      expect(undone.completed_at).toBeNull();
    });

    it('relinks: removed links are soft-deleted, new ones created, kept ones untouched', async () => {
      const t = await service.create({ content: 'x', record_ids: [anna] });
      const keptRelId = taskRelations()[0].id;

      const updated = await service.update({
        id: t.id,
        patch: { record_ids: [anna, acme] },
      });
      expect(updated.record_ids.sort()).toEqual([acme, anna].sort());
      expect(graph.relations.get(keptRelId)!.is_current).toBe(1);

      const again = await service.update({
        id: t.id,
        patch: { record_ids: [acme] },
      });
      expect(again.record_ids).toEqual([acme]);
      expect(graph.relations.get(keptRelId)!.is_current).toBe(0);
    });

    it('rejects relinking to a non Contact/Company record', async () => {
      const t = await service.create({ content: 'x', record_ids: [anna] });
      await expect(
        service.update({ id: t.id, patch: { record_ids: [tag] } })
      ).rejects.toBeInstanceOf(ValidationError);
      expect(
        (await service.list({})).find((x) => x.id === t.id)!.record_ids
      ).toEqual([anna]);
    });

    it('rejects invalid content', async () => {
      const t = await service.create({ content: 'x', record_ids: [] });
      await expect(
        service.update({ id: t.id, patch: { content: ' ' } })
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it('NOT_FOUND for a missing id or a non-Task entity', async () => {
      await expect(
        service.update({ id: 'missing', patch: { completed: true } })
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(
        service.update({ id: anna, patch: { completed: true } })
      ).rejects.toBeInstanceOf(ServiceError);
    });
  });

  describe('delete (AC-204)', () => {
    it('soft-deletes the task and its relations', async () => {
      const t = await service.create({
        content: 'x',
        record_ids: [anna, acme],
      });
      await service.delete(t.id);
      expect(graph.entities.get(t.id)!.is_current).toBe(0);
      expect(taskRelations()).toHaveLength(0);
      expect(await service.list({ include_completed: true })).toEqual([]);
    });

    it('NOT_FOUND for a missing id or a non-Task entity', async () => {
      await expect(service.delete('missing')).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      await expect(service.delete(anna)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
      expect(graph.entities.get(anna)!.is_current).toBe(1);
    });
  });

  describe('list (AC-205)', () => {
    let overdue: string;
    let today: string;
    let upcoming: string;
    let none: string;
    let done: string;

    beforeEach(async () => {
      overdue = (
        await service.create({
          content: 'overdue',
          due_at: TODAY - DAY,
          record_ids: [anna],
        })
      ).id;
      today = (
        await service.create({
          content: 'today',
          due_at: TODAY + 3600000,
          due_has_time: true,
          record_ids: [acme],
        })
      ).id;
      upcoming = (
        await service.create({
          content: 'upcoming',
          due_at: TODAY + 2 * DAY,
          record_ids: [anna],
        })
      ).id;
      none = (await service.create({ content: 'none', record_ids: [] })).id;
      done = (
        await service.create({
          content: 'done',
          due_at: TODAY - DAY,
          record_ids: [anna],
        })
      ).id;
      await service.update({ id: done, patch: { completed: true } });
    });

    const ids = async (f: Parameters<TaskService['list']>[0]) =>
      (await service.list(f)).map((t) => t.id);

    it('excludes completed tasks by default, sorted by due date (nulls last)', async () => {
      expect(await ids({})).toEqual([overdue, today, upcoming, none]);
    });

    it('include_completed adds completed tasks', async () => {
      expect(await ids({ include_completed: true })).toEqual(
        expect.arrayContaining([overdue, today, upcoming, none, done])
      );
    });

    it.each([
      ['overdue', () => [overdue]],
      ['today', () => [today]],
      ['upcoming', () => [upcoming]],
      ['none', () => [none]],
    ])('bucket %s', async (bucket, expected) => {
      expect(await ids({ bucket: bucket as any })).toEqual(expected());
    });

    it('bucket + include_completed keeps completed tasks in their bucket', async () => {
      expect(
        (await ids({ bucket: 'overdue', include_completed: true })).sort()
      ).toEqual([done, overdue].sort());
    });

    it('record_id restricts to tasks linked to that record', async () => {
      expect((await ids({ record_id: anna })).sort()).toEqual(
        [overdue, upcoming].sort()
      );
      expect(await ids({ record_id: acme })).toEqual([today]);
    });

    it('every listed task carries its bucket', async () => {
      const listed = await service.list({ include_completed: true });
      const byId = new Map(listed.map((t) => [t.id, t.bucket]));
      expect(byId.get(overdue)).toBe('overdue');
      expect(byId.get(today)).toBe('today');
      expect(byId.get(upcoming)).toBe('upcoming');
      expect(byId.get(none)).toBe('none');
    });

    it('explicit now/tz override the service clock', async () => {
      const far = Date.UTC(2026, 5, 1, 10, 0);
      expect(await ids({ bucket: 'overdue', now: far, tz: TZ })).toEqual([
        overdue,
        today,
        upcoming,
      ]);
    });

    it('never lists a deleted task', async () => {
      await service.delete(today);
      expect(await ids({})).not.toContain(today);
    });
  });
});
