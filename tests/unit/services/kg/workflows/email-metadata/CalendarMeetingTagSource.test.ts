// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { calendarMeetingTagItems } from '../../../../../../src/services/kg/workflows/email-metadata/CalendarMeetingTagSource';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

function meeting(id: string, name: string | null, startAt?: string): Entity {
  return {
    id,
    type: 'Meeting',
    name,
    properties: startAt ? { startAt } : {},
    confidence: 1,
    is_current: 1,
    deleted_at: null,
  };
}

async function collect<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

function makeDeps(meetings: Entity[], participants: Record<string, string[]>) {
  return {
    entityService: {
      getEntitiesByType: vi.fn(async () => ({
        success: true,
        data: meetings,
      })),
    },
    relations: {
      // Canonical participated_in direction is contact -> meeting (#589):
      // the source queries by to_entity_id (meeting) and reads the contact
      // from from_entity_id.
      queryRelations: vi.fn(async (opts: Record<string, unknown>) => {
        const meetingId = String(opts.to_entity_id ?? '');
        const ids = participants[meetingId] ?? [];
        return {
          success: true,
          data: ids.map((cid, i) => ({
            id: `r-${meetingId}-${i}`,
            from_entity_id: cid,
            to_entity_id: meetingId,
            relation_type: 'participated_in',
          })),
        };
      }),
    },
  };
}

describe('calendarMeetingTagItems', () => {
  it('yields a resolved item per meeting with title + participant contacts', async () => {
    const deps = makeDeps(
      [meeting('m1', 'Project Falcon planning', '2026-06-02T09:00:00.000Z')],
      { m1: ['c-alice', 'c-bob'] }
    );
    const items = await collect(calendarMeetingTagItems(deps));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      sourceId: 'm1',
      subject: 'Project Falcon planning',
      sourcePlugin: 'calendar',
      occurredAt: '2026-06-02T09:00:00.000Z',
      contactIds: ['c-alice', 'c-bob'],
    });
  });

  it('skips meetings with no title', async () => {
    const deps = makeDeps([meeting('m1', '   ')], { m1: ['c-alice'] });
    expect(await collect(calendarMeetingTagItems(deps))).toHaveLength(0);
  });

  it('skips meetings with no matched participants', async () => {
    const deps = makeDeps([meeting('m1', 'Project Falcon')], {});
    expect(await collect(calendarMeetingTagItems(deps))).toHaveLength(0);
  });

  it('dedupes repeated participant contact ids', async () => {
    const deps = makeDeps([meeting('m1', 'Project Falcon')], {
      m1: ['c-alice', 'c-alice', 'c-bob'],
    });
    const items = await collect(calendarMeetingTagItems(deps));
    expect(items[0].contactIds).toEqual(['c-alice', 'c-bob']);
  });

  it('returns nothing when the meeting query fails', async () => {
    const deps = {
      entityService: {
        getEntitiesByType: vi.fn(async () => ({ success: false })),
      },
      relations: { queryRelations: vi.fn() },
    };
    expect(await collect(calendarMeetingTagItems(deps))).toHaveLength(0);
    expect(deps.relations.queryRelations).not.toHaveBeenCalled();
  });
});
