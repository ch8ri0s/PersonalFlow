// extensions/linkedin/utils/telemetry.js
/**
 * Local capture telemetry (Story 57.1)
 * Rolling extraction-source counters + offline-queue overflow markers.
 *
 * All state lives in chrome.storage.local and NEVER leaves the device.
 * Every read/write is best-effort: a corrupt store or a storage failure
 * must never block or fail a capture — reads fall back to zeroed
 * defaults, write failures are swallowed.
 */

import { STORAGE_KEYS, COUNTER_WINDOW } from './constants.js';

const VALID_SOURCES = ['voyager', 'dom', 'manual-edit'];

/** Map a wire-format source tag to its camelCase counter key. */
function sourceKey(source) {
  return source === 'manual-edit' ? 'manualEdit' : source;
}

/**
 * Read the ring buffer of capture outcomes.
 * Corrupt/missing store yields an empty buffer.
 */
async function readOutcomes() {
  try {
    const result = await chrome.storage.local.get(
      STORAGE_KEYS.CAPTURE_COUNTERS
    );
    const raw = result[STORAGE_KEYS.CAPTURE_COUNTERS];
    if (!Array.isArray(raw)) return [];
    return raw.filter((entry) => entry && VALID_SOURCES.includes(entry.source));
  } catch {
    return [];
  }
}

/**
 * Record one completed capture outcome in the rolling window.
 * `extractionSource` is the final wire tag ('voyager' | 'dom' | 'manual-edit');
 * `selectorFailure` marks a DOM capture whose core fields did not resolve.
 */
export async function recordCapture({ extractionSource, selectorFailure }) {
  try {
    if (!VALID_SOURCES.includes(extractionSource)) return;
    const outcomes = await readOutcomes();
    outcomes.push({
      source: extractionSource,
      selectorFailure: selectorFailure === true,
    });
    const bounded = outcomes.slice(-COUNTER_WINDOW);
    await chrome.storage.local.set({
      [STORAGE_KEYS.CAPTURE_COUNTERS]: bounded,
    });
  } catch {
    // Best-effort: telemetry must never fail a capture
  }
}

/**
 * Aggregate the rolling window into counts + selector-failure rate.
 * selectorFailureRate = selector failures / DOM captures in window
 * (0 when the window holds no DOM captures).
 */
export async function getCounters() {
  const counts = { voyager: 0, dom: 0, manualEdit: 0 };
  let selectorFailures = 0;
  // readOutcomes() already swallows all storage errors and returns [] on
  // failure, so the aggregation below cannot throw — no outer catch needed.
  const outcomes = await readOutcomes();
  for (const outcome of outcomes) {
    counts[sourceKey(outcome.source)] += 1;
    if (outcome.source === 'dom' && outcome.selectorFailure === true) {
      selectorFailures += 1;
    }
  }
  const selectorFailureRate =
    counts.dom > 0 ? selectorFailures / counts.dom : 0;
  return {
    window: COUNTER_WINDOW,
    counts,
    selectorFailures,
    selectorFailureRate,
  };
}

/**
 * Read the overflow marker, normalizing corrupt/missing values to defaults.
 */
async function readOverflow() {
  const defaults = { totalDropped: 0, lastDroppedCount: 0, lastOverflowAt: null };
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.QUEUE_OVERFLOW);
    const raw = result[STORAGE_KEYS.QUEUE_OVERFLOW];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaults;
    return {
      totalDropped:
        Number.isFinite(raw.totalDropped) && raw.totalDropped > 0
          ? raw.totalDropped
          : 0,
      lastDroppedCount:
        Number.isFinite(raw.lastDroppedCount) && raw.lastDroppedCount > 0
          ? raw.lastDroppedCount
          : 0,
      lastOverflowAt: Number.isFinite(raw.lastOverflowAt)
        ? raw.lastOverflowAt
        : null,
    };
  } catch {
    return defaults;
  }
}

/**
 * Record a queue-overflow event: accumulate the running total, remember
 * the latest dropped count (the popup banner reads it), stamp the time.
 */
export async function recordOverflow(droppedCount) {
  try {
    const dropped = Number(droppedCount);
    if (!Number.isFinite(dropped) || dropped <= 0) return;
    const overflow = await readOverflow();
    overflow.totalDropped += dropped;
    overflow.lastDroppedCount = dropped;
    overflow.lastOverflowAt = Date.now();
    await chrome.storage.local.set({
      [STORAGE_KEYS.QUEUE_OVERFLOW]: overflow,
    });
  } catch {
    // Best-effort: overflow accounting must never block queueing
  }
}

/**
 * Read the overflow marker: { totalDropped, lastDroppedCount, lastOverflowAt }.
 */
export async function getOverflow() {
  return readOverflow();
}

/**
 * Dismiss the transient overflow warning: clears lastDroppedCount only.
 * totalDropped and lastOverflowAt history are retained for diagnostics.
 */
export async function clearOverflowWarning() {
  try {
    const overflow = await readOverflow();
    overflow.lastDroppedCount = 0;
    await chrome.storage.local.set({
      [STORAGE_KEYS.QUEUE_OVERFLOW]: overflow,
    });
  } catch {
    // Best-effort — dismissal failure is harmless
  }
}
