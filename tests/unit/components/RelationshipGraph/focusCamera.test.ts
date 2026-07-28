// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the pure framing calculator behind the focus-driven camera
 * (Story 61.3). One test per row of the spec's I/O & Edge-Case Matrix, plus
 * both clamps and both `null` paths.
 */

import { describe, it, expect } from 'vitest';
import {
  FOCUS_PADDING,
  FOCUS_DURATION_MS,
  MIN_FOCUS_RATIO,
  computeFrameTarget,
  isNearNoOp,
  viewportExtent,
  type FramePoint,
  type FrameViewport,
} from '../../../../src/renderer/src/components/RelationshipGraph/focusCamera';

/** 200x200 framed-graph units, Sigma's y-flipped corner order. */
const VIEW: FrameViewport = {
  tl: { x: -100, y: 100 },
  br: { x: 100, y: -100 },
};

describe('focusCamera constants', () => {
  it('exposes the padding, duration and zoom-in clamp the story specifies', () => {
    expect(FOCUS_PADDING).toBe(0.15);
    expect(FOCUS_DURATION_MS).toBe(300);
    expect(MIN_FOCUS_RATIO).toBeGreaterThan(0);
  });
});

describe('viewportExtent', () => {
  it('is orientation-agnostic (Sigma framed-graph y points up)', () => {
    expect(viewportExtent(VIEW)).toEqual({ width: 200, height: 200 });
  });
});

describe('computeFrameTarget — node + visible neighbors', () => {
  it('centres on the bbox and derives ratio from the largest axis fill', () => {
    // bbox 70 wide x 40 tall in a 200x200 view -> fill = 0.35 on x.
    const points: FramePoint[] = [
      { x: 0, y: 0 },
      { x: 70, y: 0 },
      { x: 0, y: 40 },
      { x: 70, y: 40 },
    ];

    const target = computeFrameTarget(points, VIEW, 1);

    expect(target).not.toBeNull();
    expect(target?.x).toBe(35);
    expect(target?.y).toBe(20);
    // 1 * 0.35 / (1 - 2 * 0.15) = 0.5
    expect(target?.ratio).toBeCloseTo(0.5, 10);
  });

  it('scales the target ratio with the current ratio', () => {
    const points: FramePoint[] = [
      { x: 0, y: 0 },
      { x: 70, y: 0 },
    ];

    const target = computeFrameTarget(points, VIEW, 2);

    expect(target?.ratio).toBeCloseTo(1, 10);
  });
});

describe('computeFrameTarget — zero visible neighbors', () => {
  it('centres on the node and clamps to MIN_FOCUS_RATIO (never divides by a zero extent)', () => {
    const target = computeFrameTarget([{ x: 5, y: -5 }], VIEW, 1);

    expect(target).toEqual({ x: 5, y: -5, ratio: MIN_FOCUS_RATIO });
    expect(Number.isFinite(target?.ratio)).toBe(true);
  });
});

describe('computeFrameTarget — giant hub', () => {
  it('never zooms out past the reset ratio', () => {
    // bbox 1000 wide in a 200-wide view -> raw ratio ~7.14
    const points: FramePoint[] = [
      { x: -500, y: -500 },
      { x: 500, y: 500 },
    ];

    const target = computeFrameTarget(points, VIEW, 1, { maxRatio: 2 });

    expect(target?.ratio).toBe(2);
  });

  it('keeps MIN_FOCUS_RATIO authoritative when the reset ratio is even smaller', () => {
    const target = computeFrameTarget([{ x: 0, y: 0 }], VIEW, 1, {
      minRatio: 0.3,
      maxRatio: 0.1,
    });

    expect(target?.ratio).toBe(0.3);
  });
});

describe('computeFrameTarget — near-no-op', () => {
  it('returns null when the target centre and ratio already match the camera', () => {
    // 140-wide bbox in a 200-wide view -> ratio exactly 1 at currentRatio 1.
    const points: FramePoint[] = [
      { x: -70, y: 0 },
      { x: 70, y: 0 },
    ];

    const target = computeFrameTarget(points, VIEW, 1, {
      currentCenter: { x: 0, y: 0 },
    });

    expect(target).toBeNull();
  });

  it('returns null for a centre drift inside the tolerance band', () => {
    // Centre moves by 2 units — under 2% of the 200-unit view extent.
    const points: FramePoint[] = [
      { x: -68, y: 0 },
      { x: 72, y: 0 },
    ];

    expect(
      computeFrameTarget(points, VIEW, 1, { currentCenter: { x: 0, y: 0 } })
    ).toBeNull();
  });

  it('still returns a target once the centre drift exceeds the tolerance', () => {
    // Centre moves by 10 units — over 2% of the 200-unit view extent.
    const points: FramePoint[] = [
      { x: -60, y: 0 },
      { x: 80, y: 0 },
    ];

    const target = computeFrameTarget(points, VIEW, 1, {
      currentCenter: { x: 0, y: 0 },
    });

    expect(target?.x).toBe(10);
    expect(target?.ratio).toBeCloseTo(1, 10);
  });

  it('still returns a target when only the ratio differs', () => {
    const target = computeFrameTarget([{ x: 0, y: 0 }], VIEW, 1, {
      currentCenter: { x: 0, y: 0 },
    });

    expect(target).toEqual({ x: 0, y: 0, ratio: MIN_FOCUS_RATIO });
  });
});

