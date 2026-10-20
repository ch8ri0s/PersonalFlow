// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11-3: `kg:timeline:get` handler. The handler validates the input,
 * delegates to RecordTimelineService and stays free of logic of its own.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerTimelineHandlers } from '../../../src/electron/handlers/migrated/timelineHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { TimelineHandlerServices } from '../../../src/electron/handlers/migrated/timeline-services.types';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('Timeline IPC handlers (Story 11-3)', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, any>;
  let services: TimelineHandlerServices;
  const page = { events: [], next_cursor: null };

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());
    services = {
      recordTimelineService: {
        getTimeline: vi.fn().mockReturnValue({ success: true, data: page }),
      } as any,
    };
    registerTimelineHandlers(factory, services);
  });

  it('registers exactly kg:timeline:get', () => {
    expectRegisteredChannels(factory, ['kg:timeline:get']);
  });

  describe('schema (AC-005)', () => {
    const parse = (input: unknown) =>
      registeredHandlers.get('kg:timeline:get').schema.safeParse(input);

    it('requires a non-empty entity_id', () => {
      expect(parse({}).success).toBe(false);
      expect(parse({ entity_id: '' }).success).toBe(false);
      expect(parse({ entity_id: 'c1' }).success).toBe(true);
    });

    it('bounds limit to an integer in 1..100', () => {
      expect(parse({ entity_id: 'c1', limit: 0 }).success).toBe(false);
      expect(parse({ entity_id: 'c1', limit: 101 }).success).toBe(false);
      expect(parse({ entity_id: 'c1', limit: 2.5 }).success).toBe(false);
      expect(parse({ entity_id: 'c1', limit: 100 }).success).toBe(true);
      expect(parse({ entity_id: 'c1', limit: 1 }).success).toBe(true);
    });

    it('defaults limit to 25', () => {
      expect(parse({ entity_id: 'c1' }).data.limit).toBe(25);
    });

    it('accepts only known kinds', () => {
      expect(parse({ entity_id: 'c1', kinds: ['note', 'merge'] }).success).toBe(
        true
      );
      expect(parse({ entity_id: 'c1', kinds: ['task'] }).success).toBe(false);
    });

    it('requires a non-empty before_cursor when present', () => {
      expect(parse({ entity_id: 'c1', before_cursor: '' }).success).toBe(false);
      expect(parse({ entity_id: 'c1', before_cursor: 'abc' }).success).toBe(
        true
      );
    });
  });

  it('returns SERVICE_UNAVAILABLE when the service is not wired (AC-007)', async () => {
    registerTimelineHandlers(factory, {});
    const { handler } = registeredHandlers.get('kg:timeline:get');
    await expect(handler({ entity_id: 'c1', limit: 25 })).resolves.toEqual({
      success: false,
      error: 'Timeline service not available',
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('delegates the parsed params and returns the service result', async () => {
    const { handler } = registeredHandlers.get('kg:timeline:get');
    const params = {
      entity_id: 'c1',
      kinds: ['note'],
      before_cursor: 'abc',
      limit: 10,
    };
    await expect(handler(params)).resolves.toEqual({
      success: true,
      data: page,
    });
    expect(services.recordTimelineService!.getTimeline).toHaveBeenCalledWith(
      params
    );
  });
});
