/**
 * ToastWithProgress Component
 *
 * Unified toast notification with:
 * - Visual countdown bar showing time remaining
 * - Manual close (X) button on all toasts
 * - Optional undo action button
 * - Non-blocking (never prevents interaction)
 * - Consistent styling across all toast types
 *
 * Pauses countdown on hover so the user can read/interact.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  Info,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning' | 'loading';

export interface ToastWithProgressProps {
  toastId: string;
  variant: ToastVariant;
  message: string;
  description?: string;
  duration: number;
  /** Undo callback — when provided, renders an Undo button */
  onUndo?: () => void | Promise<void>;
  undoLabel?: string;
  /** Whether to show the progress bar (default: true, false for loading) */
  showProgress?: boolean;
}

const VARIANT_STYLES: Record<ToastVariant, { accent: string }> = {
  success: { accent: 'var(--toast-success-accent, #16a34a)' },
  error: { accent: 'var(--toast-error-accent, #ef4444)' },
  info: { accent: 'var(--toast-info-accent, #2563eb)' },
  warning: { accent: 'var(--toast-warning-accent, #d97706)' },
  loading: { accent: 'var(--toast-loading-accent, #64748b)' },
};

const VARIANT_ICONS: Record<ToastVariant, React.ElementType> = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertCircle,
  loading: Loader2,
};

const CLOSE_BUTTON_STYLE: React.CSSProperties = {
  position: 'absolute',
  top: '8px',
  right: '8px',
  background: 'transparent',
  border: 'none',
  color: 'var(--muted-foreground, #6b7280)',
  cursor: 'pointer',
  padding: '4px',
  borderRadius: '4px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'color 0.15s',
};

const PROGRESS_TRACK_STYLE: React.CSSProperties = {
  position: 'absolute',
  bottom: 0,
  left: 0,
  right: 0,
  height: '3px',
  background: 'var(--border, rgba(0,0,0,0.1))',
};

/**
 * Hook: animate a 0→1 progress value over `duration` ms.
 * Pauses when `paused` is true. Uses requestAnimationFrame for smoothness.
 */
function useProgressAnimation(
  duration: number,
  paused: boolean,
  enabled: boolean
): number {
  const [elapsed, setElapsed] = useState(0);
  const lastTickRef = useRef(Date.now());
  const rafRef = useRef<number | null>(null);

  const tick = useCallback(() => {
    if (paused) {
      lastTickRef.current = Date.now();
      rafRef.current = globalThis.requestAnimationFrame(tick);
      return;
    }

    const now = Date.now();
    const delta = now - lastTickRef.current;
    lastTickRef.current = now;

    setElapsed((prev) => {
      const next = prev + delta;
      return next >= duration ? duration : next;
    });

    rafRef.current = globalThis.requestAnimationFrame(tick);
  }, [paused, duration]);

  useEffect(() => {
    if (!enabled) return;

    lastTickRef.current = Date.now();
    rafRef.current = globalThis.requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        globalThis.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [tick, enabled]);

  return enabled ? Math.min(elapsed / duration, 1) : 0;
}

export const ToastWithProgress: React.FC<ToastWithProgressProps> = ({
  toastId,
  variant,
  message,
  description,
  duration,
  onUndo,
  undoLabel = 'Undo',
  showProgress = true,
}) => {
  const [paused, setPaused] = useState(false);

  const isLoading = variant === 'loading';
  const shouldShowProgress = showProgress && !isLoading && duration > 0;

  const progress = useProgressAnimation(duration, paused, shouldShowProgress);

  const handleDismiss = useCallback(() => {
    toast.dismiss(toastId);
  }, [toastId]);

  const handleUndo = useCallback(async () => {
    toast.dismiss(toastId);
    if (onUndo) {
      await onUndo();
    }
  }, [toastId, onUndo]);

  const Icon = VARIANT_ICONS[variant];
  const style = VARIANT_STYLES[variant];

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role={variant === 'error' ? 'alert' : 'status'}
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: 'var(--toast-bg, var(--card, #ffffff))',
        color: 'var(--toast-text, var(--card-foreground, #1a1a1a))',
        borderRadius: '8px',
        borderLeft: `4px solid ${style.accent}`,
        padding: '12px 16px',
        paddingRight: '40px',
        minWidth: '300px',
        maxWidth: '420px',
        boxShadow:
          '0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05)',
        fontSize: '14px',
        fontWeight: 500,
        display: 'flex',
        flexDirection: 'column',
        gap: '0',
      }}
    >
      {/* Main content row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <Icon
          size={20}
          style={{
            color: style.accent,
            flexShrink: 0,
            ...(isLoading ? { animation: 'spin 1s linear infinite' } : {}),
          }}
        />

        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
          }}
        >
          <div style={{ fontWeight: 500 }}>{message}</div>
          {description && (
            <div
              style={{
                fontSize: '12px',
                color: 'var(--muted-foreground, #6b7280)',
              }}
            >
              {description}
            </div>
          )}
        </div>

        {onUndo && (
          <button
            type="button"
            onClick={handleUndo}
            aria-label={undoLabel}
            style={{
              padding: '4px 12px',
              background: 'var(--toast-bg, var(--card, #ffffff))',
              border: `1px solid ${style.accent}`,
              borderRadius: '4px',
              color: style.accent,
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {undoLabel}
          </button>
        )}
      </div>

      {/* Close button */}
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Close notification"
        style={CLOSE_BUTTON_STYLE}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLButtonElement).style.color =
            'var(--foreground, #1a1a1a)';
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLButtonElement).style.color =
            'var(--muted-foreground, #6b7280)';
        }}
      >
        <X size={14} />
      </button>

      {/* Progress bar */}
      {shouldShowProgress && (
        <div style={PROGRESS_TRACK_STYLE}>
          <div
            style={{
              height: '100%',
              background: 'var(--action-primary)',
              width: `${(1 - progress) * 100}%`,
              transition: paused ? 'width 0.1s ease-out' : 'none',
            }}
          />
        </div>
      )}
    </div>
  );
};