describe('computeFrameTarget — empty visible set', () => {
  it('returns null for no points at all', () => {
    expect(computeFrameTarget([], VIEW, 1)).toBeNull();
  });

  it('returns null when every candidate coordinate is non-finite', () => {
    const points: FramePoint[] = [
      { x: Number.NaN, y: 0 },
      { x: 0, y: Number.POSITIVE_INFINITY },
    ];

    expect(computeFrameTarget(points, VIEW, 1)).toBeNull();
  });

  it('ignores non-finite points but still frames the finite ones', () => {
    const points: FramePoint[] = [
      { x: Number.NaN, y: Number.NaN },
      { x: 10, y: 10 },
      { x: 90, y: 10 },
    ];

    const target = computeFrameTarget(points, VIEW, 1);

    expect(target?.x).toBe(50);
    expect(target?.y).toBe(10);
  });
});

describe('computeFrameTarget — degenerate viewport', () => {
  it('returns null when the viewport has zero extent (no division by zero)', () => {
    const degenerate: FrameViewport = {
      tl: { x: 0, y: 0 },
      br: { x: 0, y: 0 },
    };

    expect(computeFrameTarget([{ x: 1, y: 1 }], degenerate, 1)).toBeNull();
  });

  it('returns null when only one axis is degenerate', () => {
    const flat: FrameViewport = { tl: { x: 0, y: 5 }, br: { x: 100, y: 5 } };

    expect(computeFrameTarget([{ x: 1, y: 1 }], flat, 1)).toBeNull();
  });

  it('returns null for a non-positive or non-finite current ratio', () => {
    expect(computeFrameTarget([{ x: 1, y: 1 }], VIEW, 0)).toBeNull();
    expect(computeFrameTarget([{ x: 1, y: 1 }], VIEW, -1)).toBeNull();
    expect(computeFrameTarget([{ x: 1, y: 1 }], VIEW, Number.NaN)).toBeNull();
  });
});

describe('computeFrameTarget — padding', () => {
  it('honours an explicit padding fraction', () => {
    const points: FramePoint[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];

    // fill = 0.5; usable = 1 - 2 * 0.25 = 0.5 -> ratio 1
    const target = computeFrameTarget(points, VIEW, 1, {
      padding: 0.25,
      minRatio: 0.01,
    });

    expect(target?.ratio).toBeCloseTo(1, 10);
  });

  it('guards a pathological padding that would leave no usable viewport', () => {
    const points: FramePoint[] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];

    const target = computeFrameTarget(points, VIEW, 1, {
      padding: 0.5,
      minRatio: 0.01,
    });

    // usable clamps to 0.05 -> 0.5 / 0.05 = 10
    expect(target?.ratio).toBeCloseTo(10, 10);
  });
});

describe('isNearNoOp', () => {
  const extent = { width: 200, height: 200 };

  it('is true for an identical state', () => {
    expect(
      isNearNoOp({ x: 1, y: 2, ratio: 0.5 }, { x: 1, y: 2, ratio: 0.5 }, extent)
    ).toBe(true);
  });

  it('is false when the x centre moves beyond tolerance', () => {
    expect(
      isNearNoOp({ x: 10, y: 0, ratio: 1 }, { x: 0, y: 0, ratio: 1 }, extent)
    ).toBe(false);
  });

  it('is false when the y centre moves beyond tolerance', () => {
    expect(
      isNearNoOp({ x: 0, y: 10, ratio: 1 }, { x: 0, y: 0, ratio: 1 }, extent)
    ).toBe(false);
  });

  it('is false when the ratio moves beyond tolerance', () => {
    expect(
      isNearNoOp({ x: 0, y: 0, ratio: 1.5 }, { x: 0, y: 0, ratio: 1 }, extent)
    ).toBe(false);
  });

  it('is true for sub-tolerance drift on every axis', () => {
    expect(
      isNearNoOp({ x: 3, y: -3, ratio: 1.01 }, { x: 0, y: 0, ratio: 1 }, extent)
    ).toBe(true);
  });
});
