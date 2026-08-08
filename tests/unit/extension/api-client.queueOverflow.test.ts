// tests/unit/extension/api-client.queueOverflow.test.ts
/**
 * Unit tests for queueContacts() overflow accounting in
 * extensions/linkedin/utils/api-client.js (Story 57.1, UU-12).
 *
 * The api-client module only touches chrome.* at call time, but the suite
 * still installs the globalThis.chrome stub BEFORE dynamically importing
 * it so module evaluation can never observe a missing stub.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const QUEUE_KEY = 'pf_offline_queue';
const OVERFLOW_KEY = 'pf_queue_overflow';
const MAX_QUEUE_SIZE = 100;

let store: Record<string, unknown>;
let getMock: ReturnType<typeof vi.fn>;
let setMock: ReturnType<typeof vi.fn>;

function loadApiClient() {
  return import('../../../extensions/linkedin/utils/api-client.js');
}

function contacts(prefix: string, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    first_name: `${prefix}${i}`,
    last_name: 'Test',
  }));
}

beforeEach(() => {
  store = {};
  getMock = vi.fn(async (key: string) => ({ [key]: store[key] }));
  setMock = vi.fn(async (items: Record<string, unknown>) => {
    Object.assign(store, items);
  });
  (globalThis as { chrome?: unknown }).chrome = {
    storage: { local: { get: getMock, set: setMock, remove: vi.fn() } },
  };
});

afterEach(() => {
  delete (globalThis as { chrome?: unknown }).chrome;
});

describe('queueContacts — overflow accounting', () => {
  it('records the dropped count and keeps the newest MAX_QUEUE_SIZE items past the cap', async () => {
    store[QUEUE_KEY] = contacts('Old', 98);
    const { queueContacts } = await loadApiClient();

    await queueContacts(contacts('New', 5));

    const queue = store[QUEUE_KEY] as Array<{ first_name: string }>;
    expect(queue).toHaveLength(MAX_QUEUE_SIZE);
    // Newest-wins: the 3 oldest entries were evicted.
    expect(queue[0].first_name).toBe('Old3');
    expect(queue[MAX_QUEUE_SIZE - 1].first_name).toBe('New4');

    const overflow = store[OVERFLOW_KEY] as {
      totalDropped: number;
      lastDroppedCount: number;
      lastOverflowAt: number | null;
    };
    expect(overflow.totalDropped).toBe(3);
    expect(overflow.lastDroppedCount).toBe(3);
    expect(typeof overflow.lastOverflowAt).toBe('number');
  });

  it('records zero overflow for a below-cap append', async () => {
    store[QUEUE_KEY] = contacts('Old', 10);
    const { queueContacts } = await loadApiClient();

    await queueContacts(contacts('New', 5));

    const queue = store[QUEUE_KEY] as unknown[];
    expect(queue).toHaveLength(15);
    expect(store[OVERFLOW_KEY]).toBeUndefined();
  });

  it('accumulates totalDropped across repeated overflows', async () => {
    store[QUEUE_KEY] = contacts('Old', MAX_QUEUE_SIZE);
    const { queueContacts } = await loadApiClient();

    await queueContacts(contacts('A', 2));
    await queueContacts(contacts('B', 3));

    const overflow = store[OVERFLOW_KEY] as {
      totalDropped: number;
      lastDroppedCount: number;
    };
    expect(overflow.totalDropped).toBe(5);
    expect(overflow.lastDroppedCount).toBe(3);
    expect(store[QUEUE_KEY]).toHaveLength(MAX_QUEUE_SIZE);
  });

  it('still queues (newest-wins) when overflow recording fails', async () => {
    store[QUEUE_KEY] = contacts('Old', 98);
    getMock.mockImplementation(async (key: string) => {
      if (key === OVERFLOW_KEY) throw new Error('storage read failed');
      return { [key]: store[key] };
    });
    setMock.mockImplementation(async (items: Record<string, unknown>) => {
      if (OVERFLOW_KEY in items) throw new Error('storage write failed');
      Object.assign(store, items);
    });
    const { queueContacts } = await loadApiClient();

    await expect(queueContacts(contacts('New', 5))).resolves.toBeUndefined();

    const queue = store[QUEUE_KEY] as Array<{ first_name: string }>;
    expect(queue).toHaveLength(MAX_QUEUE_SIZE);
    expect(queue[MAX_QUEUE_SIZE - 1].first_name).toBe('New4');
    expect(store[OVERFLOW_KEY]).toBeUndefined();
  });
});
