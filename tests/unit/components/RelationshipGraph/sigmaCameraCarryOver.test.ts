// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 86.5 — restore vs reset across a graph rebuild, against plain fakes
 * (`SigmaGraphCanvas.tsx` itself is coverage-excluded).
 */

import { describe, expect, it, vi } from 'vitest';
import {
  createCameraCarryOver,
  type CameraHost,
  type CameraSnapshot,
} from '../../../../src/renderer/src/components/RelationshipGraph/sigmaCameraCarryOver';

function fakeRenderer(state: CameraSnapshot) {
  const setState = vi.fn();
  const renderer: CameraHost = {
    getCamera: () => ({
      // Sigma's state carries more than the four fields — never copy those.
      getState: () => ({ ...state, extra: true }) as CameraSnapshot,
      setState,
    }),
  };
  return { renderer, setState };
}

const VIEWED: CameraSnapshot = { x: 0.31, y: 0.72, ratio: 0.4, angle: 0.1 };
const DEFAULT: CameraSnapshot = { x: 0.5, y: 0.5, ratio: 1, angle: 0 };

describe('createCameraCarryOver', () => {
  it('a refresh restores the outgoing camera and blocks the reframe for that graph', () => {
    const carry = createCameraCarryOver();
    const outgoing = fakeRenderer(VIEWED);
    const incoming = fakeRenderer(DEFAULT);
    const graph = {};

    carry.capture(outgoing.renderer);
    const restored = carry.restore(incoming.renderer, {
      graph,
      mode: 'workRelationships',
      keepCamera: true,
    });

    expect(restored).toBe(true);
    expect(incoming.setState).toHaveBeenCalledWith(VIEWED);
    expect(carry.mayReframe(graph, 'workRelationships')).toBe(false);
  });

  it('a load (first seed, mode switch) frames as before — nothing restored', () => {
    const carry = createCameraCarryOver();
    const incoming = fakeRenderer(DEFAULT);
    const graph = {};

    carry.capture(fakeRenderer(VIEWED).renderer);
    const restored = carry.restore(incoming.renderer, {
      graph,
      mode: 'workRelationships',
      keepCamera: false,
    });

    expect(restored).toBe(false);
    expect(incoming.setState).not.toHaveBeenCalled();
    expect(carry.mayReframe(graph, 'workRelationships')).toBe(true);
  });

  it('nothing to restore on the first renderer, even for a refresh', () => {
    const carry = createCameraCarryOver();
    const incoming = fakeRenderer(DEFAULT);

    expect(
      carry.restore(incoming.renderer, {
        graph: {},
        mode: undefined,
        keepCamera: true,
      })
    ).toBe(false);
    expect(incoming.setState).not.toHaveBeenCalled();
  });

  it('a capture is consumed once — it never leaks into a later renderer', () => {
    const carry = createCameraCarryOver();
    carry.capture(fakeRenderer(VIEWED).renderer);
    carry.restore(fakeRenderer(DEFAULT).renderer, {
      graph: {},
      mode: undefined,
      keepCamera: false,
    });

    const later = fakeRenderer(DEFAULT);
    const restored = carry.restore(later.renderer, {
      graph: {},
      mode: undefined,
      keepCamera: true,
    });

    expect(restored).toBe(false);
    expect(later.setState).not.toHaveBeenCalled();
  });

  it('a mode switch on a kept graph, or a later graph, reframes again', () => {
    const carry = createCameraCarryOver();
    const kept = {};
    carry.capture(fakeRenderer(VIEWED).renderer);
    carry.restore(fakeRenderer(DEFAULT).renderer, {
      graph: kept,
      mode: 'workRelationships',
      keepCamera: true,
    });

    expect(carry.mayReframe(kept, 'tagLinked')).toBe(true);
    expect(carry.mayReframe({}, 'workRelationships')).toBe(true);

    carry.restore(fakeRenderer(DEFAULT).renderer, {
      graph: {},
      mode: 'workRelationships',
      keepCamera: false,
    });
    expect(carry.mayReframe(kept, 'workRelationships')).toBe(true);
  });

  it('a renderer killed with no replacement discards the capture', () => {
    const carry = createCameraCarryOver();
    carry.capture(fakeRenderer(VIEWED).renderer);
    carry.noteSelection('n1');

    // Empty seed: no new renderer consumed the capture.
    carry.discard();
    const later = fakeRenderer(DEFAULT);
    const graph = {};
    const restored = carry.restore(later.renderer, {
      graph,
      mode: undefined,
      keepCamera: true,
    });

    expect(restored).toBe(false);
    expect(later.setState).not.toHaveBeenCalled();
    expect(carry.takeSelection(graph)).toBeNull();
  });

  it('release lets a reset reframe a refresh-kept graph and drops the carried selection (DW-115/156)', () => {
    const carry = createCameraCarryOver();
    const kept = {};
    carry.capture(fakeRenderer(VIEWED).renderer);
    carry.noteSelection('n1');
    carry.restore(fakeRenderer(DEFAULT).renderer, {
      graph: kept,
      mode: 'workRelationships',
      keepCamera: true,
    });
    expect(carry.mayReframe(kept, 'workRelationships')).toBe(false);

    carry.release();

    expect(carry.mayReframe(kept, 'workRelationships')).toBe(true);
    expect(carry.takeSelection(kept)).toBeNull();
  });

  describe('selection carry', () => {
    function keptGraph(carry: ReturnType<typeof createCameraCarryOver>) {
      const graph = {};
      carry.capture(fakeRenderer(VIEWED).renderer);
      carry.restore(fakeRenderer(DEFAULT).renderer, {
        graph,
        mode: 'workRelationships',
        keepCamera: true,
      });
      return graph;
    }

    it('hands the outgoing selection to the kept graph, once', () => {
      const carry = createCameraCarryOver();
      carry.noteSelection('n1');
      const graph = keptGraph(carry);

      expect(carry.takeSelection({})).toBeNull();
      expect(carry.takeSelection(graph)).toBe('n1');
      expect(carry.takeSelection(graph)).toBeNull();
    });

    it('drops the selection on a load', () => {
      const carry = createCameraCarryOver();
      carry.noteSelection('n1');
      const graph = {};
      carry.capture(fakeRenderer(VIEWED).renderer);
      carry.restore(fakeRenderer(DEFAULT).renderer, {
        graph,
        mode: 'workRelationships',
        keepCamera: false,
      });

      expect(carry.takeSelection(graph)).toBeNull();
    });
  });
});
