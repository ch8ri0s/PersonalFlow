// SPDX-License-Identifier: EUPL-1.2
/**
 * PinControl — the two pin toggles: the 26px pin in the Classic flyout header
 * (`variant="pin"`) and the 32px top-bar Menu button (`variant="menu"`,
 * `sidebar-toggle-btn`) (Story 87.8; AD-104, AD-107, AD-111).
 *
 * - Both are `<button aria-pressed>` reading only `selectPinPressed`,
 *   `selectPinAvailable` and `selectPinBlockReason`. Name: `sidebar.pin` /
 *   `sidebar.unpin` by pressed state; the ⌘B / Ctrl+B hint is the tooltip's
 *   kbd and `aria-keyshortcuts`.
 * - Pressed: a filled glyph in `nav-active-bar` on a `nav-active-bg` square;
 *   unpressed: the outline glyph.
 * - Blocked (window < 1024px, or the LinkedIn column holds the rail):
 *   `aria-disabled`, 50% opacity, still focusable, `aria-describedby` the
 *   reason, the tooltip shows the reason, and activation never calls
 *   `togglePinned` (⌘B still does, which announces the reason).
 * - Hidden on the rail while it has focus (a collapse), the pin hands focus
 *   to `focusFallback` — the nav's current tab stop — so it is never
 *   stranded.
 * - The inverted shell tooltip only repeats the name or the description, so
 *   its content is `aria-hidden`. It opens after the shell provider's 300ms
 *   hover delay, at once on focus, and closes on blur, leave or `Esc`.
 */
import React, { useCallback, useId, useLayoutEffect, useRef } from 'react';
import { PanelLeft, Pin } from 'lucide-react';
import { useTranslation } from '../../hooks';
import {
  useUIStore,
  PIN_BLOCKED_ANNOUNCEMENT,
  selectPinAvailable,
  selectPinBlockReason,
  selectPinPressed,
} from '../../stores/uiStore';
import {
  SHELL_TOOLTIP_OFFSET,
  TOPBAR_TOOLTIP_OFFSET,
  Tooltip,
  TooltipContent,
  TooltipKbd,
  TooltipTrigger,
} from '../../ui';
import { cn } from '../../utils/cn';
import { formatShortcut, isMac } from '../../utils/platform';

export type PinControlVariant = 'pin' | 'menu';

const BASE_CLASS =
  'inline-flex shrink-0 items-center justify-center text-shell-nav-fg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shell-focus-ring focus-visible:ring-offset-2';

const VARIANT_CLASS: Record<PinControlVariant, string> = {
  pin: 'size-shell-pin rounded-shell-sm focus-visible:ring-offset-shell-sidebar-bg',
  menu: 'size-shell-topbar-icon rounded-shell-md focus-visible:ring-offset-shell-topbar-bg',
};

const PRESSED_CLASS = 'bg-shell-nav-active-bg text-shell-nav-active-bar';
const HOVER_CLASS = 'hover:bg-shell-nav-hover-bg hover:text-shell-nav-fg';
const BLOCKED_CLASS = 'cursor-default opacity-50';

/** The button's classes for a variant and state. */
export const pinControlClass = (
  variant: PinControlVariant,
  pressed: boolean,
  available: boolean
): string =>
  cn(
    BASE_CLASS,
    VARIANT_CLASS[variant],
    pressed ? PRESSED_CLASS : available && HOVER_CLASS,
    !available && BLOCKED_CLASS
  );

interface PinControlProps {
  variant: PinControlVariant;
  /** Pin only: hidden with `visibility: hidden` on the rail (never removed). */
  hidden?: boolean;
  /**
   * Pin only: where focus goes when the control is hidden while it holds
   * focus (the nav's current tab stop), so focus is never stranded.
   */
  focusFallback?: () => HTMLElement | null;
  className?: string;
  style?: React.CSSProperties;
  'data-testid'?: string;
}

/** What both controls show for the current pin state. */
interface PinControlState {
  pressed: boolean;
  available: boolean;
  name: string;
  /** The block reason's text, or `null` while pinning is available. */
  reason: string | null;
  onClick: () => void;
}

