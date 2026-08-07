// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Unit tests for useModeFocusHandoff (Story 61.4) — the two-phase
 * arm-on-false / fire-on-true machine that carries focus across a mode switch.
 *
 * The failure this guards against is silent: firing at mode-change time takes
 * `useFocusCamera`'s settled branch against the OUTGOING graph (which still
 * reports `layoutSettled === true`) while `cameraRef.current` is transiently
 * null, leaving focus state set with no queue to drain.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  useModeFocusHandoff,
  type FocusedEntitySnapshot,
} from '../../../src/renderer/src/hooks/domain/useModeFocusHandoff';

const CONTACT = 'contact-1';
const COMPANY = 'company-1';

interface HarnessProps {
  graphNodeMode: string;
  layoutSettled: boolean;
}

function setup(options?: {
  focused?: FocusedEntitySnapshot | null;
  visibleIds?: string[];
}) {
  const focusedEntityRef = {
    current: options?.focused ?? null,
  } as { current: FocusedEntitySnapshot | null };
  const visibleIds = options?.visibleIds ?? [CONTACT];

  const requestFocus = vi.fn();
  const resetView = vi.fn();
  const onResetDecision = vi.fn();
  const isEntityVisible = vi.fn((id: string) => visibleIds.includes(id));

  const view = renderHook(
    (props: HarnessProps) =>
      useModeFocusHandoff({
        graphNodeMode: props.graphNodeMode,
        layoutSettled: props.layoutSettled,
        focusedEntityRef,
        isEntityVisible,
        requestFocus,
        resetView,
        onResetDecision,
      }),
    // The outgoing graph is settled at the moment the mode flips — that is
    // exactly the state the naive implementation misreads.
    {
      initialProps: { graphNodeMode: 'workRelationships', layoutSettled: true },
    }
  );

  return {
    ...view,
    focusedEntityRef,
    requestFocus,
    resetView,
    onResetDecision,
    isEntityVisible,
  };
}

describe('useModeFocusHandoff', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('re-focuses a Contact only after the NEW graph goes false → true', () => {
    const h = setup({ focused: { nodeId: CONTACT, entityType: 'Contact' } });

    // Mode flips; the outgoing graph is still settled.
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    expect(h.requestFocus).not.toHaveBeenCalled();
    expect(h.resetView).not.toHaveBeenCalled();

    // New graph reports "layout restarting" — arm, still no camera work.
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: false });
    expect(h.requestFocus).not.toHaveBeenCalled();

    // New graph settles — now it fires, once.
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    expect(h.requestFocus).toHaveBeenCalledExactlyOnceWith(CONTACT);
    expect(h.resetView).not.toHaveBeenCalled();
  });

  it('does not fire again on a later settle bump', () => {
    const h = setup({ focused: { nodeId: CONTACT, entityType: 'Contact' } });

    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: false });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    expect(h.requestFocus).toHaveBeenCalledTimes(1);

    // A min-connections re-apply or resize re-layout must not re-trigger it.
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: false });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    expect(h.requestFocus).toHaveBeenCalledTimes(1);
  });

  it('degrades to resetView when the target is hidden in the new mode', () => {
    const h = setup({
      focused: { nodeId: CONTACT, entityType: 'Contact' },
      visibleIds: [], // the contact has no visible node after the switch
    });

    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: false });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });

    expect(h.isEntityVisible).toHaveBeenCalledWith(CONTACT);
    expect(h.requestFocus).not.toHaveBeenCalled();
    expect(h.resetView).toHaveBeenCalledTimes(1);
  });

  it('clears selection immediately for a Company, then frames the extent', () => {
    const h = setup({ focused: { nodeId: COMPANY, entityType: 'Company' } });

    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    // Selection and panel clear straight away…
    expect(h.onResetDecision).toHaveBeenCalledTimes(1);
    // …but the camera still waits for the new layout.
    expect(h.resetView).not.toHaveBeenCalled();

    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: false });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });

    expect(h.resetView).toHaveBeenCalledTimes(1);
    expect(h.requestFocus).not.toHaveBeenCalled();
  });

  it('does nothing at all when nothing was focused', () => {
    const h = setup({ focused: null });

    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: false });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });

    expect(h.requestFocus).not.toHaveBeenCalled();
    expect(h.resetView).not.toHaveBeenCalled();
    expect(h.onResetDecision).not.toHaveBeenCalled();
  });

  it('drops the intent when a second mode change lands before it fires', () => {
    const h = setup({ focused: { nodeId: CONTACT, entityType: 'Contact' } });

    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: false });

    // User flips back before the tag layout ever settled. The focus ref was
    // cleared by the graph-identity discard in the meantime.
    h.focusedEntityRef.current = null;
    h.rerender({ graphNodeMode: 'workRelationships', layoutSettled: false });
    h.rerender({ graphNodeMode: 'workRelationships', layoutSettled: true });

    expect(h.requestFocus).not.toHaveBeenCalled();
    expect(h.resetView).not.toHaveBeenCalled();
  });

  it('replaces a pending intent with the newest mode switch decision', () => {
    const h = setup({ focused: { nodeId: CONTACT, entityType: 'Contact' } });

    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: false });

    // Second switch, this time with a Company focused → reset wins.
    h.focusedEntityRef.current = { nodeId: COMPANY, entityType: 'Company' };
    h.rerender({ graphNodeMode: 'workRelationships', layoutSettled: false });
    h.rerender({ graphNodeMode: 'workRelationships', layoutSettled: true });

    expect(h.requestFocus).not.toHaveBeenCalled();
    expect(h.resetView).toHaveBeenCalledTimes(1);
  });

  it('drops the intent on unmount', () => {
    const h = setup({ focused: { nodeId: CONTACT, entityType: 'Contact' } });

    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: true });
    h.rerender({ graphNodeMode: 'tagLinked', layoutSettled: false });
    h.unmount();

    expect(h.requestFocus).not.toHaveBeenCalled();
    expect(h.resetView).not.toHaveBeenCalled();
  });

  it('ignores settle transitions while the mode never changed', () => {
    const h = setup({ focused: { nodeId: CONTACT, entityType: 'Contact' } });

    h.rerender({ graphNodeMode: 'workRelationships', layoutSettled: false });
    h.rerender({ graphNodeMode: 'workRelationships', layoutSettled: true });

    expect(h.requestFocus).not.toHaveBeenCalled();
    expect(h.resetView).not.toHaveBeenCalled();
  });
});
