// SPDX-License-Identifier: EUPL-1.2
/**
 * useLinkedInColumn — the owner of the contact-detail LinkedIn column
 * (Story 87.5; AD-109, AD-113, AD-115). Mounted once by the loaded contact
 * view; "Enrich", the column's close button and `Esc` all go through it.
 *
 * - Open / close: only a user's activation of "Enrich" moves focus, to the
 *   column heading; a close by the user (Enrich, the close button, `Esc`)
 *   returns focus to "Enrich". A column reopened from session memory does
 *   not move focus.
 * - Flag: the only writer of `enhancementSidebarOpen` — `true` while the
 *   column is mounted, `false` on close and on unmount while open.
 * - Session memory (`linkedInColumnSession`): reopens the column on the next
 *   contact; any close ends it.
 * - Below 1400px the column and the AI chat panel are mutually exclusive:
 *   opening the column closes the chat panel (focus follows the column);
 *   opening the chat panel closes the column (focus follows the panel);
 *   narrowing below 1400px with both open closes the column, moving focus to
 *   "Enrich" only if it was inside the column. Memory never reopens the
 *   column below 1400px while the chat panel is open (the memory ends).
 *   Each exclusion close announces once (Story 87.8, AD-111):
 *   `shell.closedChatForLinkedIn` when the column closes the chat panel,
 *   `shell.closedLinkedInForChat` when the chat panel or a narrowing window
 *   closes the column. A user close, the session-memory veto and ≥1400px
 *   announce nothing.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { useUIStore } from '../../../stores/uiStore';
import {
  isLinkedInColumnRemembered,
  rememberLinkedInColumn,
} from './linkedInColumnSession';
import { useViewportCompact } from './useViewportCompact';

/** How the open column came to be open: only `user` animates and focuses. */
export type LinkedInColumnOpenSource = 'user' | 'memory';

type FocusTarget = 'heading' | 'enrich';

export interface LinkedInColumnApi {
  /** Logically open: Enrich is expanded and the flag is true. */
  isOpen: boolean;
  /**
   * The column is in the DOM: open, or animating its width to 0 after a
   * close (`aria-controls` follows this, not `isOpen`).
   */
  isMounted: boolean;
  /** The close animation ended: unmount the column. */
  finishClose: () => void;
  /** The window is narrower than 1400px (350px column, chat exclusion). */
  isCompact: boolean;
  openSource: LinkedInColumnOpenSource;
  /** "Enrich" — focus returns here on close. */
  enrichButtonRef: React.RefObject<HTMLButtonElement | null>;
  /** The column heading (`tabindex="-1"`) — focus target on open. */
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  /** The column root, to tell whether focus is inside it. */
  columnRef: React.RefObject<HTMLElement | null>;
  /** "Enrich" activation: open (focus to the heading) or close. */
  toggle: () => void;
  /** A user close (close button, `Esc`): focus returns to "Enrich". */
  close: () => void;
}

