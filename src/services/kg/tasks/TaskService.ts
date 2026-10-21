// SPDX-License-Identifier: EUPL-1.2
/**
 * TaskService (M9): a Task is an entity (`type='Task'`, name = content) linked
 * to its records by `task_for` relations (Task -> Contact | Company).
 *
 * Services throw (AD-6): `ValidationError` for bad input, `ServiceError` with
 * code `NOT_FOUND` for a missing task. The IPC handler wraps them in a
 * `ServiceResult` and broadcasts `kg:change`.
 *
 * Properties on the entity: `due_at` (ms), `due_has_time`, `completed_at`
 * (ms), `reminder_at` (ms). Absent = null (the entity layer drops nulls).
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../types/kg/entity.types';
import { ServiceError, ValidationError } from '../../../utils/errors';
import { bucketFor, type DueBucket } from './taskBuckets';

export const TASK_ENTITY_TYPE = 'Task' as const;
export const TASK_RELATION_TYPE = 'task_for';
export const MAX_TASK_CONTENT_LENGTH = 2000;
const LINKABLE_TYPES = new Set(['Contact', 'Company']);
const MAX_TASKS = 5000;

export interface TaskRecord {
  id: string;
  content: string;
  due_at: number | null;
  due_has_time: boolean;
  completed_at: number | null;
  reminder_at: number | null;
  record_ids: string[];
  /** Calendar-day bucket against the service clock and zone at read time. */
  bucket: DueBucket;
  created_at?: string;
  updated_at?: string;
}

export interface CreateTaskInput {
  content: string;
  due_at?: number | null;
  due_has_time?: boolean;
  reminder_at?: number | null;
  record_ids: string[];
}

export interface TaskPatch {
  content?: string;
  due_at?: number | null;
  due_has_time?: boolean;
  reminder_at?: number | null;
  /** true = complete now, false = uncomplete. */
  completed?: boolean;
  /** Replaces the set of linked records. */
  record_ids?: string[];
}

export interface ListTasksInput {
  bucket?: DueBucket;
  record_id?: string;
  include_completed?: boolean;
  /** UTC ms; defaults to the service clock. */
  now?: number;
  /** IANA zone; defaults to the service zone. */
  tz?: string;
}

/** Narrow ports so the service is testable without the real facades. */
export interface TaskEntityPort {
  createEntity(
    type: string,
    data: Record<string, unknown>
  ): Promise<ServiceResult<Entity>>;
  getEntity(id: string): Promise<ServiceResult<Entity | null>>;
  updateEntity(
    id: string,
    updates: { name?: string; properties?: Record<string, unknown> }
  ): Promise<ServiceResult<Entity>>;
  deleteEntity(id: string): Promise<ServiceResult<unknown>>;
  batchGet(ids: string[]): Promise<ServiceResult<Entity[]>>;
  searchEntities(
    filters: { type: typeof TASK_ENTITY_TYPE },
    options?: { limit?: number }
  ): Promise<ServiceResult<Entity[]>>;
}

interface TaskRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
}

export interface TaskRelationPort {
  createRelation(options: {
    from: string;
    to: string;
    type: string;
    properties?: Record<string, unknown>;
  }): Promise<ServiceResult<TaskRelation>>;
  deleteRelation(id: string): Promise<ServiceResult<unknown>>;
  queryRelations(options: {
    from_entity_id?: string;
    to_entity_id?: string;
    relation_type?: string;
    limit?: number;
  }): Promise<ServiceResult<TaskRelation[]>>;
}

export interface TaskServiceDeps {
  entityService: TaskEntityPort;
  relationshipService: TaskRelationPort;
  now?: () => number;
  timeZone?: () => string;
}

function unwrap<T>(result: ServiceResult<T>, what: string): T {
  if (!result.success || result.data === undefined) {
    throw new ServiceError(result.error || `${what} failed`, 'SERVICE_ERROR');
  }
  return result.data;
}

function ensureOk(result: ServiceResult<unknown>, what: string): void {
  if (!result.success) {
    throw new ServiceError(result.error || `${what} failed`, 'SERVICE_ERROR');
  }
}

function validateContent(raw: unknown): string {
  const content = typeof raw === 'string' ? raw.trim() : '';
  if (content.length === 0) {
    throw new ValidationError('Task content is required', { field: 'content' });
  }
  if (content.length > MAX_TASK_CONTENT_LENGTH) {
    throw new ValidationError(
      `Task content is limited to ${MAX_TASK_CONTENT_LENGTH} characters`,
      { field: 'content' }
    );
  }
  return content;
}

