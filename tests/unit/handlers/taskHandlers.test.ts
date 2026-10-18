/**
 * Task IPC handlers (M9). Slice m9-1: kg:task:parseDue only.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { registerTaskHandlers } from '../../../src/electron/handlers/migrated/taskHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

const NOW = Date.UTC(2026, 2, 25, 9, 30);

describe('Task IPC handlers', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());
    registerTaskHandlers(factory, {});
  });

  it('AC-109: registers kg:task:parseDue', () => {
    expectRegisteredChannels(factory, ['kg:task:parseDue']);
  });

  describe('kg:task:parseDue', () => {
    it('AC-109: schema accepts {text, now, tz}', () => {
      const { schema } = registeredHandlers.get('kg:task:parseDue');
      expect(
        schema.safeParse({ text: 'tomorrow', now: NOW, tz: 'Europe/Zurich' })
          .success
      ).toBe(true);
    });

    it('AC-109: schema rejects missing/invalid fields', () => {
      const { schema } = registeredHandlers.get('kg:task:parseDue');
      expect(schema.safeParse({ text: 'x', now: NOW }).success).toBe(false);
      expect(schema.safeParse({ text: 1, now: NOW, tz: 'UTC' }).success).toBe(
        false
      );
      expect(
        schema.safeParse({ text: 'x', now: 'soon', tz: 'UTC' }).success
      ).toBe(false);
      expect(
        schema.safeParse({ text: 'x'.repeat(201), now: NOW, tz: 'UTC' }).success
      ).toBe(false);
    });

    it('returns the parsed due date wrapped in a ServiceResult', async () => {
      const { handler } = registeredHandlers.get('kg:task:parseDue');
      const result = await handler({
        text: 'tomorrow 14:30',
        now: NOW,
        tz: 'Europe/Zurich',
      });
      expect(result).toEqual({
        success: true,
        data: { due_at: Date.UTC(2026, 2, 26, 13, 30), due_has_time: true },
      });
    });

    it('returns success with null data when the text is not understood', async () => {
      const { handler } = registeredHandlers.get('kg:task:parseDue');
      const result = await handler({
        text: 'whenever',
        now: NOW,
        tz: 'Europe/Zurich',
      });
      expect(result).toEqual({ success: true, data: null });
    });
  });
});
