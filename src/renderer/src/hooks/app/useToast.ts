// SPDX-License-Identifier: EUPL-1.2
/**
 * useToast Hook
 * Type-safe wrapper around react-hot-toast for PersonalFlow CRM
 * Provides consistent toast notifications with accessibility support
 */

import toast, { Toast, ToastOptions } from 'react-hot-toast';
import {
  CheckCircle2,
  XCircle,
  Info,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { createElement, CSSProperties, ReactNode, useMemo } from 'react';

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

// Base toast styles matching PersonalFlow design system
const baseStyles: CSSProperties = {
  padding: '12px 16px',
  borderRadius: '8px',
  fontSize: '14px',
  fontWeight: 500,
  boxShadow:
    '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  maxWidth: '420px',
  minWidth: '300px',
};

// Variant styles with CSS variable support for theming
const variants = {
  success: {
    background: 'var(--toast-success-bg, #10b981)',
    color: 'white',
    iconColor: 'white',
  },
  error: {
    background: 'var(--toast-error-bg, #ef4444)',
    color: 'white',
    iconColor: 'white',
  },
  info: {
    background: 'var(--toast-info-bg, #3b82f6)',
    color: 'white',
    iconColor: 'white',
  },
  warning: {
    background: 'var(--toast-warning-bg, #f59e0b)',
    color: 'white',
    iconColor: 'white',
  },
  loading: {
    background: 'var(--toast-loading-bg, #64748b)',
    color: 'white',
    iconColor: 'white',
  },
} as const;

type VariantType = keyof typeof variants;

// Icon mapping for each variant
const icons = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertCircle,
  loading: Loader2,
} as const;

// Toast deduplication - track active toasts by ID
const activeToasts = new Map<string, string>();

/**
 * Create custom toast content with icon and description
 */
const createToastContent = (
  message: string,
  variant: VariantType,
  description?: string
) => {
  const Icon = icons[variant];
  const isLoading = variant === 'loading';

  return createElement('div', {
    className: 'flex items-center gap-3',
    style: { display: 'flex', alignItems: 'center', gap: '12px' },
    children: [
      createElement(Icon, {
        key: 'icon',
        size: 20,
        className: isLoading ? 'animate-spin' : '',
        color: variants[variant].iconColor,
        style: isLoading ? { animation: 'spin 1s linear infinite' } : undefined,
      }),
      createElement('div', {
        key: 'content',
        className: 'flex flex-col gap-1',
        style: { display: 'flex', flexDirection: 'column', gap: '4px' },
        children: [
          createElement('div', {
            key: 'message',
            className: 'font-medium',
            style: { fontWeight: 500 },
            children: message,
          }),
          description &&
            createElement('div', {
              key: 'description',
              className: 'text-xs opacity-90',
              style: { fontSize: '12px', opacity: 0.9 },
              children: description,
            }),
        ].filter(Boolean),
      }),
    ],
  });
};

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
 * Create toast content with undo button
 */
const createUndoToastContent = (
  message: string,
  onUndo: () => void,
  undoLabel: string = 'Undo'
) => {
  return createElement(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        width: '100%',
      },
    },
    createElement(icons.success, {
      key: 'icon',
      size: 20,
      color: variants.success.iconColor,
    }),
    createElement('span', { key: 'message', style: { flex: 1 } }, message),
    createElement(
      'button',
      {
        key: 'undo-btn',
        type: 'button',
        onClick: onUndo,
        'aria-label': undoLabel,
        style: {
          marginLeft: 'auto',
          padding: '4px 12px',
          background: 'rgba(255, 255, 255, 0.2)',
          border: '1px solid rgba(255, 255, 255, 0.3)',
          borderRadius: '4px',
          color: 'white',
          cursor: 'pointer',
          fontSize: '13px',
          fontWeight: 500,
        },
      },
      undoLabel
    )
  );
};

/**
 * useToast Hook
 * Provides type-safe toast notification API with accessibility support
 */
