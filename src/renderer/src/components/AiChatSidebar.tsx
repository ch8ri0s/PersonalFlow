// SPDX-License-Identifier: EUPL-1.2
/**
 * AiChatSidebar - right-rail chat panel.
 *
 * Story 38.5: mounts the real AIContextualChat component inside the
 * shell that was previously a "Coming Soon" placeholder. Width
 * persistence, resize handle, and close-button behaviour are
 * unchanged so existing users keep their layout.
 *
 * Accessibility:
 *   - `<aside>` landmark with a translated aria-label.
 *   - On close, focus returns to the trigger element recorded in the
 *     ui store (AC #6). If no trigger ref is available we fall back
 *     to silent — focus management degrades gracefully.
 *
 * The heavy chat logic (session restore, IPC, message list) lives in
 * AIContextualChat + useChatMessages.
 */

import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import AIContextualChat from './AIAssistant/components/AIContextualChat';

const STORAGE_KEY = 'personalflow:aiChatSidebarWidth';
const DEFAULT_WIDTH = 384;
const MIN_WIDTH = 320;
const MAX_WIDTH = 640;

function getPersistedWidth(): number {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (stored !== null && stored !== undefined) {
      const n = Number(stored);
      if (!Number.isNaN(n) && n >= MIN_WIDTH && n <= MAX_WIDTH) return n;
    }
  } catch {
    // localStorage unavailable
  }
  return DEFAULT_WIDTH;
}

interface AiChatSidebarProps {
  onClose: () => void;
  /**
   * Route-derived page identifier used by AIContextualChat to pick
   * suggested queries. Defaults to 'dashboard' when not supplied.
   */
  currentPage?: string;
  /**
   * Optional route-scoped selection (e.g. the contact entity on
   * /contact/:id) — piped through to AIContextualChat so follow-up
   * messages can target the right entity for enrichment.
   */
  selectedData?: unknown;
  /**
   * Optional trigger element ref to return focus to on close. When
   * omitted, focus restoration is skipped (e.g. Escape-close from
   * inside the panel with no originating trigger).
   */
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export const AiChatSidebar: React.FC<AiChatSidebarProps> = ({
  onClose,
  currentPage = 'dashboard',
  selectedData,
  triggerRef,
}) => {
  const { t } = useTranslation();
  const [width, setWidth] = useState(getPersistedWidth);
  const isDragging = useRef(false);
  const startX = useRef(0);
  const startWidth = useRef(0);
  const asideRef = useRef<HTMLElement>(null);

  const persistWidth = useCallback((w: number) => {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, String(w));
    } catch {
      // localStorage unavailable
    }
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      isDragging.current = true;
      startX.current = e.clientX;
      startWidth.current = width;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    },
    [width]
  );

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!isDragging.current) return;
    // Dragging the left edge leftwards increases width.
    const delta = startX.current - e.clientX;
    const next = Math.min(
      MAX_WIDTH,
      Math.max(MIN_WIDTH, startWidth.current + delta)
    );
    setWidth(next);
  }, []);

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging.current) return;
      isDragging.current = false;
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      const delta = startX.current - e.clientX;
      const final = Math.min(
        MAX_WIDTH,
        Math.max(MIN_WIDTH, startWidth.current + delta)
      );
      persistWidth(final);
    },
    [persistWidth]
  );

  // Prevent text selection while dragging.
  useEffect(() => {
    const prevent = (e: Event) => {
      if (isDragging.current) e.preventDefault();
    };
    document.addEventListener('selectstart', prevent);
    return () => document.removeEventListener('selectstart', prevent);
  }, []);

  // Story 38.5 AC #6: focus message input on open; return focus to the
  // triggering element when the panel unmounts.
  useEffect(() => {
    const input = asideRef.current?.querySelector<HTMLElement>(
      'input, textarea, [contenteditable="true"]'
    );
    input?.focus();
    const trigger = triggerRef?.current;
    return () => {
      trigger?.focus();
    };
  }, [triggerRef]);

  // Story 38.5 AC #4: Escape closes the panel when focus is inside it.
  // Attached via useEffect on the aside DOM node rather than a JSX
  // onKeyDown handler — the latter triggers Sonar's "non-interactive
  // elements should not be assigned mouse or keyboard event listeners"
  // since `<aside>` is a landmark, not interactive content.
  useEffect(() => {
    const node = asideRef.current;
    if (!node) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    node.addEventListener('keydown', handler);
    return () => node.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    // `data-shell-panel`: the graph's Escape handler, a `window` capture
    // listener that runs before the `stopPropagation()` above, yields to an
    // Escape typed in here (Story 86.10).
    <aside
      ref={asideRef}
      data-shell-panel=""
      aria-label={t('aiChat.title')}
      className="h-full flex-shrink-0 flex flex-col bg-sidebar relative rounded-b-2xl"
      style={{ width }}
    >
      {/* Resize handle — left edge */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/20 active:bg-primary/30 z-10"
        aria-hidden="true"
      />

      {/* Header */}
      <div className="h-[52px] flex items-center justify-between px-4 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-purple-500" />
          <span className="font-semibold text-sm">{t('aiChat.title')}</span>
        </div>
        <button
          onClick={onClose}
          className="rounded-md p-1 hover:bg-muted transition-colors"
          aria-label={t('common.close')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body — real chat */}
      <div className="flex-1 min-h-0 flex flex-col">
        <AIContextualChat
          currentPage={currentPage}
          selectedData={selectedData}
        />
      </div>
    </aside>
  );
};
