// SPDX-License-Identifier: EUPL-1.2
/**
 * useToast Hook
 * Type-safe wrapper around react-hot-toast for PersonalFlow CRM
 * Provides consistent toast notifications with accessibility support
 */

import toast, { Toast, ToastOptions } from 'react-hot-toast';
import { createElement, ReactNode, useMemo } from 'react';
import {
  ToastWithProgress,
  type ToastVariant,
} from '../../components/ui/ToastWithProgress';

// Toast configuration options
export interface ToastConfig extends Omit<ToastOptions, 'id'> {
  title?: string;
  description?: string;
  id?: string; // Optional ID for deduplication
}

// Undo toast configuration
export interface UndoToastConfig extends ToastConfig {
  /** Label for the undo button (defaults to 'Undo') */
  undoLabel?: string;
}

// Promise toast messages
export interface PromiseToastMessages<T = unknown> {
  loading: string;
  success: string | ((data: T) => string);
  error: string | ((error: Error | unknown) => string);
}

// Toast deduplication - track active toasts by ID
const activeToasts = new Map<string, string>();

/**
 * Sanitize user-generated content to prevent XSS
 */
const sanitizeContent = (content: string): string => {
  // Basic XSS prevention - strip HTML tags
  return content.replace(/<[^>]*>/g, '');
};

/**
 * Get safe error message - prevent internal error leakage
 */
const getSafeErrorMessage = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return 'An unexpected error occurred';
  }

  // Whitelist of safe error patterns
  const safePatterns = [
    /network/i,
    /connection/i,
    /timeout/i,
    /not found/i,
    /invalid/i,
    /required/i,
    /already exists/i,
    /permission/i,
  ];

  const isSafe = safePatterns.some((pattern) => pattern.test(error.message));

  if (isSafe) {
    return sanitizeContent(error.message);
  }

  // Log full error for debugging but return generic message
  // eslint-disable-next-line no-console
  console.error('Toast error:', error);
  return 'An unexpected error occurred. Please try again.';
};

/**
 * Truncate long text for toast display
 */
const truncate = (text: string, maxLength: number = 50): string => {
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
};

/**
 * Show a toast using the unified ToastWithProgress component.
 * Renders with a countdown progress bar, close button, and optional undo action.
 */
export function showProgressToast(
  variant: ToastVariant,
  message: string,
  options: {
    description?: string;
    duration?: number;
    id?: string;
    onUndo?: () => void | Promise<void>;
    undoLabel?: string;
  } = {}
): string {
  const {
    description,
    duration = variant === 'error' ? 6000 : variant === 'warning' ? 5000 : 4000,
    id,
    onUndo,
    undoLabel,
  } = options;

  if (id && activeToasts.has(id)) {
    toast.dismiss(activeToasts.get(id));
  }

  const toastId = toast.custom(
    (t) =>
      createElement(ToastWithProgress, {
        toastId: t.id,
        variant,
        message,
        description,
        duration,
        onUndo,
        undoLabel,
        showProgress: variant !== 'loading',
      }),
    {
      duration: variant === 'loading' ? Infinity : duration,
      id: id || undefined,
      style: {
        background: 'transparent',
        padding: 0,
        boxShadow: 'none',
        maxWidth: 'none',
      },
    }
  );

  if (id) {
    activeToasts.set(id, toastId);
  }

  return toastId;
}

/**
 * useToast Hook
 * Provides type-safe toast notification API with accessibility support
 */
export const useToast = () => {
  // Memoize the toast API object so consumers get a stable reference.
  // All methods close over the module-level `toast` import which is already
  // a singleton, so there are no reactive dependencies to track.
  return useMemo(
    () => ({
      /**
       * Show success toast
       */
      success: (message: string, options?: ToastConfig): string => {
        const { title, description, id, ...rest } = options || {};
        return showProgressToast('success', sanitizeContent(title || message), {
          description: description ? sanitizeContent(description) : undefined,
          duration: rest.duration ?? 4000,
          id,
        });
      },

      /**
       * Show success toast with undo action button
       * @param message - The success message to display
       * @param onUndo - Callback invoked when undo button is clicked
       * @param options - Toast configuration options
       */
      successWithUndo: (
        message: string,
        onUndo: () => void | Promise<void>,
        options?: UndoToastConfig
      ): string => {
        const { id, undoLabel, description, ...rest } = options || {};
        return showProgressToast('success', sanitizeContent(message), {
          description: description ? sanitizeContent(description) : undefined,
          duration: rest.duration ?? 10000,
          id,
          onUndo,
          undoLabel,
        });
      },

      /**
       * Show error toast
       */
      error: (message: string, options?: ToastConfig): string => {
        const { title, description, id, ...rest } = options || {};
        return showProgressToast('error', sanitizeContent(title || message), {
          description: description ? sanitizeContent(description) : undefined,
          duration: rest.duration ?? 6000,
          id,
        });
      },

      /**
       * Show info toast
       */
      info: (message: string, options?: ToastConfig): string => {
        const { title, description, id, ...rest } = options || {};
        return showProgressToast('info', sanitizeContent(title || message), {
          description: description ? sanitizeContent(description) : undefined,
          duration: rest.duration ?? 4000,
          id,
        });
      },

      /**
       * Show warning toast
       */
      warning: (message: string, options?: ToastConfig): string => {
        const { title, description, id, ...rest } = options || {};
        return showProgressToast('warning', sanitizeContent(title || message), {
          description: description ? sanitizeContent(description) : undefined,
          duration: rest.duration ?? 5000,
          id,
        });
      },

      /**
       * Show loading toast
       */
      loading: (message: string, options?: ToastConfig): string => {
        const { title, description, id } = options || {};
        return showProgressToast('loading', sanitizeContent(title || message), {
          description: description ? sanitizeContent(description) : undefined,
          id,
        });
      },

      /**
       * Promise-based toast for async operations
       */
      promise: <T>(
        promise: Promise<T>,
        messages: PromiseToastMessages<T>,
        _options?: ToastOptions
      ): Promise<T> => {
        const loadingId = showProgressToast(
          'loading',
          sanitizeContent(messages.loading)
        );

        return promise.then(
          (data) => {
            toast.dismiss(loadingId);
            const msg =
              typeof messages.success === 'function'
                ? messages.success(data)
                : messages.success;
            showProgressToast('success', sanitizeContent(msg));
            return data;
          },
          (error) => {
            toast.dismiss(loadingId);
            const msg =
              typeof messages.error === 'function'
                ? messages.error(error)
                : messages.error;
            const safe =
              typeof msg === 'string'
                ? getSafeErrorMessage(new Error(msg))
                : getSafeErrorMessage(error);
            showProgressToast('error', safe);
            throw error;
          }
        );
      },

      /**
       * Dismiss toast(s)
       */
      dismiss: (toastId?: string): void => {
        if (toastId) {
          toast.dismiss(toastId);
          // Clean up from active toasts map
          for (const [id, activeId] of activeToasts.entries()) {
            if (activeId === toastId) {
              activeToasts.delete(id);
              break;
            }
          }
        } else {
          toast.dismiss();
          activeToasts.clear();
        }
      },

      /**
       * Custom toast content
       */
      custom: (content: ReactNode, options?: ToastOptions): string => {
        // Ensure content is valid before passing to toast
        if (!content) {
          return '';
        }

        return toast.custom(content as any, {
          duration: 4000,
          ...options,
        });
      },
    }),
    []
  );
};

// Export utilities for external use
export { sanitizeContent, getSafeErrorMessage, truncate };

// Export raw toast for advanced use cases
export { toast as rawToast };

// Type exports
export type { Toast, ToastOptions };