/** Reads only the three pin selectors; activation is a no-op while blocked. */
const usePinControlState = (): PinControlState => {
  const { t, tSidebar } = useTranslation();
  const pressed = useUIStore(selectPinPressed);
  const available = useUIStore(selectPinAvailable);
  const blockReason = useUIStore(selectPinBlockReason);
  const togglePinned = useUIStore((state) => state.togglePinned);

  const onClick = useCallback(() => {
    if (available) togglePinned();
  }, [available, togglePinned]);

  return {
    pressed,
    available,
    name: tSidebar(pressed ? 'unpin' : 'pin'),
    // One key per reason, shared with `togglePinned`'s announcement.
    reason:
      blockReason === null ? null : t(PIN_BLOCKED_ANNOUNCEMENT[blockReason]),
    onClick,
  };
};

/**
 * The tooltip placement: right of the pin (`--shell-tooltip-offset`), below
 * the Menu button like every top-bar tooltip.
 */
const TOOLTIP_PLACEMENT: Record<
  PinControlVariant,
  { side: 'right' | 'bottom'; sideOffset: number }
> = {
  pin: { side: 'right', sideOffset: SHELL_TOOLTIP_OFFSET },
  menu: { side: 'bottom', sideOffset: TOPBAR_TOOLTIP_OFFSET },
};

export const PinControl: React.FC<PinControlProps> = ({
  variant,
  hidden = false,
  focusFallback,
  className,
  style,
  'data-testid': testId,
}) => {
  const { pressed, available, name, reason, onClick } = usePinControlState();
  const descriptionId = useId();
  const Glyph = variant === 'pin' ? Pin : PanelLeft;
  const placement = TOOLTIP_PLACEMENT[variant];
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Hiding the focused pin (collapse to the rail) would strand focus.
  useLayoutEffect(() => {
    const button = buttonRef.current;
    if (hidden && button && button === document.activeElement) {
      focusFallback?.()?.focus();
    }
  }, [hidden, focusFallback]);

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            ref={buttonRef}
            type="button"
            onClick={onClick}
            aria-label={name}
            aria-pressed={pressed}
            aria-disabled={available ? undefined : true}
            aria-describedby={reason === null ? undefined : descriptionId}
            aria-keyshortcuts={isMac() ? 'Meta+B' : 'Control+B'}
            data-testid={testId}
            data-pin-control={variant}
            className={cn(
              pinControlClass(variant, pressed, available),
              className
            )}
            // A hidden pin is never a Tab stop: `visibility: hidden` inline,
            // and `tabIndex` for engines that ignore it in the tab order.
            style={hidden ? { ...style, visibility: 'hidden' } : style}
            tabIndex={hidden ? -1 : undefined}
          >
            <PinGlyph
              Glyph={Glyph}
              pressed={pressed}
              partialFill={variant === 'menu'}
            />
          </button>
        </TooltipTrigger>
        <TooltipContent
          variant="inverted"
          ariaHidden
          side={placement.side}
          sideOffset={placement.sideOffset}
          data-testid={testId ? `${testId}-tooltip` : undefined}
        >
          {reason ?? (
            <>
              <span>{name}</span>
              <TooltipKbd>{formatShortcut('B')}</TooltipKbd>
            </>
          )}
        </TooltipContent>
      </Tooltip>
      {reason !== null && (
        <span id={descriptionId} hidden>
          {reason}
        </span>
      )}
    </>
  );
};

/**
 * Filled when pressed, outline otherwise. The Menu glyph (a panel) is
 * filled at 35% so its divider stays visible.
 */
const PinGlyph: React.FC<{
  Glyph: typeof Pin;
  pressed: boolean;
  partialFill: boolean;
}> = ({ Glyph, pressed, partialFill }) => (
  <Glyph
    size={16}
    aria-hidden="true"
    data-glyph={pressed ? 'filled' : 'outline'}
    fill={pressed ? 'currentColor' : 'none'}
    fillOpacity={pressed && partialFill ? 0.35 : undefined}
  />
);

export default PinControl;
