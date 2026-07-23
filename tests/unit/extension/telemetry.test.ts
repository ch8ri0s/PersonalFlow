// tests/unit/extension/telemetry.test.ts
/**
 * Unit tests for extensions/linkedin/utils/telemetry.js (Story 57.1).
 *
 * The module reads/writes chrome.storage.local at call time only, so the
 * suite installs a minimal globalThis.chrome stub backed by an in-memory
 * object before (dynamically) importing it, and removes the stub after
 * each test.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const COUNTERS_KEY = 'pf_capture_counters';
const OVERFLOW_KEY = 'pf_queue_overflow';

let store: Record<string, unknown>;
let getMock: ReturnType<typeof vi.fn>;
let setMock: ReturnType<typeof vi.fn>;

function loadTelemetry() {
  return import('../../../extensions/linkedin/utils/telemetry.js');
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

describe('telemetry — capture counters', () => {
  it('accumulates per-source counts over recorded captures', async () => {
    const telemetry = await loadTelemetry();

    await telemetry.recordCapture({
      extractionSource: 'voyager',
      selectorFailure: false,
    });
    await telemetry.recordCapture({
      extractionSource: 'voyager',
      selectorFailure: false,
    });
    await telemetry.recordCapture({
      extractionSource: 'dom',
      selectorFailure: false,
    });
    await telemetry.recordCapture({
      extractionSource: 'manual-edit',
      selectorFailure: false,
    });

    const counters = await telemetry.getCounters();
    expect(counters.window).toBe(50);
    expect(counters.counts).toEqual({ voyager: 2, dom: 1, manualEdit: 1 });
    expect(counters.selectorFailures).toBe(0);
    expect(counters.selectorFailureRate).toBe(0);
  });

  it('ignores captures with an unknown extraction source', async () => {
    const telemetry = await loadTelemetry();

    await telemetry.recordCapture({
      extractionSource: 'bogus',
      selectorFailure: false,
    });

    const counters = await telemetry.getCounters();
    expect(counters.counts).toEqual({ voyager: 0, dom: 0, manualEdit: 0 });
    expect(store[COUNTERS_KEY]).toBeUndefined();
  });

  it('computes selectorFailureRate as failures over DOM captures in the window', async () => {
    const telemetry = await loadTelemetry();

    await telemetry.recordCapture({
      extractionSource: 'dom',
      selectorFailure: true,
    });
    await telemetry.recordCapture({
      extractionSource: 'dom',
      selectorFailure: false,
    });
    await telemetry.recordCapture({
      extractionSource: 'dom',
      selectorFailure: false,
    });
    await telemetry.recordCapture({
      extractionSource: 'dom',
      selectorFailure: false,
    });
    // Voyager captures never count toward the DOM failure rate.
    await telemetry.recordCapture({
      extractionSource: 'voyager',
      selectorFailure: false,
    });

    const counters = await telemetry.getCounters();
    expect(counters.selectorFailures).toBe(1);
    expect(counters.selectorFailureRate).toBe(0.25);
  });

  it('reports a zero selectorFailureRate when the window has no DOM captures', async () => {
    const telemetry = await loadTelemetry();

    await telemetry.recordCapture({
      extractionSource: 'voyager',
      selectorFailure: false,
    });

    const counters = await telemetry.getCounters();
    expect(counters.selectorFailureRate).toBe(0);
  });

  it('evicts the oldest outcome when the 51st capture is recorded', async () => {
    const telemetry = await loadTelemetry();

    await telemetry.recordCapture({
      extractionSource: 'voyager',
      selectorFailure: false,
    });
    for (let i = 0; i < 50; i++) {
      await telemetry.recordCapture({
        extractionSource: 'dom',
        selectorFailure: false,
      });
    }

    const counters = await telemetry.getCounters();
    expect(counters.counts.voyager).toBe(0);
    expect(counters.counts.dom).toBe(50);
    expect(store[COUNTERS_KEY]).toHaveLength(50);
  });

  it('returns zeroed defaults from a corrupt counter store and repairs on next write', async () => {
    store[COUNTERS_KEY] = 'not-an-array';
    const telemetry = await loadTelemetry();

    const counters = await telemetry.getCounters();
    expect(counters.counts).toEqual({ voyager: 0, dom: 0, manualEdit: 0 });
    expect(counters.selectorFailures).toBe(0);
    expect(counters.selectorFailureRate).toBe(0);

    await telemetry.recordCapture({
      extractionSource: 'dom',
      selectorFailure: true,
    });
    const repaired = await telemetry.getCounters();
    expect(repaired.counts.dom).toBe(1);
    expect(store[COUNTERS_KEY]).toEqual([
      { source: 'dom', selectorFailure: true },
    ]);
  });

  it('drops malformed ring-buffer entries instead of counting them', async () => {
    store[COUNTERS_KEY] = [
      { source: 'voyager', selectorFailure: false },
      null,
      { source: 'martian', selectorFailure: true },
      42,
    ];
    const telemetry = await loadTelemetry();

    const counters = await telemetry.getCounters();
    expect(counters.counts).toEqual({ voyager: 1, dom: 0, manualEdit: 0 });
  });

  it('swallows storage write failures without throwing', async () => {
    setMock.mockRejectedValue(new Error('quota exceeded'));
    const telemetry = await loadTelemetry();

    await expect(
      telemetry.recordCapture({
        extractionSource: 'voyager',
        selectorFailure: false,
      })
    ).resolves.toBeUndefined();
  });

  it('returns zeroed counters when storage reads throw', async () => {
    getMock.mockRejectedValue(new Error('storage unavailable'));
    const telemetry = await loadTelemetry();

    const counters = await telemetry.getCounters();
    expect(counters.counts).toEqual({ voyager: 0, dom: 0, manualEdit: 0 });
    expect(counters.selectorFailureRate).toBe(0);
  });
});

describe('telemetry — queue overflow', () => {
  it('accumulates totalDropped, stamps lastOverflowAt, and sets lastDroppedCount', async () => {
    const telemetry = await loadTelemetry();
    const before = Date.now();

    await telemetry.recordOverflow(3);
    let overflow = await telemetry.getOverflow();
    expect(overflow.totalDropped).toBe(3);
    expect(overflow.lastDroppedCount).toBe(3);
    expect(overflow.lastOverflowAt).toBeGreaterThanOrEqual(before);

    await telemetry.recordOverflow(5);
    overflow = await telemetry.getOverflow();
    expect(overflow.totalDropped).toBe(8);
    expect(overflow.lastDroppedCount).toBe(5);
  });

  it('ignores non-positive dropped counts', async () => {
    const telemetry = await loadTelemetry();

    await telemetry.recordOverflow(0);
    await telemetry.recordOverflow(-2);
    await telemetry.recordOverflow(Number.NaN);

    const overflow = await telemetry.getOverflow();
    expect(overflow).toEqual({
      totalDropped: 0,
      lastDroppedCount: 0,
      lastOverflowAt: null,
    });
  });

  it('clearOverflowWarning resets only lastDroppedCount', async () => {
    const telemetry = await loadTelemetry();

    await telemetry.recordOverflow(4);
    const beforeClear = await telemetry.getOverflow();

    await telemetry.clearOverflowWarning();
    const overflow = await telemetry.getOverflow();
    expect(overflow.lastDroppedCount).toBe(0);
    expect(overflow.totalDropped).toBe(4);
    expect(overflow.lastOverflowAt).toBe(beforeClear.lastOverflowAt);
  });

  it('returns zeroed defaults from a corrupt overflow store', async () => {
    store[OVERFLOW_KEY] = ['garbage'];
    const telemetry = await loadTelemetry();

    const overflow = await telemetry.getOverflow();
    expect(overflow).toEqual({
      totalDropped: 0,
      lastDroppedCount: 0,
      lastOverflowAt: null,
    });
  });

  it('swallows overflow write failures without throwing', async () => {
    setMock.mockRejectedValue(new Error('quota exceeded'));
    const telemetry = await loadTelemetry();

    await expect(telemetry.recordOverflow(3)).resolves.toBeUndefined();
    await expect(telemetry.clearOverflowWarning()).resolves.toBeUndefined();
  });
});
