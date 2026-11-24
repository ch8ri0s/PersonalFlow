// SPDX-License-Identifier: EUPL-1.2
/**
 * Edge Context Menu (inferred connections)
 *
 * Right-click menu for a dashed inferred co-attendance edge. Shows the evidence
 * inline (visible text, not tooltip-only — screen-reader accessible per the
 * accessibility no-go) and offers Confirm / Dismiss actions.
 *
 * The header and the evidence sit in the positioned wrapper, outside the
 * inner `role="menu"`, which holds only items; the menu references the
 * evidence through `aria-describedby`. Keyboard and focus behaviour is shared
 * with `EntityContextMenu` (`useContextMenuDismiss`, DW-246/247).
 */

import React, { useId, useRef } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { useTranslation } from '../../hooks';
import { useContextMenuDismiss } from './useContextMenuDismiss';

export interface EdgeContextMenuProps {
  x: number;
  y: number;
  evidence: string;
  onClose: () => void;
  onConfirm: () => void;
  onDismiss: () => void;
  /** Focus target when the element focused before the open is gone. */
  getFocusFallback?: () => HTMLElement | null;
}

export const EdgeContextMenu: React.FC<EdgeContextMenuProps> = ({
  x,
  y,
  evidence,
  onClose,
  onConfirm,
  onDismiss,
  getFocusFallback,
}) => {
  const { tGraphMode } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const evidenceId = useId();
  const { restoreFocus } = useContextMenuDismiss(
    ref,
    onClose,
    `${evidence}@${x},${y}`,
    getFocusFallback
  );
  /** An item runs its action, then focus returns to where it was. */
  const run = (action: () => void) => () => {
    action();
    restoreFocus();
  };

  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="fixed z-50 bg-popover text-popover-foreground border rounded-lg shadow-lg py-1 min-w-[220px] max-w-[280px]"
      style={{ left: x, top: y }}
    >
      <div className="px-3 py-2 text-sm font-semibold border-b">
        {tGraphMode('contextMenu.inferredLabel')}
      </div>

      {/* Evidence — visible, not tooltip-only (a11y no-go) */}
      <p
        id={evidenceId}
        className="px-3 py-2 text-xs text-muted-foreground whitespace-pre-line"
      >
        {evidence}
      </p>

      <div role="separator" className="border-t my-1" />

      <div
        role="menu"
        aria-label={tGraphMode('contextMenu.inferredLabel')}
        aria-describedby={evidenceId}
      >
        <EdgeMenuItem onClick={run(onConfirm)}>
          <Check className="h-4 w-4" />
          {tGraphMode('contextMenu.confirmInference')}
        </EdgeMenuItem>

        <EdgeMenuItem
          onClick={run(onDismiss)}
          className="text-destructive hover:bg-destructive/10"
        >
          <X className="h-4 w-4" />
          {tGraphMode('contextMenu.dismissInference')}
        </EdgeMenuItem>
      </div>
    </div>
  );
};

interface EdgeMenuItemProps {
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}

const EdgeMenuItem: React.FC<EdgeMenuItemProps> = ({
  onClick,
  children,
  className = '',
}) => (
  <button
    role="menuitem"
    tabIndex={-1}
    className={cn(
      'w-full px-3 py-2 text-sm text-left hover:bg-accent hover:text-accent-foreground flex items-center gap-2 transition-colors',
      className
    )}
    onClick={onClick}
  >
    {children}
  </button>
);
