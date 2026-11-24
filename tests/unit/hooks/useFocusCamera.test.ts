// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Unit tests for useFocusCamera (Story 61.3) — focus state, the
 * queue-until-layout-settles path, teardown discard, and `clearFocus`. Escape
 * is the graph's one handler (`useGraphEscape`, Story 86.10), which calls
 * `clearFocus`; this hook binds no keys.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  useFocusCamera,
  type FocusCameraController,
} from '../../../src/renderer/src/hooks/domain/useFocusCamera';

const NODE_A = 'node-a';
const NODE_B = 'node-b';

function makeCameraRef() {
  const controller: FocusCameraController = {
    focusNode: vi.fn(),
    resetView: vi.fn(),
  };
  return { ref: { current: controller }, controller };
}

function pressEscape(): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Escape',
    cancelable: true,
  });
  window.dispatchEvent(event);
  return event;
}

describe('useFocusCamera', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('focuses immediately when the layout has already settled', () => {
    const { ref, controller } = makeCameraRef();
    const { result } = renderHook(() =>
      useFocusCamera({ cameraRef: ref, layoutSettled: true })
    );

    act(() => result.current.requestFocus(NODE_A));

    expect(controller.focusNode).toHaveBeenCalledWith(NODE_A);
    expect(result.current.focusedNodeId).toBe(NODE_A);
    expect(result.current.hasPendingFocus).toBe(false);
  });

  it('animates straight to the new neighborhood when a second node is clicked', () => {
    const { ref, controller } = makeCameraRef();
    const { result } = renderHook(() =>
      useFocusCamera({ cameraRef: ref, layoutSettled: true })
    );

    act(() => result.current.requestFocus(NODE_A));
    act(() => result.current.requestFocus(NODE_B));

    expect(controller.focusNode).toHaveBeenNthCalledWith(1, NODE_A);
    expect(controller.focusNode).toHaveBeenNthCalledWith(2, NODE_B);
    // No intermediate zoom-out between the two neighborhoods.
    expect(controller.resetView).not.toHaveBeenCalled();
    expect(result.current.focusedNodeId).toBe(NODE_B);
  });

  it('queues a click that lands mid-layout and drains it once settled', () => {
    const { ref, controller } = makeCameraRef();
    const { result, rerender } = renderHook(
      ({ settled }: { settled: boolean }) =>
        useFocusCamera({ cameraRef: ref, layoutSettled: settled }),
      { initialProps: { settled: false } }
    );

    act(() => result.current.requestFocus(NODE_A));

    expect(controller.focusNode).not.toHaveBeenCalled();
    expect(result.current.hasPendingFocus).toBe(true);
    // The chip must appear right away even though the camera has not moved.
    expect(result.current.focusedNodeId).toBe(NODE_A);

    act(() => rerender({ settled: true }));

    expect(controller.focusNode).toHaveBeenCalledTimes(1);
    expect(controller.focusNode).toHaveBeenCalledWith(NODE_A);
    expect(result.current.hasPendingFocus).toBe(false);
  });

  it('drains only the most recent queued node', () => {
    const { ref, controller } = makeCameraRef();
    const { result, rerender } = renderHook(
      ({ settled }: { settled: boolean }) =>
        useFocusCamera({ cameraRef: ref, layoutSettled: settled }),
      { initialProps: { settled: false } }
    );

    act(() => result.current.requestFocus(NODE_A));
    act(() => result.current.requestFocus(NODE_B));
    act(() => rerender({ settled: true }));

    expect(controller.focusNode).toHaveBeenCalledTimes(1);
    expect(controller.focusNode).toHaveBeenCalledWith(NODE_B);
  });

  it('discards a queued focus when the graph identity changes', () => {
    const { ref, controller } = makeCameraRef();
    const graphA = {};
    const graphB = {};
    const { result, rerender } = renderHook(
      ({ settled, key }: { settled: boolean; key: unknown }) =>
        useFocusCamera({
          cameraRef: ref,
          layoutSettled: settled,
          graphKey: key,
        }),
      { initialProps: { settled: false, key: graphA as unknown } }
    );

    act(() => result.current.requestFocus(NODE_A));
    act(() => rerender({ settled: false, key: graphB as unknown }));

    expect(result.current.focusedNodeId).toBeNull();
    expect(result.current.hasPendingFocus).toBe(false);

    act(() => rerender({ settled: true, key: graphB as unknown }));

    expect(controller.focusNode).not.toHaveBeenCalled();
  });

  it('discards a queued focus on unmount instead of leaving it pending', () => {
    const { ref, controller } = makeCameraRef();
    const { result, unmount } = renderHook(() =>
      useFocusCamera({ cameraRef: ref, layoutSettled: false })
    );

    act(() => result.current.requestFocus(NODE_A));
    unmount();

    // Nothing can drain the queue into the dead renderer.
    expect(controller.focusNode).not.toHaveBeenCalled();
    expect(controller.resetView).not.toHaveBeenCalled();
  });

  it('clearFocus clears focus, resets the view and notifies the parent', () => {
    const { ref, controller } = makeCameraRef();
    const onFocusCleared = vi.fn();
    const { result } = renderHook(() =>
      useFocusCamera({ cameraRef: ref, layoutSettled: true, onFocusCleared })
    );

    act(() => result.current.requestFocus(NODE_A));
    act(() => {
      result.current.clearFocus();
    });

    expect(result.current.focusedNodeId).toBeNull();
    expect(controller.resetView).toHaveBeenCalledTimes(1);
    expect(onFocusCleared).toHaveBeenCalledTimes(1);
  });

  it('clearFocus({ skipCamera }) clears and notifies but leaves the camera to the caller', () => {
    const { ref, controller } = makeCameraRef();
    const onFocusCleared = vi.fn();
    const { result } = renderHook(() =>
      useFocusCamera({ cameraRef: ref, layoutSettled: true, onFocusCleared })
    );

    act(() => result.current.requestFocus(NODE_A));
    let cleared: boolean | undefined;
    act(() => {
      cleared = result.current.clearFocus({ skipCamera: true });
    });

    expect(cleared).toBe(true);
    expect(result.current.focusedNodeId).toBeNull();
    expect(controller.resetView).not.toHaveBeenCalled();
    expect(onFocusCleared).toHaveBeenCalledTimes(1);
  });

  it('clearFocus also clears a focus that is still queued', () => {
    const { ref, controller } = makeCameraRef();
    const { result, rerender } = renderHook(
      ({ settled }: { settled: boolean }) =>
        useFocusCamera({ cameraRef: ref, layoutSettled: settled }),
      { initialProps: { settled: false } }
    );

    act(() => result.current.requestFocus(NODE_A));
    let cleared = false;
    act(() => {
      cleared = result.current.clearFocus();
    });
    expect(cleared).toBe(true);
    act(() => rerender({ settled: true }));

    expect(result.current.focusedNodeId).toBeNull();
    expect(controller.focusNode).not.toHaveBeenCalled();
    expect(controller.resetView).toHaveBeenCalledTimes(1);
  });

  it('clearFocus no-ops when nothing is focused', () => {
    const { ref, controller } = makeCameraRef();
    const onFocusCleared = vi.fn();
    const { result } = renderHook(() =>
      useFocusCamera({ cameraRef: ref, layoutSettled: true, onFocusCleared })
    );

    act(() => {
      result.current.clearFocus();
    });

    expect(controller.resetView).not.toHaveBeenCalled();
    expect(onFocusCleared).not.toHaveBeenCalled();
  });

  it('binds no keys: Escape alone does not clear focus (Story 86.10)', () => {
    const { ref, controller } = makeCameraRef();
    const { result } = renderHook(() =>
      useFocusCamera({ cameraRef: ref, layoutSettled: true })
    );

    act(() => result.current.requestFocus(NODE_A));
    const event = pressEscape();

    expect(result.current.focusedNodeId).toBe(NODE_A);
    expect(controller.resetView).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('clearFocus reports whether anything was focused', () => {
    const { ref, controller } = makeCameraRef();
    const { result } = renderHook(() =>
      useFocusCamera({ cameraRef: ref, layoutSettled: true })
    );

    let cleared = true;
    act(() => {
      cleared = result.current.clearFocus();
    });
    expect(cleared).toBe(false);
    expect(controller.resetView).not.toHaveBeenCalled();

    act(() => result.current.requestFocus(NODE_A));
    act(() => {
      cleared = result.current.clearFocus();
    });
    expect(cleared).toBe(true);
    expect(controller.resetView).toHaveBeenCalledTimes(1);
  });

  it('tolerates a camera ref that is not wired up yet', () => {
    const emptyRef: { current: FocusCameraController | null } = {
      current: null,
    };
    const { result } = renderHook(() =>
      useFocusCamera({ cameraRef: emptyRef, layoutSettled: true })
    );

    act(() => result.current.requestFocus(NODE_A));
    act(() => {
      result.current.clearFocus();
    });

    expect(result.current.focusedNodeId).toBeNull();
  });
});
