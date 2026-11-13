/**
 * TaskService against the real entity and relationship services and a real
 * SQLite schema (M9, AC-202..AC-206, AC-209).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { KG_SCHEMA } from '../../setup/testSchema';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../../helpers/facade-factory';
import { createTaskService } from '../../../src/services/kg/tasks/createTaskService';
import type { TaskService } from '../../../src/services/kg/tasks/TaskService';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';

const NOW = Date.UTC(2026, 2, 25, 14, 0);
const TODAY = Date.UTC(2026, 2, 24, 23, 0);
const DAY = 86400000;

describe('TaskService (real services, real SQLite)', () => {
  let db: InstanceType<typeof Database>;
  let entities: EntityServiceFacade;
  let relations: RelationshipServiceFacade;
  let service: TaskService;
  let anna: string;
  let acme: string;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(KG_SCHEMA);
    entities = createEntityServiceFacade(db);
    relations = createRelationshipServiceFacade(db);
    await entities.initialize();
    await relations.initialize();

    const contact = await entities.createEntity('Contact', {
      first_name: 'Anna',
      last_name: 'Smith',
    });
    const company = await entities.createEntity('Company', { name: 'Acme' });
    anna = contact.data!.id;
    acme = company.data!.id;

    service = createTaskService({
      kgEntityService: entities,
      kgRelationshipService: relations,
    })!;
  });

  afterEach(() => db.close());

  it('createTaskService returns null without the facades', () => {
    expect(createTaskService({})).toBeNull();
    expect(createTaskService({ kgEntityService: entities })).toBeNull();
  });

  it('creates a Task entity with its properties and task_for links', async () => {
    const task = await service.create({
      content: 'Call Anna',
      due_at: TODAY + DAY,
      due_has_time: true,
      reminder_at: TODAY + DAY - 3600000,
      record_ids: [anna, acme],
    });

    const row = db
      .prepare(
        'SELECT type, name, properties, is_current FROM entities WHERE id = ?'
      )
      .get(task.id) as any;
    expect(row.type).toBe('Task');
    expect(row.name).toBe('Call Anna');
    expect(row.is_current).toBe(1);
    expect(JSON.parse(row.properties)).toMatchObject({
      due_at: TODAY + DAY,
      due_has_time: true,
      reminder_at: TODAY + DAY - 3600000,
    });

    const links = db
      .prepare(
        "SELECT to_entity_id FROM relations WHERE from_entity_id = ? AND relation_type = 'task_for' AND is_current = 1"
      )
      .all(task.id) as Array<{ to_entity_id: string }>;
    expect(links.map((l) => l.to_entity_id).sort()).toEqual(
      [acme, anna].sort()
    );
  });

  it('rejects a link to a Tag through the relationship validator path', async () => {
    const tag = await entities.createEntity('Tag', { name: 'vip' });
    await expect(
      service.create({ content: 'x', record_ids: [tag.data!.id] })
    ).rejects.toThrow(/contacts and companies/i);
    const count = db
      .prepare("SELECT COUNT(*) AS c FROM entities WHERE type = 'Task'")
      .get() as { c: number };
    expect(count.c).toBe(0);
  });

  it('update: complete, clear a date, relink, then list reflects it', async () => {
    const task = await service.create({
      content: 'Send deck',
      due_at: TODAY,
      reminder_at: TODAY,
      record_ids: [anna],
    });

    const edited = await service.update({
      id: task.id,
      patch: { due_at: null, reminder_at: null, record_ids: [acme] },
    });
    expect(edited.due_at).toBeNull();
    expect(edited.reminder_at).toBeNull();
    expect(edited.record_ids).toEqual([acme]);

    const stored = JSON.parse(
      (
        db
          .prepare('SELECT properties FROM entities WHERE id = ?')
          .get(task.id) as any
      ).properties
    );
    expect(stored).not.toHaveProperty('due_at');
    expect(stored).not.toHaveProperty('reminder_at');

    await service.update({ id: task.id, patch: { completed: true } });
    expect(await service.list({ now: NOW, tz: 'Europe/Zurich' })).toEqual([]);
    const withDone = await service.list({
      include_completed: true,
      record_id: acme,
    });
    expect(withDone).toHaveLength(1);
    expect(withDone[0].completed_at).not.toBeNull();
  });

  it('delete soft-deletes the task and its links, and keeps the records', async () => {
    const task = await service.create({ content: 'x', record_ids: [anna] });
    await service.delete(task.id);

    expect(
      (
        db
          .prepare('SELECT is_current FROM entities WHERE id = ?')
          .get(task.id) as any
      ).is_current
    ).toBe(0);
    expect(
      (
        db
          .prepare(
            'SELECT COUNT(*) AS c FROM relations WHERE from_entity_id = ? AND is_current = 1'
          )
          .get(task.id) as any
      ).c
    ).toBe(0);
    expect(await service.list({ include_completed: true })).toEqual([]);
    expect(
      (
        db
          .prepare('SELECT is_current FROM entities WHERE id = ?')
          .get(anna) as any
      ).is_current
    ).toBe(1);
  });

  it('buckets tasks against a fixed clock and zone', async () => {
    await service.create({
      content: 'late',
      due_at: TODAY - DAY,
      record_ids: [],
    });
    await service.create({
      content: 'now',
      due_at: TODAY + 3600000,
      record_ids: [],
    });
    await service.create({
      content: 'soon',
      due_at: TODAY + 2 * DAY,
      record_ids: [],
    });
    await service.create({ content: 'whenever', record_ids: [] });

    const names = async (bucket: 'overdue' | 'today' | 'upcoming' | 'none') =>
      (await service.list({ bucket, now: NOW, tz: 'Europe/Zurich' })).map(
        (t) => t.content
      );
    expect(await names('overdue')).toEqual(['late']);
    expect(await names('today')).toEqual(['now']);
    expect(await names('upcoming')).toEqual(['soon']);
    expect(await names('none')).toEqual(['whenever']);
  });
});