export const useToast = () => {
  // Memoize the toast API object so consumers get a stable reference.
  // All methods close over the module-level `toast` import which is already
  // a singleton, so there are no reactive dependencies to track.
  return useMemo(() => ({
    /**
     * Show success toast
     */
    success: (message: string, options?: ToastConfig): string => {
      const { title, description, id, ...toastOptions } = options || {};
      const sanitizedMessage = sanitizeContent(title || message);
      const sanitizedDescription = description
        ? sanitizeContent(description)
        : undefined;

      // Deduplication: dismiss existing toast with same ID
      if (id && activeToasts.has(id)) {
        toast.dismiss(activeToasts.get(id));
      }

      const toastId = toast.success(
        createToastContent(sanitizedMessage, 'success', sanitizedDescription),
        {
          duration: 4000,
          style: {
            ...baseStyles,
            ...variants.success,
          },
          ariaProps: {
            role: 'status',
            'aria-live': 'polite',
          },
          ...toastOptions,
        }
      );

      if (id) {
        activeToasts.set(id, toastId);
      }

      return toastId;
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
      const { id, undoLabel, ...toastOptions } = options || {};
      const sanitizedMessage = sanitizeContent(message);

      // Deduplication: dismiss existing toast with same ID
      if (id && activeToasts.has(id)) {
        toast.dismiss(activeToasts.get(id));
      }

      const toastId = toast.custom(
        createUndoToastContent(sanitizedMessage, () => onUndo(), undoLabel),
        {
          duration: 10000, // Default 10 second undo window
          style: {
            ...baseStyles,
            ...variants.success,
          },
          ariaProps: {
            role: 'status',
            'aria-live': 'polite',
          },
          ...toastOptions,
        }
      );

      if (id) {
        activeToasts.set(id, toastId);
      }

      return toastId;
    },

    /**
     * Show error toast
     */
    error: (message: string, options?: ToastConfig): string => {
      const { title, description, id, ...toastOptions } = options || {};
      const sanitizedMessage = sanitizeContent(title || message);
      const sanitizedDescription = description
        ? sanitizeContent(description)
        : undefined;

      // Deduplication
      if (id && activeToasts.has(id)) {
        toast.dismiss(activeToasts.get(id));
      }

      const toastId = toast.error(
        createToastContent(sanitizedMessage, 'error', sanitizedDescription),
        {
          duration: 6000, // Longer duration for errors
          style: {
            ...baseStyles,
            ...variants.error,
          },
          ariaProps: {
            role: 'alert',
            'aria-live': 'assertive',
          },
          ...toastOptions,
        }
      );

      if (id) {
        activeToasts.set(id, toastId);
      }

      return toastId;
    },

    /**
     * Show info toast
     */
    info: (message: string, options?: ToastConfig): string => {
      const { title, description, id, ...toastOptions } = options || {};
      const sanitizedMessage = sanitizeContent(title || message);
      const sanitizedDescription = description
        ? sanitizeContent(description)
        : undefined;

      if (id && activeToasts.has(id)) {
        toast.dismiss(activeToasts.get(id));
      }

      const toastId = toast(
        createToastContent(sanitizedMessage, 'info', sanitizedDescription),
        {
          duration: 4000,
          style: {
            ...baseStyles,
            ...variants.info,
          },
          ariaProps: {
            role: 'status',
            'aria-live': 'polite',
          },
          ...toastOptions,
        }
      );

      if (id) {
        activeToasts.set(id, toastId);
      }

      return toastId;
    },

    /**
     * Show warning toast
     */
    warning: (message: string, options?: ToastConfig): string => {
      const { title, description, id, ...toastOptions } = options || {};
      const sanitizedMessage = sanitizeContent(title || message);
      const sanitizedDescription = description
        ? sanitizeContent(description)
        : undefined;

      if (id && activeToasts.has(id)) {
        toast.dismiss(activeToasts.get(id));
      }

      const toastId = toast(
        createToastContent(sanitizedMessage, 'warning', sanitizedDescription),
        {
          duration: 5000,
          style: {
            ...baseStyles,
            ...variants.warning,
          },
          ariaProps: {
            role: 'status',
            'aria-live': 'polite',
          },
          ...toastOptions,
        }
      );

      if (id) {
        activeToasts.set(id, toastId);
      }

      return toastId;
    },

    /**
     * Show loading toast
     */
    loading: (message: string, options?: ToastConfig): string => {
      const { title, description, id, ...toastOptions } = options || {};
      const sanitizedMessage = sanitizeContent(title || message);
      const sanitizedDescription = description
        ? sanitizeContent(description)
        : undefined;

      if (id && activeToasts.has(id)) {
        toast.dismiss(activeToasts.get(id));
      }

      const toastId = toast.loading(
        createToastContent(sanitizedMessage, 'loading', sanitizedDescription),
        {
          style: {
            ...baseStyles,
            ...variants.loading,
          },
          ariaProps: {
            role: 'status',
            'aria-live': 'polite',
          },
          ...toastOptions,
        }
      );

      if (id) {
        activeToasts.set(id, toastId);
      }

      return toastId;
    },

    /**
     * Promise-based toast for async operations
     */
    promise: <T>(
      promise: Promise<T>,
      messages: PromiseToastMessages<T>,
      options?: ToastOptions
    ): Promise<T> => {
      return toast.promise(
        promise,
        {
          loading: createToastContent(
            sanitizeContent(messages.loading),
            'loading'
          ),
          success: (data) => {
            const successMessage =
              typeof messages.success === 'function'
                ? messages.success(data)
                : messages.success;
            return createToastContent(
              sanitizeContent(successMessage),
              'success'
            );
          },
          error: (error) => {
            const errorMessage =
              typeof messages.error === 'function'
                ? messages.error(error)
                : messages.error;
            const safeMessage =
              typeof errorMessage === 'string'
                ? getSafeErrorMessage(new Error(errorMessage))
                : getSafeErrorMessage(error);
            return createToastContent(safeMessage, 'error');
          },
        },
        {
          style: baseStyles,
          ...options,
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
  }), []);
};

// Export utilities for external use
export { sanitizeContent, getSafeErrorMessage, truncate };

// Export raw toast for advanced use cases
export { toast as rawToast };

// Type exports
export type { Toast, ToastOptions };
