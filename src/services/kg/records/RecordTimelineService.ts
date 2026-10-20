// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11-3 (replica M4): the per-record activity timeline read model.
 *
 * Merges five sources into one stream sorted by
 * `(occurred_ms DESC, kind ASC, id ASC)`:
 *   interaction  → `contact_interactions` (email / calendar)
 *   meeting      → Meetings via `participated_in`
 *   note         → Notes via `has_note`
 *   field_update → `field_update` observations (ADR-0048 shape, read defensively:
 *                  no writer is on `dev` yet, and the ADR is still Proposed)
 *   merge        → `merge_history` rows targeting the record
 *
 * Pagination is keyset: the opaque cursor is the last returned event's key.
 * Each source is asked for at most `limit + 1` rows past that key, the results
 * are merged in memory, and `next_cursor` is set only when more remain. No new
 * table (architecture M4). `in_list` and Task events are deferred until those
 * types exist.
 */
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  RecordTimelineRepository,
  TimelineKeysetBound,
  TimelineSourceQuery,
} from '../../../repositories/RecordTimelineRepository';

/** Alphabetical, so `kind ASC` in the sort key is plain string order. */
export const TIMELINE_KINDS = [
  'field_update',
  'interaction',
  'meeting',
  'merge',
  'note',
] as const;

export type TimelineKind = (typeof TIMELINE_KINDS)[number];

export const TIMELINE_DEFAULT_LIMIT = 25;
export const TIMELINE_MAX_LIMIT = 100;

export interface InteractionEventData {
  interaction_type: string;
  source: string;
}
export interface MeetingEventData {
  meeting_id: string;
  title: string | null;
  is_cancelled: boolean;
}
export interface NoteEventData {
  note_id: string;
  title: string | null;
}
export interface FieldUpdateEventData {
  field: string | null;
  old_value: unknown;
  new_value: unknown;
  source: string | null;
  list_id: string | null;
}
export interface MergeEventData {
  merge_id: string;
  merged_count: number;
  source_entity_names: string[];
  merged_by: string;
  strategy: string | null;
  is_undone: boolean;
}

interface EventBase<K extends TimelineKind, D> {
  id: string;
  kind: K;
  /** ISO 8601 UTC. */
  occurred_at: string;
  data: D;
}

export type TimelineEvent =
  | EventBase<'interaction', InteractionEventData>
  | EventBase<'meeting', MeetingEventData>
  | EventBase<'note', NoteEventData>
  | EventBase<'field_update', FieldUpdateEventData>
  | EventBase<'merge', MergeEventData>;

export interface GetTimelineInput {
  entity_id: string;
  kinds?: TimelineKind[];
  before_cursor?: string;
  limit?: number;
}

export interface TimelinePage {
  events: TimelineEvent[];
  next_cursor: string | null;
}

export interface TimelineCursorKey {
  t: number;
  k: TimelineKind;
  i: string;
}

/** The repository surface the service needs (narrow, for test doubles). */
export type RecordTimelineReader = Pick<
  RecordTimelineRepository,
  | 'listInteractions'
  | 'listMeetings'
  | 'listNotes'
  | 'listFieldUpdates'
  | 'listMerges'
  | 'resolveEntityNames'
>;

interface Keyed {
  ms: number;
  event: TimelineEvent;
}

export function encodeTimelineCursor(key: TimelineCursorKey): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

/** Returns `null` for anything that is not a well-formed cursor. */
export function decodeTimelineCursor(cursor: string): TimelineCursorKey | null {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8')
    );
    if (!isRecord(parsed)) return null;
    const { t, k, i } = parsed;
    if (typeof t !== 'number' || !Number.isFinite(t)) return null;
    if (typeof i !== 'string') return null;
    if (!TIMELINE_KINDS.includes(k as TimelineKind)) return null;
    return { t, k: k as TimelineKind, i };
  } catch {
    return null;
  }
}

export class RecordTimelineService {
  constructor(private readonly repo: RecordTimelineReader) {}

