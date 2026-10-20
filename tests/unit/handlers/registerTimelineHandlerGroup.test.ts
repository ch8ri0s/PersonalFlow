// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11-3: the timeline handler group wires RecordTimelineService over the
 * real repository when a db (or RepositoryManager) is present, and degrades to
 * SERVICE_UNAVAILABLE when neither is.
 */
import { describe, it, expect, vi } from 'vitest';
vi.unmock('better-sqlite3');

import { registerTimelineHandlerGroup } from '../../../src/electron/handlers/registerHandlerGroups';
import { RepositoryManager } from '../../../src/repositories/RepositoryManager';
import { makeMockFactory as makeKit } from './helpers/handlerTestKit';
import {
  createTimelineDb,
  makeDbAccess,
  TimelineSeeder,
} from '../repositories/helpers/timelineSchema';

/** registerAndLog reads factory metrics, which the shared kit leaves unset. */
function makeMockFactory() {
  const kit = makeKit();
  (kit.factory.getMetrics as ReturnType<typeof vi.fn>).mockReturnValue({
    totalHandlers: 0,
  });
  return kit;
}

describe('registerTimelineHandlerGroup (Story 11-3)', () => {
  it('serves kg:timeline:get from the database', async () => {
    const rawDb = await createTimelineDb();
    const seed = new TimelineSeeder(rawDb);
    const contactId = seed.entity({ type: 'Contact', name: 'Ada' });
    seed.interaction({
      id: 'i1',
      contact_id: contactId,
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-01-01T00:00:00.000Z',
      source_ref: 'm1',
    });
    const { factory, registeredHandlers } = makeMockFactory();

    registerTimelineHandlerGroup(factory, { db: makeDbAccess(rawDb) } as never);

    const { handler } = registeredHandlers.get('kg:timeline:get');
    const result = await handler({ entity_id: contactId, limit: 25 });
    expect(result.success).toBe(true);
    expect(result.data.events.map((e: { id: string }) => e.id)).toEqual(['i1']);
    rawDb.close();
  });

  it('prefers the RepositoryManager-owned repository', async () => {
    const rawDb = await createTimelineDb();
    const rm = new RepositoryManager(makeDbAccess(rawDb));
    await rm.initialize();
    const spy = vi.spyOn(rm, 'getRecordTimelineRepository');
    const { factory, registeredHandlers } = makeMockFactory();

    registerTimelineHandlerGroup(factory, { repositoryManager: rm } as never);

    expect(spy).toHaveBeenCalledTimes(1);
    const { handler } = registeredHandlers.get('kg:timeline:get');
    const result = await handler({ entity_id: 'nobody', limit: 25 });
    expect(result).toEqual({
      success: true,
      data: { events: [], next_cursor: null },
    });
    rawDb.close();
  });

  it('registers an unavailable handler without a database', async () => {
    const { factory, registeredHandlers } = makeMockFactory();
    registerTimelineHandlerGroup(factory, {} as never);
    const { handler } = registeredHandlers.get('kg:timeline:get');
    const result = await handler({ entity_id: 'c1', limit: 25 });
    expect(result.code).toBe('SERVICE_UNAVAILABLE');
  });
});
