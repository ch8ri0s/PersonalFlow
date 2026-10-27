// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedInColumn — the in-flow right-hand column on `/contacts/:id` that
 * replaces the LinkedIn tab (Story 87.5; AD-109, AD-113, AD-115).
 *
 * `<aside id="linkedin-column" aria-labelledby>` named by its "LinkedIn"
 * heading (`tabindex="-1"`, the focus target when "Enrich" opens it), with
 * an icon-only close button and a 1px left border. Its width is
 * `--shell-linkedin-column-width` (380px), or `-compact` (350px) below
 * 1400px; only that width animates — 180ms ease-out from 0 when the user
 * opens it and back to 0 on close (then it unmounts), instant under
 * `prefers-reduced-motion`. It is `sticky top-0` inside `<main>` (which
 * stays the page's scroller) and as tall as `<main>`'s visible area. `Esc` with focus inside
 * closes it unless something inside handled the key first
 * (`defaultPrevented`) or the key is auto-repeating (Story 87.12). The column publishes `--linkedin-column-inset`.
 *
 * The open / close / focus / exclusion rules live in its owner,
 * `useLinkedInColumn`; this component only renders.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Button } from '../../../ui';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../ui/Tooltip';
import { cn } from '../../../utils/cn';
import { useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { LinkedInColumnContent } from './LinkedInColumnContent';
import { useLinkedInColumnInset } from './useLinkedInColumnInset';
import { useStickyColumnHeight } from './useStickyColumnHeight';
import type { LinkedInColumnApi } from './useLinkedInColumn';
import {
  LINKEDIN_COLUMN_ID,
  LINKEDIN_COLUMN_TITLE_ID,
} from '../../../config/shellIds';

export interface LinkedInColumnProps {
  column: Pick<
    LinkedInColumnApi,
    | 'isOpen'
    | 'isCompact'
    | 'openSource'
    | 'headingRef'
    | 'columnRef'
    | 'close'
    | 'finishClose'
  >;
  contactId: string;
  contactLinkedInUrl: string | null;
  onUrlSaved: (url: string) => void;
  onContactRefreshed: () => void;
}

/**
 * `Esc` inside the column closes it, unless already handled inside. Listened
 * for on `document` (bubble phase) so React handlers inside the column —
 * dispatched from the root container, below `document` — run first and can
 * `preventDefault()`.
 */
const useColumnEscape = (node: HTMLElement | null, close: () => void) => {
  useEffect(() => {
    if (!node) return undefined;
    const doc = globalThis.document;
    const handler = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // A held Esc after a forwarded `escape` stops at the profile stop.
      if (event.repeat) return;
      if (!(event.target instanceof Node) || !node.contains(event.target)) {
        return;
      }
      event.preventDefault();
      close();
    };
    doc.addEventListener('keydown', handler);
    return () => doc.removeEventListener('keydown', handler);
  }, [node, close]);
};

/** False for one frame after a user open, so the width transitions from 0. */
const useExpanded = (animate: boolean): boolean => {
  const [expanded, setExpanded] = useState(!animate);
  useEffect(() => {
    if (expanded) return undefined;
    const raf = globalThis.requestAnimationFrame(() => setExpanded(true));
    return () => globalThis.cancelAnimationFrame(raf);
  }, [expanded]);
  return expanded;
};

/** Safety net when `transitionend` never fires (hidden window, no layout). */
const CLOSE_FALLBACK_MS = 260;

/**
 * While closing, unmount once the width transition ends (or after the
 * fallback); the owner already unmounted at once under reduced motion.
 */
const useCloseAnimationEnd = (
  node: HTMLElement | null,
  isOpen: boolean,
  finishClose: () => void
) => {
  useEffect(() => {
    if (isOpen || !node) return undefined;
    const onEnd = (event: TransitionEvent) => {
      if (event.target === node && event.propertyName === 'width') {
        finishClose();
      }
    };
    node.addEventListener('transitionend', onEnd);
    const timer = globalThis.setTimeout(finishClose, CLOSE_FALLBACK_MS);
    return () => {
      node.removeEventListener('transitionend', onEnd);
      globalThis.clearTimeout(timer);
    };
  }, [node, isOpen, finishClose]);
};

export const LinkedInColumn: React.FC<LinkedInColumnProps> = ({
  column,
  contactId,
  contactLinkedInUrl,
  onUrlSaved,
  onContactRefreshed,
}) => {
  const { t } = useTranslation();
  const { isOnline, isLoading } = useNetworkStatus({
    notifyOnReconnect: false,
  });
  const { columnRef, isCompact, isOpen, close, finishClose } = column;
  const [node, setNode] = useState<HTMLElement | null>(null);
  const setColumnNode = useCallback(
    (element: HTMLElement | null) => {
      columnRef.current = element;
      setNode(element);
    },
    [columnRef]
  );
  useLinkedInColumnInset(node);
  useColumnEscape(node, close);
  useStickyColumnHeight(node);
  useCloseAnimationEnd(node, isOpen, finishClose);
  const expanded = useExpanded(column.openSource === 'user') && isOpen;
  const widthClass = isCompact
    ? 'w-shell-linkedin-column-width-compact'
    : 'w-shell-linkedin-column-width';
  const closeLabel = t('linkedinTab.column.close');

  return (
    <aside
      ref={setColumnNode}
      id={LINKEDIN_COLUMN_ID}
      aria-labelledby={LINKEDIN_COLUMN_TITLE_ID}
      data-testid="linkedin-column"
      data-compact={isCompact ? 'true' : 'false'}
      data-state={isOpen ? 'open' : 'closing'}
      className={cn(
        'sticky top-0 shrink-0 self-start overflow-hidden border-l border-border bg-background',
        'transition-[width] duration-180 ease-out motion-reduce:transition-none',
        expanded ? widthClass : 'w-0'
      )}
    >
      {/* Full width of the aside, so the profile container resizes with the
          open animation and the controller's observer re-bounds the view. */}
      <div className="flex h-full w-full min-w-0 flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
          <h2
            ref={column.headingRef}
            id={LINKEDIN_COLUMN_TITLE_ID}
            tabIndex={-1}
            className="text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm"
          >
            {t('linkedinTab.column.title')}
          </h2>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={close}
                aria-label={closeLabel}
                data-testid="linkedin-column-close"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            {/* Opens to the left, away from the native view below. */}
            <TooltipContent side="left">
              <span aria-hidden="true">{closeLabel}</span>
            </TooltipContent>
          </Tooltip>
        </div>
        <LinkedInColumnContent
          key={contactId}
          contactId={contactId}
          isOnline={isOnline}
          // The view attaches only once the network status is known and
          // never while the column animates closed.
          isActive={isOpen && !isLoading}
          contactLinkedInUrl={contactLinkedInUrl}
          onUrlSaved={onUrlSaved}
          onContactRefreshed={onContactRefreshed}
        />
      </div>
    </aside>
  );
};
