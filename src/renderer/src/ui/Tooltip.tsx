// SPDX-License-Identifier: EUPL-1.2
import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { useState, useRef, useEffect } from 'react';
import { cn } from '../utils/cn';

const TooltipProvider = TooltipPrimitive.Provider;

const Tooltip = TooltipPrimitive.Root;

const TooltipTrigger = TooltipPrimitive.Trigger;

/**
 * `default` — the surface-coloured product tooltip.
 * `inverted` — the shell tooltip (Story 87.8, DESIGN › tooltip): `tooltip-bg`
 * / `tooltip-fg`, `rounded.sm`, 4px 8px, no shadow, a 120ms opacity fade-in
 * (none under `prefers-reduced-motion: reduce`; the open delay is the
 * provider's and stays). Placement (`side`, `sideOffset`) is the caller's.
 */
export type TooltipContentVariant = 'default' | 'inverted';

/** The pin's tooltip gap, `--shell-tooltip-offset` (DESIGN › tooltip). */
export const SHELL_TOOLTIP_OFFSET = 10;

/** The gap below every top-bar button (Menu, bell, AI toggle). */
export const TOPBAR_TOOLTIP_OFFSET = 6;

const DEFAULT_CLASS =
  // Strip design: no borders/shadows
  'z-50 overflow-hidden rounded-md bg-[var(--surface-default)] px-3 py-1.5 text-xs text-[var(--color-gray-700)] dark:text-[var(--color-gray-200)] animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2';

/**
 * The inverted shell tooltip; the fade only runs when motion is allowed. It
 * fades in only, and only while open: on close its animation becomes `none`,
 * so Radix unmounts it at once. A closing tooltip that stayed mounted would
 * keep its dismissable layer, which swallows the next `Esc` meant for the
 * sidebar or the graph.
 */
export const INVERTED_TOOLTIP_CLASS =
  'z-50 flex items-center gap-1.5 rounded-shell-sm bg-shell-tooltip-bg px-2 py-1 font-shell text-shell-tooltip text-shell-tooltip-fg motion-safe:data-[state=delayed-open]:animate-shell-tooltip-in motion-safe:data-[state=instant-open]:animate-shell-tooltip-in';

interface TooltipContentProps extends React.ComponentPropsWithoutRef<
  typeof TooltipPrimitive.Content
> {
  variant?: TooltipContentVariant;
  /**
   * The tooltip repeats what the trigger's accessible name (or description)
   * already says: hide the content from assistive tech and unlink it from
   * the trigger's `aria-describedby`, so it is not read twice.
   */
  ariaHidden?: boolean;
}

/**
 * Radix points the trigger's `aria-describedby` at the open content; when the
 * content is `aria-hidden` that only repeats the name, so drop the content's
 * id from every element it describes (other description ids stay).
 */
function unlinkDescribedBy(content: HTMLElement | null): void {
  const id = content?.id;
  if (!id) return;
  for (const element of Array.from(
    document.querySelectorAll('[aria-describedby]')
  )) {
    const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/);
    if (!ids.includes(id)) continue;
    const rest = ids.filter((token) => token !== '' && token !== id);
    if (rest.length > 0)
      element.setAttribute('aria-describedby', rest.join(' '));
    else element.removeAttribute('aria-describedby');
  }
}

const TooltipContent = React.forwardRef<
  React.ElementRef<typeof TooltipPrimitive.Content>,
  TooltipContentProps
>(
  (
    { className, sideOffset = 4, variant = 'default', ariaHidden, ...props },
    ref
  ) => {
    // The content mounts on open while this wrapper does not re-render (it
    // is no context consumer), so unlink from the ref, which attaches in the
    // same commit as the trigger's new `aria-describedby`.
    const setRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        if (node && ariaHidden) unlinkDescribedBy(node);
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      },
      [ref, ariaHidden]
    );
    return (
      <TooltipPrimitive.Content
        ref={setRef}
        sideOffset={sideOffset}
        aria-hidden={ariaHidden ? true : undefined}
        data-variant={variant}
        className={cn(
          variant === 'inverted' ? INVERTED_TOOLTIP_CLASS : DEFAULT_CLASS,
          className
        )}
        {...props}
      />
    );
  }
);
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

/** A shortcut hint inside an inverted tooltip, at 70% opacity. */
const TooltipKbd: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="font-shell text-shell-tooltip-kbd opacity-70">{children}</kbd>
);

// Custom tooltip for hover functionality
interface SimpleTooltipProps {
  content: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  delay?: number;
}

export const SimpleTooltip: React.FC<SimpleTooltipProps> = ({
  content,
  children,
  className,
  disabled = false,
  delay = 500,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  const showTooltip = (event: React.MouseEvent) => {
    if (disabled) return;

    const rect = event.currentTarget.getBoundingClientRect();
    setPosition({
      top: rect.top - 8,
      left: rect.left + rect.width / 2,
    });

    timeoutRef.current = setTimeout(() => {
      setIsVisible(true);
    }, delay);
  };

  const hideTooltip = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    setIsVisible(false);
  };

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  return (
    <>
      <div
        ref={triggerRef}
        onMouseEnter={showTooltip}
        onMouseLeave={hideTooltip}
        className="inline-block"
      >
        {children}
      </div>

      {isVisible && !disabled && (
        <div
          className={cn(
            // Strip design: no shadow/border
            'fixed z-50 px-3 py-2 text-sm bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] rounded-md transform -translate-x-1/2 -translate-y-full pointer-events-none',
            'max-w-xs break-words',
            className
          )}
          style={{
            top: position.top,
            left: position.left,
          }}
        >
          {content}
          <div className="absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-[var(--surface-default)]" />
        </div>
      )}
    </>
  );
};

export { Tooltip, TooltipTrigger, TooltipContent, TooltipKbd, TooltipProvider };
