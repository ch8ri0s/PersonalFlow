// SPDX-License-Identifier: EUPL-1.2
import React, { useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from '../../hooks/app/useTranslation';

export interface ContextualTipProps {
  tipId: string;
  message: string;
  targetSelector: string;
  position: 'top' | 'bottom' | 'left' | 'right';
  onDismiss: (tipId: string) => void;
}

/**
 * ContextualTip — a dismissible tooltip/popover overlay rendered via Portal.
 *
 * Appears near a target element identified by CSS selector.
 * Supports keyboard dismiss (Escape) and accessible labeling.
 */
export const ContextualTip: React.FC<ContextualTipProps> = ({
  tipId,
  message,
  targetSelector,
  position,
  onDismiss,
}) => {
  const { t } = useTranslation();
  const tipRef = useRef<HTMLDivElement>(null);

  const handleDismiss = useCallback(() => {
    onDismiss(tipId);
  }, [onDismiss, tipId]);

  // Handle Escape key to dismiss (only if this tip has focus)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        tipRef.current &&
        tipRef.current.contains(document.activeElement)
      ) {
        handleDismiss();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleDismiss]);

  // Focus the tip on mount for accessibility
  useEffect(() => {
    if (tipRef.current) {
      tipRef.current.focus();
    }
  }, []);

  // Calculate position based on target element (memoized to avoid DOM queries on every render)
  const positionStyles = useMemo<React.CSSProperties | null>(() => {
    const targetElement = document.querySelector(targetSelector);
    if (!targetElement) return null;

    const rect = targetElement.getBoundingClientRect();
    const styles: React.CSSProperties = {
      position: 'fixed',
      zIndex: 9999,
    };

    switch (position) {
      case 'top':
        styles.bottom = window.innerHeight - rect.top + 8;
        styles.left = rect.left + rect.width / 2;
        styles.transform = 'translateX(-50%)';
        break;
      case 'bottom':
        styles.top = rect.bottom + 8;
        styles.left = rect.left + rect.width / 2;
        styles.transform = 'translateX(-50%)';
        break;
      case 'left':
        styles.top = rect.top + rect.height / 2;
        styles.right = window.innerWidth - rect.left + 8;
        styles.transform = 'translateY(-50%)';
        break;
      case 'right':
        styles.top = rect.top + rect.height / 2;
        styles.left = rect.right + 8;
        styles.transform = 'translateY(-50%)';
        break;
    }

    return styles;
  }, [targetSelector, position]);

  if (!positionStyles) {
    return null;
  }

  const tipContent = (
    <div
      ref={tipRef}
      role="tooltip"
      aria-label={message}
      tabIndex={-1}
      style={positionStyles}
      className="max-w-xs p-3 rounded-lg bg-foreground text-background shadow-lg"
      data-testid={`contextual-tip-${tipId}`}
    >
      <div className="flex items-start gap-2">
        <p className="text-sm flex-1">{message}</p>
        <button
          onClick={handleDismiss}
          aria-label={t('onboarding.tips.dismiss')}
          className="flex-shrink-0 p-0.5 rounded hover:bg-background/20 transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
          data-testid={`dismiss-tip-${tipId}`}
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
      <button
        onClick={handleDismiss}
        className="mt-2 text-xs font-medium underline-offset-2 hover:underline opacity-80 hover:opacity-100 transition-opacity focus:outline-none focus:ring-2 focus:ring-ring rounded"
        data-testid={`got-it-${tipId}`}
      >
        {t('onboarding.tips.dismiss')}
      </button>
    </div>
  );

  return createPortal(tipContent, document.body);
};

export default ContextualTip;
