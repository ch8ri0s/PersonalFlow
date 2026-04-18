import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Sparkles, X, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const STORAGE_KEY = 'personalflow:aiChatSidebarWidth';
const DEFAULT_WIDTH = 384;
const MIN_WIDTH = 320;
const MAX_WIDTH = 640;

function getPersistedWidth(): number {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored !== null) {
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
}

export const AiChatSidebar: React.FC<AiChatSidebarProps> = ({ onClose }) => {
  const { t } = useTranslation();
  const [width, setWidth] = useState(getPersistedWidth);
  const isDragging = useRef(false);
  const startX = useRef(0);
  const startWidth = useRef(0);

  const persistWidth = useCallback((w: number) => {
    try {
      localStorage.setItem(STORAGE_KEY, String(w));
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
    // Dragging left edge: moving left increases width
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

  // Prevent text selection while dragging
  useEffect(() => {
    const prevent = (e: Event) => {
      if (isDragging.current) e.preventDefault();
    };
    document.addEventListener('selectstart', prevent);
    return () => document.removeEventListener('selectstart', prevent);
  }, []);

  return (
    <div
      className="h-full flex-shrink-0 flex flex-col bg-sidebar relative rounded-b-2xl"
      style={{ width }}
    >
      {/* Resize handle — left edge */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/20 active:bg-primary/30 z-10"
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

      {/* Body — centered placeholder */}
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground px-6">
        <Sparkles className="h-10 w-10 text-purple-500/40" />
        <p className="text-sm font-medium">{t('aiChat.chatWithRecords')}</p>
        <p className="text-xs">{t('common.comingSoon')}</p>
      </div>

      {/* Footer — visual-only input */}
      <div className="p-3 border-t border-border flex-shrink-0">
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2">
          <input
            type="text"
            disabled
            placeholder={t('aiChat.askAnythingPlaceholder')}
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60 disabled:cursor-not-allowed"
          />
          <button
            disabled
            className="rounded-md p-1 text-muted-foreground/40 disabled:cursor-not-allowed"
            aria-label={t('common.send')}
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
