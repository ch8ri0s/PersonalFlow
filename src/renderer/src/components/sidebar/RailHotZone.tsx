// SPDX-License-Identifier: EUPL-1.2
/**
 * RailHotZone — the invisible `--shell-edge-hotzone` (6px) strip on the
 * window's left edge (Story 87.6, DESIGN `{spacing.edge-hotzone}`): an
 * extension of the rail, with the rail's pointer intents and so the same
 * 150ms timer. It is portalled to `<body>` because the shell's inset
 * container clips and transforms its children, and the strip sits in the
 * inset, outside that container. It never covers the Menu button and holds
 * nothing focusable. It renders only while it can expand the rail: the
 * effective state is not `pinned` and `expandOnHover` is on.
 */
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  useUIStore,
  selectExpandOnHover,
  selectNavRailState,
} from '../../stores/uiStore';

interface RailHotZoneProps {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}

export const RailHotZone: React.FC<RailHotZoneProps> = ({
  onPointerEnter,
  onPointerLeave,
}) => {
  const isPinned = useUIStore(selectNavRailState) === 'pinned';
  const expandOnHover = useUIStore(selectExpandOnHover);
  if (isPinned || !expandOnHover) return null;
  return (
    <HotZoneStrip
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    />
  );
};

/**
 * The strip itself. Unmounting under the pointer reports a leave, since the
 * browser sends none for a removed element.
 */
const HotZoneStrip: React.FC<RailHotZoneProps> = ({
  onPointerEnter,
  onPointerLeave,
}) => {
  const hoveredRef = useRef(false);
  const leaveRef = useRef(onPointerLeave);
  leaveRef.current = onPointerLeave;
  useEffect(
    () => () => {
      if (hoveredRef.current) leaveRef.current();
    },
    []
  );
  return createPortal(
    <div
      aria-hidden="true"
      data-rail-hotzone=""
      data-testid="sidebar-hotzone"
      onPointerEnter={() => {
        hoveredRef.current = true;
        onPointerEnter();
      }}
      onPointerLeave={() => {
        hoveredRef.current = false;
        onPointerLeave();
      }}
      className="fixed inset-y-0 left-0 z-40 w-shell-edge-hotzone"
    />,
    globalThis.document.body
  );
};

export default RailHotZone;
