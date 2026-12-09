// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 93.2 — the graph pane's motion rules on a fake clock: applies at
 * most every 333ms (1000ms reduced), latest wins; grow transitions of at
 * most 300ms, none past 5s after the first contact, none with reduced motion.
 */
import { describe, it, expect } from 'vitest';
import {
  APPLY_INTERVAL_MS,
  APPLY_INTERVAL_REDUCED_MS,
  MAX_TRANSITION_MS,
  MOTION_CUTOFF_MS,
  createApplyGate,
  transitionFor,
} from '../onboardingGraphThrottle';

/** A manual clock with a timer queue. */
function fakeClock() {
  let time = 0;
  let timers: Array<{ at: number; fn: () => void; id: number }> = [];
  let nextId = 0;
  return {
    now: () => time,
    schedule: (fn: () => void, delayMs: number) => {
      const id = nextId++;
      timers.push({ at: time + delayMs, fn, id });
      return () => {
        timers = timers.filter((timer) => timer.id !== id);
      };
    },
    advance(ms: number) {
      const end = time + ms;
      for (;;) {
        const due = timers
          .filter((timer) => timer.at <= end)
          .sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers = timers.filter((timer) => timer.id !== due.id);
        time = due.at;
        due.fn();
      }
      time = end;
    },
    pending: () => timers.length,
  };
}

function gateOn(minIntervalMs: number) {
  const clock = fakeClock();
  const applied: Array<{ value: number; at: number }> = [];
  const gate = createApplyGate<number>({
    minIntervalMs,
    now: clock.now,
    schedule: clock.schedule,
    apply: (value) => applied.push({ value, at: clock.now() }),
  });
  return { clock, applied, gate };
}

describe('createApplyGate', () => {
  it('applies the first value at once', () => {
    const { gate, applied } = gateOn(APPLY_INTERVAL_MS);
    gate.offer(1);
    expect(applied).toEqual([{ value: 1, at: 0 }]);
  });

  it('a burst of 10 values in 200ms applies the first, then only the latest at the next slot', () => {
    const { gate, applied, clock } = gateOn(APPLY_INTERVAL_MS);
    for (let i = 0; i < 10; i += 1) {
      gate.offer(i);
      clock.advance(20);
    }
    clock.advance(1000);
    expect(applied).toEqual([
      { value: 0, at: 0 },
      { value: 9, at: APPLY_INTERVAL_MS },
    ]);
  });

  it('keeps applies at least 333ms apart under a steady stream', () => {
    const { gate, applied, clock } = gateOn(APPLY_INTERVAL_MS);
    for (let i = 0; i < 60; i += 1) {
      gate.offer(i);
      clock.advance(50);
    }
    clock.advance(1000);
    for (let i = 1; i < applied.length; i += 1) {
      expect(applied[i].at - applied[i - 1].at).toBeGreaterThanOrEqual(
        APPLY_INTERVAL_MS
      );
    }
    expect(applied.at(-1)?.value).toBe(59);
  });

  it('with reduced motion keeps applies at least 1000ms apart', () => {
    const { gate, applied, clock } = gateOn(APPLY_INTERVAL_REDUCED_MS);
    for (let i = 0; i < 40; i += 1) {
      gate.offer(i);
      clock.advance(100);
    }
    clock.advance(2000);
    expect(applied.length).toBeGreaterThan(1);
    for (let i = 1; i < applied.length; i += 1) {
      expect(applied[i].at - applied[i - 1].at).toBeGreaterThanOrEqual(
        APPLY_INTERVAL_REDUCED_MS
      );
    }
    expect(applied.at(-1)?.value).toBe(39);
  });

  it('applies at once again once the interval has passed', () => {
    const { gate, applied, clock } = gateOn(APPLY_INTERVAL_MS);
    gate.offer(1);
    clock.advance(APPLY_INTERVAL_MS + 1);
    gate.offer(2);
    expect(applied.map((a) => a.value)).toEqual([1, 2]);
  });

  it('dispose drops a waiting value and its timer', () => {
    const { gate, applied, clock } = gateOn(APPLY_INTERVAL_MS);
    gate.offer(1);
    gate.offer(2);
    gate.dispose();
    clock.advance(1000);
    expect(applied.map((a) => a.value)).toEqual([1]);
    expect(clock.pending()).toBe(0);
  });
});

describe('transitionFor', () => {
  it('grows the first batch in at most 300ms', () => {
    expect(
      transitionFor({ firstContactAt: 1000, now: 1000, reducedMotion: false })
    ).toBe(MAX_TRANSITION_MS);
  });

  it('has no transition before any contact', () => {
    expect(
      transitionFor({ firstContactAt: null, now: 0, reducedMotion: false })
    ).toBe(0);
  });

  it('has no transition 5s or more after the first contact appeared', () => {
    expect(
      transitionFor({
        firstContactAt: 0,
        now: MOTION_CUTOFF_MS,
        reducedMotion: false,
      })
    ).toBe(0);
    expect(
      transitionFor({ firstContactAt: 0, now: 9000, reducedMotion: false })
    ).toBe(0);
  });

  it('clips a transition so it ends by the 5s cutoff', () => {
    expect(
      transitionFor({
        firstContactAt: 0,
        now: MOTION_CUTOFF_MS - 120,
        reducedMotion: false,
      })
    ).toBe(120);
  });

  it('never transitions with reduced motion', () => {
    expect(
      transitionFor({ firstContactAt: 0, now: 0, reducedMotion: true })
    ).toBe(0);
  });
});