function validateTimestamp(
  field: string,
  value: number | null | undefined
): number | null | undefined {
  if (value === undefined || value === null) return value;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ValidationError(`${field} must be a millisecond timestamp`, {
      field,
    });
  }
  return value;
}

/**
 * Runs `step` for each item strictly one after another. Task writes go
 * through the single-writer graph services, and create() rolls back exactly
 * the relations already written, so these writes must never run concurrently.
 */
function inSequence<T>(
  items: readonly T[],
  step: (item: T) => Promise<void>
): Promise<void> {
  return items.reduce<Promise<void>>(
    (previous, item) => previous.then(() => step(item)),
    Promise.resolve()
  );
}

export class TaskService {
  private readonly entities: TaskEntityPort;
  private readonly relations: TaskRelationPort;
  private readonly now: () => number;
  private readonly timeZone: () => string;

  constructor(deps: TaskServiceDeps) {
    this.entities = deps.entityService;
    this.relations = deps.relationshipService;
    this.now = deps.now ?? (() => Date.now());
    this.timeZone =
      deps.timeZone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  }

  async create(input: CreateTaskInput): Promise<TaskRecord> {
    const content = validateContent(input.content);
    const dueAt = validateTimestamp('due_at', input.due_at);
    const reminderAt = validateTimestamp('reminder_at', input.reminder_at);
    const recordIds = [...new Set(input.record_ids ?? [])];
    await this.assertLinkable(recordIds);

    const data: Record<string, unknown> = {
      name: content,
      due_has_time: input.due_has_time ?? false,
    };
    if (dueAt !== undefined && dueAt !== null) data.due_at = dueAt;
    if (reminderAt !== undefined && reminderAt !== null) {
      data.reminder_at = reminderAt;
    }

    const entity = unwrap(
      await this.entities.createEntity(TASK_ENTITY_TYPE, data),
      'Creating the task'
    );

    const createdRelationIds: string[] = [];
    try {
      await inSequence(recordIds, async (recordId) => {
        const rel = unwrap(
          await this.relations.createRelation({
            from: entity.id,
            to: recordId,
            type: TASK_RELATION_TYPE,
          }),
          'Linking the task'
        );
        createdRelationIds.push(rel.id);
      });
    } catch (error) {
      await this.rollback(entity.id, createdRelationIds);
      throw error;
    }

    return this.toRecord(entity, recordIds);
  }

  async update(input: { id: string; patch: TaskPatch }): Promise<TaskRecord> {
    const entity = await this.requireTask(input.id);
    const { patch } = input;

    const properties: Record<string, unknown> = {};
    let name: string | undefined;

    if (patch.content !== undefined) {
      name = validateContent(patch.content);
      properties.name = name;
    }
    if (patch.due_at !== undefined) {
      properties.due_at = validateTimestamp('due_at', patch.due_at);
    }
    if (patch.reminder_at !== undefined) {
      properties.reminder_at = validateTimestamp(
        'reminder_at',
        patch.reminder_at
      );
    }
    if (patch.due_has_time !== undefined) {
      properties.due_has_time = patch.due_has_time;
    }
    if (patch.completed !== undefined) {
      properties.completed_at = patch.completed ? this.now() : null;
    }

    const recordIds =
      patch.record_ids === undefined
        ? undefined
        : [...new Set(patch.record_ids)];
    if (recordIds) await this.assertLinkable(recordIds);

    let current = entity;
    if (name !== undefined || Object.keys(properties).length > 0) {
      current = unwrap(
        await this.entities.updateEntity(entity.id, {
          ...(name === undefined ? {} : { name }),
          properties,
        }),
        'Updating the task'
      );
    }

    const linked = recordIds
      ? await this.relink(entity.id, recordIds)
      : await this.linkedRecordIds(entity.id);
    return this.toRecord(current, linked);
  }

  async delete(id: string): Promise<void> {
    const entity = await this.requireTask(id);
    const links = await this.taskLinks(entity.id);
    await inSequence(links, async (link) => {
      ensureOk(await this.relations.deleteRelation(link.id), 'Unlinking');
    });
    ensureOk(await this.entities.deleteEntity(entity.id), 'Deleting the task');
  }

  async get(id: string): Promise<TaskRecord> {
    const entity = await this.requireTask(id);
    return this.toRecord(entity, await this.linkedRecordIds(entity.id));
  }

