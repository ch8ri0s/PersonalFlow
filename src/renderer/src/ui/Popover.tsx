// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../utils/cn';
import { useLayerPresence } from '../hooks/ui/useLayerPresence';

interface PopoverProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

interface PopoverContentProps {
  className?: string;
  align?: 'start' | 'center' | 'end';
  children: React.ReactNode;
}

interface PopoverContextType {
  open: boolean;
  setOpen: (open: boolean) => void;
  triggerRef: React.RefObject<HTMLElement | null>;
}

const PopoverContext = React.createContext<PopoverContextType>({
  open: false,
  setOpen: () => {},
  triggerRef: { current: null },
});

const Popover: React.FC<PopoverProps> = ({
  open: controlledOpen,
  onOpenChange,
  children,
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const triggerRef = useRef<HTMLElement>(null);

  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  // Counted in `layerCount` while open (Story 86.2) — never a modal.
  useLayerPresence(open);
  const setOpen = (newOpen: boolean) => {
    if (onOpenChange) {
      onOpenChange(newOpen);
    } else {
      setInternalOpen(newOpen);
    }
  };

  return (
    <PopoverContext.Provider value={{ open, setOpen, triggerRef }}>
      {children}
    </PopoverContext.Provider>
  );
};

const PopoverTrigger = React.forwardRef<
  HTMLElement,
  React.HTMLAttributes<HTMLElement>
>(({ className, children, ...props }, ref) => {
  const { setOpen, triggerRef } = React.useContext(PopoverContext);

  const handleClick = () => {
    setOpen(true);
  };
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setOpen(true);
    }
  };

  // The trigger renders as a <div> so existing consumers can nest
  // either bare children OR an inner <button> (e.g. AddTagPopover
  // wraps a <Button>). A real <button> outer would either nest
  // <button><button>, which is invalid HTML, or force every consumer
  // to refactor.
  //
  // To keep axe's `aria-allowed-attr` rule happy when consumers
  // attach `aria-haspopup` / `aria-expanded`, we set
  // `role="button"` + `tabIndex={0}` and a keyboard handler so the
  // generic <div> behaves like a real button at the a11y layer.
  // Consumers can still override `role` or `tabIndex` via {...props}.
  return (
    <div
      role="button"
      tabIndex={0}
      ref={(node) => {
        if (triggerRef) {
          (triggerRef as React.MutableRefObject<HTMLElement | null>).current =
            node;
        }
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLElement | null>).current = node;
        }
      }}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={cn(className)}
      {...props}
    >
      {children}
    </div>
  );
});
PopoverTrigger.displayName = 'PopoverTrigger';

const PopoverContent: React.FC<PopoverContentProps> = ({
  className,
  align = 'center',
  children,
}) => {
  const { open, setOpen, triggerRef } = React.useContext(PopoverContext);
  const contentRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || !contentRef.current) return;

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const contentRect = contentRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let top = triggerRect.bottom + 4;
    let left: number;

    switch (align) {
      case 'start':
        left = triggerRect.left;
        break;
      case 'end':
        left = triggerRect.right - contentRect.width;
        break;
      case 'center':
      default:
        left = triggerRect.left + (triggerRect.width - contentRect.width) / 2;
        break;
    }

    // Clamp to viewport edges with 8px padding
    if (left + contentRect.width > viewportWidth - 8) {
      left = viewportWidth - contentRect.width - 8;
    }
    if (left < 8) {
      left = 8;
    }

    // If not enough room below, show above the trigger
    if (top + contentRect.height > viewportHeight - 8) {
      top = triggerRect.top - contentRect.height - 4;
    }

    setPosition({ top, left });
  }, [align, triggerRef]);

  useEffect(() => {
    if (!open) return;

    // Initial position after first render
    window.requestAnimationFrame(updatePosition);
  }, [open, updatePosition]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        contentRef.current &&
        !contentRef.current.contains(event.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
        document.removeEventListener('keydown', handleEscape);
      };
    }
  }, [open, setOpen, triggerRef]);

  if (!open) return null;

  return createPortal(
    <div
      ref={contentRef}
      style={{ top: position.top, left: position.left }}
      className={cn(
        'fixed z-50 min-w-[8rem] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-lg',
        className
      )}
    >
      {children}
    </div>,
    document.body
  );
};

export { Popover, PopoverTrigger, PopoverContent };
