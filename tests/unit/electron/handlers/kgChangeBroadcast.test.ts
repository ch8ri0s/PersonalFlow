// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Tests for the shared `kg:change` broadcast helper.
 *
 * The helper centralises what was previously open-coded at every
 * mutation handler call site. The two invariants it exists to guard:
 *   1. `entityType` is lowercased before send (cache-key contract).
 *   2. Failures are logged at `warn`, never thrown — the helper must
 *      not roll back the caller's mutation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const windowMock = vi.hoisted(() => ({
  isDestroyed: vi.fn().mockReturnValue(false),
  webContents: { send: vi.fn() },
}));

const getMainWindowMock = vi.hoisted(() => vi.fn().mockReturnValue(windowMock));

vi.mock('../../../../src/electron/windowManager', () => ({
  getMainWindow: getMainWindowMock,
}));

const loggerMock = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: loggerMock,
}));

import { broadcastKgChange } from '../../../../src/electron/handlers/utils/kgChangeBroadcast';

beforeEach(() => {
  windowMock.isDestroyed.mockReturnValue(false);
  windowMock.webContents.send.mockReset();
  getMainWindowMock.mockReturnValue(windowMock);
  loggerMock.warn.mockReset();
});

describe('broadcastKgChange', () => {
  it('sends a kg:change event with the canonical Change shape', () => {
    broadcastKgChange({
      entityType: 'Contact',
      operation: 'updated',
      entityId: 'c-1',
    });

    expect(windowMock.webContents.send).toHaveBeenCalledTimes(1);
    expect(windowMock.webContents.send).toHaveBeenCalledWith('kg:change', {
      entityType: 'contact',
      operation: 'updated',
      entityId: 'c-1',
    });
  });

  it('lowercases PascalCase entityType to match the renderer cache contract', () => {
    broadcastKgChange({
      entityType: 'Company',
      operation: 'created',
      entityId: 'co-2',
    });

    const [, payload] = windowMock.webContents.send.mock.calls[0];
    expect(payload.entityType).toBe('company');
  });

  it('is a no-op when getMainWindow returns null (during boot/shutdown)', () => {
    getMainWindowMock.mockReturnValueOnce(null);

    broadcastKgChange({
      entityType: 'Contact',
      operation: 'deleted',
      entityId: 'c-3',
    });

    expect(windowMock.webContents.send).not.toHaveBeenCalled();
    expect(loggerMock.warn).not.toHaveBeenCalled();
  });

  it('is a no-op when the main window is already destroyed', () => {
    windowMock.isDestroyed.mockReturnValueOnce(true);

    broadcastKgChange({
      entityType: 'Contact',
      operation: 'updated',
      entityId: 'c-4',
    });

    expect(windowMock.webContents.send).not.toHaveBeenCalled();
    expect(loggerMock.warn).not.toHaveBeenCalled();
  });

  it('catches webContents.send errors and logs at warn — never throws to the caller', () => {
    windowMock.webContents.send.mockImplementationOnce(() => {
      throw new Error('send failed');
    });

    expect(() =>
      broadcastKgChange({
        entityType: 'Contact',
        operation: 'updated',
        entityId: 'c-5',
      })
    ).not.toThrow();

    expect(loggerMock.warn).toHaveBeenCalledTimes(1);
    const [msg, ctx] = loggerMock.warn.mock.calls[0];
    expect(msg).toBe('kg:change broadcast failed');
    expect(ctx.payload.entityId).toBe('c-5');
    expect(ctx.error).toBe('send failed');
  });

  it('supports the three operation values: created, updated, deleted', () => {
    const operations: Array<'created' | 'updated' | 'deleted'> = [
      'created',
      'updated',
      'deleted',
    ];
    for (const op of operations) {
      windowMock.webContents.send.mockClear();
      broadcastKgChange({
        entityType: 'Contact',
        operation: op,
        entityId: `c-${op}`,
      });
      expect(windowMock.webContents.send).toHaveBeenCalledWith('kg:change', {
        entityType: 'contact',
        operation: op,
        entityId: `c-${op}`,
      });
    }
  });
});