  async list(filter: ListTasksInput = {}): Promise<TaskRecord[]> {
    const now = filter.now ?? this.now();
    const tz = filter.tz ?? this.timeZone();

    const entities = unwrap(
      await this.entities.searchEntities(
        { type: TASK_ENTITY_TYPE },
        { limit: MAX_TASKS }
      ),
      'Listing tasks'
    );
    const allLinks = unwrap(
      await this.relations.queryRelations({
        relation_type: TASK_RELATION_TYPE,
        limit: MAX_TASKS * 20,
      }),
      'Listing task links'
    );
    const byTask = new Map<string, string[]>();
    for (const link of allLinks) {
      const list = byTask.get(link.from_entity_id) ?? [];
      list.push(link.to_entity_id);
      byTask.set(link.from_entity_id, list);
    }

    return entities
      .map((e) => this.toRecord(e, byTask.get(e.id) ?? []))
      .filter((t) => filter.include_completed || t.completed_at === null)
      .filter(
        (t) => !filter.record_id || t.record_ids.includes(filter.record_id)
      )
      .filter((t) => !filter.bucket || bucketFor(t, now, tz) === filter.bucket)
      .sort(compareByDue);
  }

  // ───────────────────────── internals ─────────────────────────

  private async requireTask(id: string): Promise<Entity> {
    const result = await this.entities.getEntity(id);
    const entity = result.success ? result.data : null;
    if (entity?.type !== TASK_ENTITY_TYPE) {
      throw new ServiceError(`Task ${id} not found`, 'NOT_FOUND');
    }
    return entity;
  }

  private async assertLinkable(recordIds: string[]): Promise<void> {
    if (recordIds.length === 0) return;
    const found = unwrap(
      await this.entities.batchGet(recordIds),
      'Checking records'
    );
    const byId = new Map(found.map((e) => [e.id, e]));
    for (const id of recordIds) {
      const record = byId.get(id);
      if (!record) {
        throw new ValidationError(`Record ${id} does not exist`, {
          field: 'record_ids',
        });
      }
      if (!LINKABLE_TYPES.has(record.type)) {
        throw new ValidationError(
          'Tasks can only be linked to contacts and companies',
          { field: 'record_ids' }
        );
      }
    }
  }

  private async taskLinks(taskId: string): Promise<TaskRelation[]> {
    return unwrap(
      await this.relations.queryRelations({
        from_entity_id: taskId,
        relation_type: TASK_RELATION_TYPE,
      }),
      'Reading task links'
    );
  }

  private async linkedRecordIds(taskId: string): Promise<string[]> {
    return (await this.taskLinks(taskId)).map((l) => l.to_entity_id);
  }

  private async relink(taskId: string, wanted: string[]): Promise<string[]> {
    const existing = await this.taskLinks(taskId);
    const wantedSet = new Set(wanted);
    const have = new Set(existing.map((l) => l.to_entity_id));

    await inSequence(
      existing.filter((link) => !wantedSet.has(link.to_entity_id)),
      async (link) => {
        ensureOk(await this.relations.deleteRelation(link.id), 'Unlinking');
      }
    );
    await inSequence(
      wanted.filter((recordId) => !have.has(recordId)),
      async (recordId) => {
        unwrap(
          await this.relations.createRelation({
            from: taskId,
            to: recordId,
            type: TASK_RELATION_TYPE,
          }),
          'Linking the task'
        );
      }
    );

    return wanted;
  }

  private async rollback(taskId: string, relationIds: string[]): Promise<void> {
    await inSequence(relationIds, async (id) => {
      await this.relations.deleteRelation(id).catch(() => undefined);
    });
    await this.entities.deleteEntity(taskId).catch(() => undefined);
  }

  private toRecord(
    entity: Entity,
    recordIds: string[],
    clock?: { now: number; tz: string }
  ): TaskRecord {
    const p = entity.properties ?? {};
    const dueAt = typeof p.due_at === 'number' ? p.due_at : null;
    const { now, tz } = clock ?? { now: this.now(), tz: this.timeZone() };
    return {
      id: entity.id,
      content: entity.name ?? '',
      due_at: dueAt,
      due_has_time: p.due_has_time === true,
      completed_at: typeof p.completed_at === 'number' ? p.completed_at : null,
      reminder_at: typeof p.reminder_at === 'number' ? p.reminder_at : null,
      record_ids: recordIds,
      bucket: bucketFor({ due_at: dueAt }, now, tz),
      created_at: entity.created_at,
      updated_at: entity.updated_at,
    };
  }
}

function compareByDue(a: TaskRecord, b: TaskRecord): number {
  if (a.due_at === b.due_at) {
    return (a.created_at ?? '').localeCompare(b.created_at ?? '');
  }
  if (a.due_at === null) return 1;
  if (b.due_at === null) return -1;
  return a.due_at - b.due_at;
}