  getTimeline(input: GetTimelineInput): ServiceResult<TimelinePage> {
    let cursor: TimelineCursorKey | null = null;
    if (input.before_cursor !== undefined) {
      cursor = decodeTimelineCursor(input.before_cursor);
      if (!cursor) {
        return {
          success: false,
          error: 'Invalid timeline cursor',
          code: 'INVALID_CURSOR',
        };
      }
    }
    const limit = clampLimit(input.limit);
    const kinds =
      input.kinds && input.kinds.length > 0
        ? TIMELINE_KINDS.filter((k) => input.kinds!.includes(k))
        : [...TIMELINE_KINDS];

    try {
      const merged: Keyed[] = [];
      for (const kind of kinds) {
        const query: TimelineSourceQuery = {
          entity_id: input.entity_id,
          limit: limit + 1,
          bound: cursor ? boundFor(kind, cursor) : undefined,
        };
        merged.push(...this.readSource(kind, query));
      }
      merged.sort(compareKeyed);
      const page = merged.slice(0, limit);
      const last = page.at(-1);
      const next_cursor =
        merged.length > limit && last
          ? encodeTimelineCursor({
              t: last.ms,
              k: last.event.kind,
              i: last.event.id,
            })
          : null;
      return {
        success: true,
        data: { events: page.map((k) => k.event), next_cursor },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private readSource(kind: TimelineKind, q: TimelineSourceQuery): Keyed[] {
    switch (kind) {
      case 'interaction':
        return this.repo.listInteractions(q).map((r) =>
          keyed(r.occurred_ms, {
            id: r.id,
            kind,
            occurred_at: iso(r.occurred_ms),
            data: { interaction_type: r.interaction_type, source: r.source },
          })
        );
      case 'meeting':
        return this.repo.listMeetings(q).map((r) =>
          keyed(r.occurred_ms, {
            id: r.id,
            kind,
            occurred_at: iso(r.occurred_ms),
            data: {
              meeting_id: r.id,
              title: r.title,
              is_cancelled: r.is_cancelled === 1,
            },
          })
        );
      case 'note':
        return this.repo.listNotes(q).map((r) =>
          keyed(r.occurred_ms, {
            id: r.id,
            kind,
            occurred_at: iso(r.occurred_ms),
            data: { note_id: r.id, title: r.title },
          })
        );
      case 'field_update':
        return this.repo.listFieldUpdates(q).map((r) =>
          keyed(r.occurred_ms, {
            id: r.id,
            kind,
            occurred_at: iso(r.occurred_ms),
            data: parseFieldUpdate(r.data),
          })
        );
      case 'merge':
        return this.readMerges(q);
    }
  }

  private readMerges(q: TimelineSourceQuery): Keyed[] {
    const rows = this.repo.listMerges(q).map((r) => ({
      row: r,
      sourceIds: parseStringArray(r.source_entity_ids),
    }));
    const names = this.repo.resolveEntityNames([
      ...new Set(rows.flatMap((r) => r.sourceIds)),
    ]);
    return rows.map(({ row, sourceIds }) =>
      keyed(row.occurred_ms, {
        id: row.id,
        kind: 'merge',
        occurred_at: iso(row.occurred_ms),
        data: {
          merge_id: row.id,
          merged_count: sourceIds.length,
          source_entity_names: sourceIds
            .map((id) => names[id])
            .filter((n): n is string => typeof n === 'string'),
          merged_by: row.merged_by,
          strategy: row.merge_strategy,
          is_undone: row.is_undone === 1,
        },
      })
    );
  }
}

function keyed(ms: number, event: TimelineEvent): Keyed {
  return { ms, event };
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isInteger(limit)) {
    return TIMELINE_DEFAULT_LIMIT;
  }
  return Math.min(Math.max(limit, 1), TIMELINE_MAX_LIMIT);
}

/** How a source of `kind` sees the cursor: see `TimelineKeysetBound.mode`. */
function boundFor(
  kind: TimelineKind,
  cursor: TimelineCursorKey
): TimelineKeysetBound {
  let mode: TimelineKeysetBound['mode'] = 'tie';
  if (kind < cursor.k) mode = 'lt';
  else if (kind > cursor.k) mode = 'lte';
  return { ts_ms: cursor.t, id: cursor.i, mode };
}

function compareKeyed(a: Keyed, b: Keyed): number {
  if (a.ms !== b.ms) return b.ms - a.ms;
  if (a.event.kind !== b.event.kind)
    return a.event.kind < b.event.kind ? -1 : 1;
  if (a.event.id === b.event.id) return 0;
  return a.event.id < b.event.id ? -1 : 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function safeJson(text: string | null): unknown {
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** ADR-0048 payload; every key is optional on read and degrades to null. */
function parseFieldUpdate(raw: string | null): FieldUpdateEventData {
  const data = safeJson(raw);
  const obj = isRecord(data) ? data : {};
  return {
    field: stringOrNull(obj.field),
    old_value: obj.old_value ?? null,
    new_value: obj.new_value ?? null,
    source: stringOrNull(obj.source),
    list_id: stringOrNull(obj.list_id),
  };
}

function parseStringArray(raw: string): string[] {
  const data = safeJson(raw);
  return Array.isArray(data)
    ? data.filter((v): v is string => typeof v === 'string')
    : [];
}