/** `prefers-reduced-motion: reduce` — a close then unmounts at once. */
const prefersReducedMotion = (): boolean => {
  const win = globalThis.window;
  return (
    typeof win.matchMedia === 'function' &&
    win.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
};

const isFocusInside = (node: HTMLElement | null): boolean =>
  node?.contains(globalThis.document.activeElement) ?? false;

/** The initial open state: the session memory, unless the exclusion vetoes it. */
const readInitialOpen = (isCompact: boolean): boolean => {
  if (!isLinkedInColumnRemembered()) return false;
  if (isCompact && useUIStore.getState().aiAssistantOpen) {
    rememberLinkedInColumn(false);
    return false;
  }
  return true;
};

/** Writes `enhancementSidebarOpen` for as long as the column is open. */
const useEnhancementFlag = (isOpen: boolean): void => {
  const setFlag = useUIStore((state) => state.setEnhancementSidebarOpen);
  useEffect(() => {
    if (!isOpen) return undefined;
    setFlag(true);
    return () => setFlag(false);
  }, [isOpen, setFlag]);
};

/** Moves focus once the requested target is on screen. */
const useFocusRequest = (params: {
  request: FocusTarget | null;
  clear: () => void;
  isOpen: boolean;
  chatOpen: boolean;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  enrichButtonRef: React.RefObject<HTMLButtonElement | null>;
}): void => {
  const { request, clear, isOpen, chatOpen, headingRef, enrichButtonRef } =
    params;
  useEffect(() => {
    if (request === null) return;
    if (request === 'heading') {
      // Wait for the column to mount and, below 1400px, for the chat panel
      // to unmount (it returns focus to its own toggle as it goes).
      if (!isOpen || chatOpen) return;
      headingRef.current?.focus();
    } else {
      enrichButtonRef.current?.focus();
    }
    clear();
  }, [request, clear, isOpen, chatOpen, headingRef, enrichButtonRef]);
};

export function useLinkedInColumn(): LinkedInColumnApi {
  const isCompact = useViewportCompact();
  const aiAssistantOpen = useUIStore((state) => state.aiAssistantOpen);
  const setAiAssistantOpen = useUIStore((state) => state.setAiAssistantOpen);
  const announce = useUIStore((state) => state.announce);

  const [isOpen, setIsOpen] = useState(() => readInitialOpen(isCompact));
  const [isMounted, setIsMounted] = useState(isOpen);
  const [openSource, setOpenSource] =
    useState<LinkedInColumnOpenSource>('memory');
  const [focusRequest, setFocusRequest] = useState<FocusTarget | null>(null);

  const enrichButtonRef = useRef<HTMLButtonElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const columnRef = useRef<HTMLElement | null>(null);

  useEnhancementFlag(isOpen);

  const clearFocusRequest = useCallback(() => setFocusRequest(null), []);
  useFocusRequest({
    request: focusRequest,
    clear: clearFocusRequest,
    isOpen,
    chatOpen: isCompact && aiAssistantOpen,
    headingRef,
    enrichButtonRef,
  });

  const closeColumn = useCallback((focusEnrich: boolean) => {
    rememberLinkedInColumn(false);
    setIsOpen(false);
    // Any close drops a pending "heading" request; focus moves to Enrich
    // only when this close returns it there.
    setFocusRequest(focusEnrich ? 'enrich' : null);
    // Under reduced motion there is no width animation to wait for.
    if (prefersReducedMotion()) setIsMounted(false);
  }, []);

  const finishClose = useCallback(() => setIsMounted(false), []);
  // A reopen during the close animation keeps the column mounted.
  const effectiveMounted = isOpen || isMounted;

  const close = useCallback(() => closeColumn(true), [closeColumn]);

  const toggle = useCallback(() => {
    if (isOpen) {
      closeColumn(true);
      return;
    }
    if (isCompact && useUIStore.getState().aiAssistantOpen) {
      setAiAssistantOpen(false);
      announce('shell.closedChatForLinkedIn');
    }
    rememberLinkedInColumn(true);
    setOpenSource('user');
    setIsOpen(true);
    setIsMounted(true);
    setFocusRequest('heading');
  }, [isOpen, isCompact, closeColumn, setAiAssistantOpen, announce]);

  // The exclusion, from the chat panel's side or a narrowing window.
  const previousChatOpenRef = useRef(aiAssistantOpen);
  useEffect(() => {
    const chatJustOpened = aiAssistantOpen && !previousChatOpenRef.current;
    previousChatOpenRef.current = aiAssistantOpen;
    if (!isOpen || !isCompact || !aiAssistantOpen) return;
    // Opening the chat panel: focus follows the panel. Narrowing: focus
    // moves to "Enrich" only if it was inside the column.
    announce('shell.closedLinkedInForChat');
    closeColumn(!chatJustOpened && isFocusInside(columnRef.current));
  }, [aiAssistantOpen, isCompact, isOpen, closeColumn, announce]);

  return {
    isOpen,
    isMounted: effectiveMounted,
    finishClose,
    isCompact,
    openSource,
    enrichButtonRef,
    headingRef,
    columnRef,
    toggle,
    close,
  };
}
