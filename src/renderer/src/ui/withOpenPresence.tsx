// SPDX-License-Identifier: EUPL-1.2
/**
 * withOpenPresence — wrap a Radix root (`Dialog`, `AlertDialog`,
 * `DropdownMenu`, `Select`) so it reports whether it is open through a
 * presence hook (`useModalPresence` or `useLayerPresence`), without taking
 * control of it (Story 86.2).
 *
 * The wrapper keeps the root's props and behaviour and forwards every prop.
 * Controlled (`open` defined): that value is the presence, and change requests
 * leave the mirror alone — like Radix's own uncontrolled state. Uncontrolled:
 * Radix still owns the state; `defaultOpen` and every `onOpenChange` are
 * mirrored into local state. The caller's `onOpenChange` is always called.
 */

import React, { useCallback, useState } from 'react';

interface OpenableRootProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?(open: boolean): void;
}

export function withOpenPresence<P extends OpenableRootProps>(
  Root: React.FC<P>,
  usePresence: (open: boolean) => void
): React.FC<P> {
  const PresenceRoot: React.FC<P> = (props) => {
    const { open, defaultOpen = false, onOpenChange } = props;
    const [mirroredOpen, setMirroredOpen] = useState(defaultOpen);

    const handleOpenChange = useCallback(
      (next: boolean) => {
        // A controlled parent decides; mirror only Radix-owned state
        if (open === undefined) setMirroredOpen(next);
        onOpenChange?.(next);
      },
      [open, onOpenChange]
    );

    usePresence(open ?? mirroredOpen);

    return <Root {...props} onOpenChange={handleOpenChange} />;
  };
  // Radix roots ship a function `.name` (via their bundler's `__name`) but no
  // `.displayName`. Prefer displayName when present; otherwise keep DevTools
  // readable via the function name.
  PresenceRoot.displayName = Root.displayName ?? Root.name;
  return PresenceRoot;
}
